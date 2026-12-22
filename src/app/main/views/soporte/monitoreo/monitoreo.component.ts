import { Component, OnInit, OnDestroy, ViewEncapsulation, HostListener, AfterViewInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subject, forkJoin, of, timer } from 'rxjs';
import { catchError, finalize, takeUntil, timeout } from 'rxjs/operators';
import { ApiService } from '@services/apicore/api.service';
import { SessionService, ConnectionStatus } from '@services/util/session.service';
import { UtilService } from '@services/util/util.service';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
import { SandraPrivilegeDirective } from '@core/directives/sandra-privilege.directive';
import { SandraSkeletonComponent } from 'app/shared/components/sandra-skeleton/sandra-skeleton.component';
import * as feather from 'feather-icons';

export interface Client {
    id: string;
    name: string;
    mac_address: string;
    remote_addr: string;
    status: 'online' | 'offline';
    type?: 'web' | 'physical'; // Helper for icon selection
    x?: number; // Payload for visual graph (percentage)
    y?: number; // Payload for visual graph (percentage)
    delay?: number;
}

export interface NetworkMessage {
    type: string;
    id: string;
    message: Client[];
    from: string;
}

@Component({
    selector: 'app-monitoreo',
    templateUrl: './monitoreo.component.html',
    styleUrls: ['./monitoreo.component.scss'],
    encapsulation: ViewEncapsulation.None,
    standalone: true,
    imports: [CommonModule, ReactiveFormsModule, ContentHeaderComponent, SandraPrivilegeDirective, SandraSkeletonComponent]
})
export class MonitoreoComponent implements OnInit, OnDestroy, AfterViewInit {
    private readonly destroy$ = new Subject<void>();
    public contentHeader: object;

    public areaFilterCtrl = new FormControl<'all' | 'web' | 'physical'>('all');
    public searchClientCtrl = new FormControl('');
    public viewMode: 'graph' | 'table' = 'graph';

    public wsLatencyMs: number | null = null;
    public wsHealth: any = null;
    public wsConnectionLabel: string = 'Desconectado';
    public wsConnectionTone: 'online' | 'warn' | 'offline' = 'offline';

    // Difusión masiva rápida desde Monitoreo
    public broadcastModalVisible = false;
    public broadcastTitleCtrl = new FormControl('');
    public broadcastMsgCtrl = new FormControl('');
    public isSendingBroadcast = false;
    private _isInitialLoading = signal<boolean>(true);
    get isInitialLoading() { return this._isInitialLoading(); }

    private _isDetailedView = signal(false);
    get isDetailedView() { return this._isDetailedView(); }

    private _clients = signal<Client[]>([]);
    get clients() { return this._clients(); }

    private _webClients = signal<Client[]>([]);
    get webClients() { return this._webClients(); }

    private _physicalClients = signal<Client[]>([]);
    get physicalClients() { return this._physicalClients(); }

    // Links for SVG rendering (Center to Node)
    private _graphLinks = signal<{ x1: number, y1: number, x2: number, y2: number, status: string, delay: number }[]>([]);
    get graphLinks() { return this._graphLinks(); }

    public selectedClient: Client | null = null;
    public contextMenuVisible = false;
    public contextMenuPosition = { x: 0, y: 0 };
    public messageModalVisible = false;
    messageTextCtrl = new FormControl('');

    // Stats for HUD
    private _stats = signal({
        total: 0,
        web: 0,
        physical: 0,
        online: 0,
        offline: 0
    });
    get stats() { return this._stats(); }

    constructor(
        private apiService: ApiService,
        private sessionService: SessionService,
        private utilService: UtilService,
    ) { }

