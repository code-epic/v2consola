import { Component, OnInit, OnDestroy, ViewEncapsulation, HostListener, AfterViewInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Subject, forkJoin, of, timer } from 'rxjs';
import { catchError, finalize, takeUntil, timeout } from 'rxjs/operators';
import { ApiService } from '@services/apicore/api.service';
import { SessionService, ConnectionStatus } from '@services/util/session.service';
import { UtilService } from '@services/util/util.service';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
import { SandraPrivilegeDirective } from '@core/directives/sandra-privilege.directive';
import { SandraSkeletonComponent } from 'app/shared/components/sandra-skeleton/sandra-skeleton.component';
import { runSharedTransition } from 'app/shared/animations/sandra-transitions';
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
    imports: [CommonModule, FormsModule, ReactiveFormsModule, ContentHeaderComponent, SandraPrivilegeDirective, SandraSkeletonComponent]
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
    private _graphLinks = signal<{ id: string; x1: number; y1: number; x2: number; y2: number; pathD: string; status: string; type: 'web' | 'physical'; delay: number }[]>([]);
    get graphLinks() { return this._graphLinks(); }

    // Escaneo de puertos al enlace seleccionado
    public portScanLoading = false;
    public portScanError = '';
    public portScanTargetIp = '';
    public portScanOpenPorts: Array<{ puerto: number; servicio?: string; estado?: string; latencia_ms?: number }> = [];
    public portScanCustomPorts = '21, 22, 23, 80, 443, 3306, 5432, 8443, 27017';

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

    toggleViewMode(): void {
        this.selectedClient = null;
        this.viewMode = this.viewMode === 'graph' ? 'table' : 'graph';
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
                    this.processData(data);
                }
            });
    }

    processData(data: NetworkMessage) {
        const rawClients: Client[] = data.message.map(client => ({
            ...client,
            delay: client.delay || Math.round(10 + (this.wsLatencyMs || 12)),
            type: ((client.mac_address || '').includes('WEB') || client.type === 'web' ? 'web' : 'physical') as 'web' | 'physical'
        }));

        const webClients = rawClients.filter(c => c.type === 'web');
        const physicalClients = rawClients.filter(c => c.type === 'physical');

        // Posicionamiento determinístico tipo Arquitectura de Red (arcos laterales simétricos)
        const placeArc = (list: Client[], side: 'left' | 'right') => {
            const n = list.length;
            list.forEach((c, idx) => {
                const t = n <= 1 ? 0.5 : idx / (n - 1); // 0..1
                const y = 20 + t * 62; // 20%..82%
                const curveOffset = Math.sin(t * Math.PI) * 7; // arco sutil hacia afuera/adentro
                const x = side === 'left' ? (24 - curveOffset) : (76 + curveOffset);
                c.x = Math.round(x * 10) / 10;
                c.y = Math.round(y * 10) / 10;
            });
        };

        placeArc(webClients, 'left');
        placeArc(physicalClients, 'right');

        const clients = [...webClients, ...physicalClients];
        const isDetailedView = clients.length < 20;

        // Arcos SVG Bézier (viewBox 1000x600) con flecha adhesiva al borde del nodo
        const graphLinks = clients.map(c => {
            const cx = 500;
            const cy = 300;
            const nx = (c.x! / 100) * 1000;
            const ny = (c.y! / 100) * 600;
            const dx = nx - cx;
            const dy = ny - cy;
            const dist = Math.hypot(dx, dy) || 1;
            const ux = dx / dist;
            const uy = dy / dist;

            // Origen en perímetro del Core (radio ~52) y destino en borde del nodo (radio ~32)
            const sx = cx + ux * 52;
            const sy = cy + uy * 52;
            const ex = nx - ux * 32;
            const ey = ny - uy * 32;

            // Punto de control suave para arco de red
            const mx = (sx + ex) / 2;
            const my = (sy + ey) / 2;
            const arcPull = c.type === 'web' ? -28 : 28;
            const cpx = mx;
            const cpy = my + (ny < cy ? -Math.abs(arcPull) : Math.abs(arcPull)) * 0.55;

            return {
                id: c.id || `${c.type || 'physical'}-${c.name}`,
                x1: 50,
                y1: 50,
                x2: c.x!,
                y2: c.y!,
                pathD: `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${cpx.toFixed(1)} ${cpy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
                status: c.status,
                type: c.type || 'physical',
                delay: c.delay!,
            };
        });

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
        this.portScanOpenPorts = [];
        this.portScanError = '';
        this.portScanTargetIp = '';
    }

    openPortInspector(client: Client): void {
        this.selectClient(client);
        this.escanearPuertosEnlace(client);
    }

    clearSelection() {
        this.selectedClient = null;
        this.portScanOpenPorts = [];
        this.portScanError = '';
        this.portScanTargetIp = '';
    }

    escanearPuertosEnlace(client: Client | null): void {
        if (!client) return;
        const rawAddr = String(client.remote_addr || '').trim();
        const host = rawAddr.replace(/^\[|\]$/g, '').split(':')[0] || '127.0.0.1';
        const puertos = (this.portScanCustomPorts || '')
            .split(',')
            .map(p => Number(p.trim()))
            .filter(p => Number.isInteger(p) && p > 0 && p <= 65535);

        this.portScanLoading = true;
        this.portScanError = '';
        this.portScanOpenPorts = [];
        this.portScanTargetIp = host;

        this.apiService.DiagnosticoEscanearRed({
            ips: [host],
            puertos: puertos.length ? puertos : [21, 22, 23, 80, 443, 3306, 5432, 8443, 27017],
            timeout_ms: 1200,
        })
            .pipe(takeUntil(this.destroy$))
            .subscribe({
                next: (res: any) => {
                    this.portScanLoading = false;
                    const hosts = Array.isArray(res?.hosts) ? res.hosts : (Array.isArray(res?.resultados) ? res.resultados : []);
                    const first = hosts[0] || res;
                    const rawPorts = Array.isArray(first?.puertos_abiertos)
                        ? first.puertos_abiertos
                        : Array.isArray(first?.PuertosAbiertos)
                            ? first.PuertosAbiertos
                            : Array.isArray(first?.puertos)
                                ? first.puertos.filter((p: any) => p?.abierto || p?.estado === 'abierto')
                                : [];

                    this.portScanOpenPorts = rawPorts.map((p: any) =>
                        typeof p === 'number'
                            ? { puerto: p, estado: 'abierto' }
                            : {
                                puerto: p?.puerto ?? p?.port ?? p,
                                servicio: p?.servicio || p?.service || '',
                                estado: p?.estado || 'abierto',
                                latencia_ms: p?.latencia_ms ?? p?.latency_ms,
                            }
                    );
                },
                error: (err: any) => {
                    this.portScanLoading = false;
                    this.portScanError = err?.error?.error || 'No se pudo completar el escaneo de puertos en el enlace.';
                },
            });
    }

    // Backdrop clicks are handled directly by .link-inspector-overlay (click)="clearSelection()"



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