    get filteredClients(): Client[] {
        const area = this.areaFilterCtrl.value || 'all';
        const q = (this.searchClientCtrl.value || '').toLowerCase().trim();
        return this.clients.filter((c) => {
            if (area !== 'all' && c.type !== area) return false;
            if (q) {
                const hay = `${c.name || ''} ${c.remote_addr || ''} ${c.mac_address || ''} ${c.id || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }

    ngOnInit(): void {
        this.contentHeader = {
            headerTitle: 'Monitoreo de Red',
            actionButton: true,
            breadcrumb: {
                type: '',
                links: [
                    { name: 'Principal', isLink: true, link: '/home' },
                    { name: 'Soporte', isLink: false },
                    { name: 'Monitoreo', isLink: false },
                ],
            },
        };

        this.sessionService.connectionStatus$
            .pipe(takeUntil(this.destroy$))
            .subscribe((st) => {
                if (st === ConnectionStatus.CONNECTED) {
                    this.wsConnectionLabel = 'WSS Conectado';
                    this.wsConnectionTone = 'online';
                } else if (st === ConnectionStatus.CONNECTING || st === ConnectionStatus.RECONNECTING) {
                    this.wsConnectionLabel = 'Reconectando';
                    this.wsConnectionTone = 'warn';
                } else {
                    this.wsConnectionLabel = 'Desconectado';
                    this.wsConnectionTone = 'offline';
                }
            });

        timer(0, 15000)
            .pipe(takeUntil(this.destroy$))
            .subscribe(() => this.loadMockData());
    }

    ngOnDestroy(): void {
        this.destroy$.next();
        this.destroy$.complete();
    }

    ngAfterViewInit() {
        // Delay to allow DOM render
        setTimeout(() => feather.replace(), 100);
    }

    loadMockData() {
        const t0 = performance.now();
        forkJoin({
            sessions: this.apiService.GetConnectionsWebSocket().pipe(
                timeout(8000),
                catchError(() => of(null))
            ),
            health: this.apiService.GetWsHealthStatus(true).pipe(
                timeout(8000),
                catchError(() => of(null))
            ),
        })
            .pipe(
                takeUntil(this.destroy$),
                finalize(() => {
                    this._isInitialLoading.set(false);
                    setTimeout(() => feather.replace(), 50);
                })
            )
            .subscribe(({ sessions, health }) => {
                this._isInitialLoading.set(false);
                this.wsLatencyMs = Math.max(1, Math.round(performance.now() - t0));
                this.wsHealth = health;

                const data = sessions as NetworkMessage | null;
                if (data && Array.isArray(data.message)) {
                    data.message.forEach((client) => {
                        const isWeb = (client.mac_address || '').includes('WEB');
                        let x: number;
                        let y: number;
                        if (isWeb) {
                            x = 5 + Math.random() * 35;
                            y = 10 + Math.random() * 80;
                        } else {
                            x = 60 + Math.random() * 35;
                            y = 10 + Math.random() * 80;
                        }
                        client.x = x;
                        client.y = y;
                        client.delay = Math.round(Math.random() * 40 + (this.wsLatencyMs || 10));
                        client.type = isWeb ? 'web' : 'physical';
                    });

                    this.processData(data);
                }
            });
    }

    processData(data: NetworkMessage) {
        const clients: Client[] = data.message.map(client => ({
            ...client,
            type: ((client.mac_address || '').includes('WEB') || client.type === 'web' ? 'web' : 'physical') as 'web' | 'physical'
        }));

        const webClients = clients.filter(c => c.type === 'web');
        const physicalClients = clients.filter(c => c.type === 'physical');

        // Adaptive View Logic
        const isDetailedView = clients.length < 20;

        // Prepare Graph Links (Center (50,50) to Client(x,y))
        const graphLinks = clients.map(c => ({
            x1: 50, // Center X
            y1: 50, // Center Y
            x2: c.x!,
            y2: c.y!,
            status: c.status,
            delay: c.delay!
        }));

        // Calculate Stats
        const stats = {
            total: clients.length,
            web: webClients.length,
            physical: physicalClients.length,
            online: clients.filter(c => c.status === 'online').length,
            offline: clients.filter(c => c.status === 'offline').length
        };

        this._clients.set(clients);
        this._webClients.set(webClients);
        this._physicalClients.set(physicalClients);
        this._isDetailedView.set(isDetailedView);
        this._graphLinks.set(graphLinks);
        this._stats.set(stats);

        setTimeout(() => feather.replace(), 100);
    }

    selectClient(client: Client) {
        this.selectedClient = client;
    }

    clearSelection() {
        this.selectedClient = null;
    }

    // Close on background click
    @HostListener('document:click', ['$event'])
    documentClick(event: MouseEvent) {
        // If clicking outside any node/modal, clear selection
        const target = event.target as HTMLElement;
        if (!target.closest('.graph-node') && !target.closest('.glass-modal') && !target.closest('.node-actions')) {
            this.clearSelection();
        }
    }



    // Actions
    sendMessage() {
        if (this.selectedClient) {
            this.openMessageModal(this.selectedClient);
        }
    }

    openMessageModal(client: Client) {
        this.selectedClient = client;
        this.messageTextCtrl.setValue('');
        this.messageModalVisible = true;
    }

    closeMessageModal() {
        this.messageModalVisible = false;
    }

    sendActualMessage() {
        const msg = (this.messageTextCtrl.value || '').trim();
        if (!msg || !this.selectedClient) return;

        this.apiService.SendMessage({
            type: 'chat',
            clientId: this.selectedClient.id,
            message: msg,
            To: this.selectedClient.name,
        }).subscribe({
            next: () => {
                this.utilService.AlertMini('top-end', 'success', `Mensaje enviado a ${this.selectedClient?.name}`, 2500);
                this.closeMessageModal();
            },
            error: () => {
                this.utilService.AlertMini('top-end', 'error', 'No se pudo enviar el mensaje al cliente.', 3000);
            },
        });
    }

    openBroadcastModal(): void {
        this.broadcastModalVisible = true;
    }

    closeBroadcastModal(): void {
        this.broadcastModalVisible = false;
    }

    sendAreaBroadcast(): void {
        const msg = (this.broadcastMsgCtrl.value || '').trim();
        if (!msg) return;
        const area = this.areaFilterCtrl.value || 'all';
        const users = area === 'all' ? undefined : this.filteredClients.map((c) => c.name).filter(Boolean);

        this.isSendingBroadcast = true;
        this.apiService.BroadcastWsCampaign({
            type: 'campaign_mass',
            title: (this.broadcastTitleCtrl.value || '').trim() || `Aviso (${area.toUpperCase()})`,
            message: msg,
            users,
            persist_offline: true,
        }).subscribe({
            next: () => {
                this.isSendingBroadcast = false;
                this.broadcastMsgCtrl.setValue('');
                this.broadcastModalVisible = false;
                this.utilService.AlertMini('top-end', 'success', 'Campaña enviada a las conexiones seleccionadas.', 2800);
            },
            error: () => {
                this.isSendingBroadcast = false;
                this.utilService.AlertMini('top-end', 'error', 'Error enviando difusión masiva.', 3200);
            },
        });
    }

    sendInstruction() {
        console.log('Sending instruction to:', this.selectedClient?.name);
        // Implement Instruction logic here
    }

    viewDetails() {
        console.log('Viewing details for:', this.selectedClient);
    }
}
