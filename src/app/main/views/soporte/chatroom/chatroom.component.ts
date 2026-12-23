import { Component, OnInit, OnDestroy, ViewChild, ElementRef, AfterViewChecked, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subject, forkJoin, of, timer } from 'rxjs';
import { catchError, takeUntil } from 'rxjs/operators';
import { CoreCommonModule } from '@core/common.module';
import { ApiService } from '@services/apicore/api.service';
import { LoginService } from '@services/seguridad/login.service';
import { WsSandraService } from '@services/seguridad/ws-sandra.service';
import { SessionService, ConnectionStatus } from '@services/util/session.service';
import { UtilService } from '@services/util/util.service';

declare var feather: any;

interface Message {
    id: string;
    sender: string;
    text: string;
    displayedText?: string; // Para el efecto de escritura
    timestamp: Date;
    type: 'sent' | 'received';
    isTyping?: boolean;
    status?: string;
    isAccepted?: boolean; // Nuevo: Para el check de enviado
    attachments?: any[];
    fileInfo?: {
        name: string;
        size: string;
        extension: string;
        icon: string;
    };
}

interface User {
    id: string;
    name: string;
    mac_address: string;
    remote_addr: string;
    status: 'online' | 'busy' | 'offline';
    history: Message[];
}

interface ChatGroup {
    id: string;
    name: string;
    desc: string;
}

@Component({
    selector: 'app-chatroom',
    templateUrl: './chatroom.component.html',
    styleUrls: ['./chatroom.component.scss'],
    standalone: true,
    imports: [CommonModule, ReactiveFormsModule, RouterModule, CoreCommonModule]
})
export class ChatroomComponent implements OnInit, OnDestroy, AfterViewChecked {
    private readonly destroy$ = new Subject<void>();
    @ViewChild('scrollMe') private myScrollContainer: ElementRef;
    @ViewChild('fileInput') private fileInput: ElementRef;

    // Reactive FormControls
    newMessageCtrl = new FormControl('');
    searchUserCtrl = new FormControl('');
    saveHistoryCtrl = new FormControl(true);
    encryptionActiveCtrl = new FormControl(true);
    analyzeTrafficCtrl = new FormControl(false);

    // Campaña masiva (/sandra_ws/campaign)
    showCampaignModal: boolean = false;
    campaignTargetMode: 'all' | 'groups' | 'users' = 'all';
    campaignTypeCtrl = new FormControl('campaign_mass');
    campaignTitleCtrl = new FormControl('');
    campaignMessageCtrl = new FormControl('');
    campaignGroupsCtrl = new FormControl('');
    campaignUsersCtrl = new FormControl('');
    campaignPersistCtrl = new FormControl(true);
    isSendingCampaign: boolean = false;
    lastCampaignResult: any = null;

    // Monitor de Estatus & Latencia WebSocket
    wsStatusLabel: string = 'Desconectado';
    wsStatusTone: 'online' | 'warn' | 'offline' = 'offline';
    wsLatencyMs: number | null = null;
    wsHealthSnapshot: any = null;
    isRefreshingStatus: boolean = false;

    groups: ChatGroup[] = [
        { id: 'all', name: 'Todos los Canales', desc: 'Difusión global a todas las sesiones' },
        { id: 'Consola_Principal', name: 'Consola_Principal', desc: 'Operadores de consola central' },
        { id: 'Soporte', name: 'Soporte', desc: 'Canal de soporte técnico' },
        { id: 'Monitoreo', name: 'Monitoreo', desc: 'Alertas y telemetría' },
    ];
    activeGroup: ChatGroup | null = null;

    showTools: boolean = false;

    // Variables de carga de archivos
    isUploading: boolean = false;
    uploadProgress: number = 0;



    activeUser: User;
    users: User[] = [];

    messages: Message[] = [];
    newMessage: string = '';
    availableCommands: string[] = ['/silenciar', '/limpiar', '/bloquear', '/rastrear', '/capturar'];
    currentUserName: string = '';
    Token: any;

    constructor(
        private apiService: ApiService,
        private loginService: LoginService,
        private wsSandraService: WsSandraService,
        private sessionService: SessionService,
        private utilService: UtilService,
        private cdr: ChangeDetectorRef
    ) {
        this.Token = this.loginService.getUserDecrypt(sessionStorage.getItem('token'));
    }

    get filteredUsers(): User[] {
        const q = (this.searchUserCtrl.value || '').toLowerCase().trim();
        if (!q) return this.users;
        return this.users.filter((u) =>
            (u.name || '').toLowerCase().includes(q) ||
            (u.remote_addr || '').toLowerCase().includes(q) ||
            (u.mac_address || '').toLowerCase().includes(q)
        );
    }

    ngOnInit(): void {
        this.scrollToBottom();
        this.currentUserName = this.Token?.Usuario?.usuario || 'Admin';

        this.sessionService.connectionStatus$
            .pipe(takeUntil(this.destroy$))
            .subscribe((st) => {
                switch (st) {
                    case ConnectionStatus.CONNECTED:
                        this.wsStatusLabel = 'WSS Conectado';
                        this.wsStatusTone = 'online';
                        break;
                    case ConnectionStatus.CONNECTING:
                    case ConnectionStatus.RECONNECTING:
                        this.wsStatusLabel = st === ConnectionStatus.RECONNECTING ? 'Reconectando...' : 'Conectando...';
                        this.wsStatusTone = 'warn';
                        break;
                    default:
                        this.wsStatusLabel = 'Desconectado';
                        this.wsStatusTone = 'offline';
                        break;
                }
                this.cdr.markForCheck();
            });

        timer(0, 15000)
            .pipe(takeUntil(this.destroy$))
            .subscribe(() => this.refreshChatroomStatus());

        // Suscribirse a mensajes entrantes del WebSocket
        this.wsSandraService.chatroomMessages$
            .pipe(takeUntil(this.destroy$))
            .subscribe((data: any) => {
                const sender = this.resolveOrRegisterUser(data?.from);
                const incomingMsg: Message = {
                    id: data?.id || Date.now().toString(),
                    sender: sender ? sender.name : (data?.from || 'Sistema'),
                    text: typeof data?.message === 'object' ? JSON.stringify(data.message) : (data?.message || ''),
                    displayedText: '',
                    timestamp: data?.time ? new Date(data.time) : new Date(),
                    type: 'received',
                    status: data?.status || 'Cifrado'
                };

                if (sender) {
                    sender.history.push(incomingMsg);
                    if (
                        this.activeUser &&
                        (this.activeUser.id === sender.id ||
                            (this.activeUser.name || '').trim().toLowerCase() === (sender.name || '').trim().toLowerCase())
                    ) {
                        this.messages = [...this.activeUser.history];
                        this.typeMessage(incomingMsg);
                    }
                    this.cdr.detectChanges();
                }
            });
    }

    ngOnDestroy(): void {
        this.destroy$.next();
        this.destroy$.complete();
    }

    refreshChatroomStatus(): void {
        this.isRefreshingStatus = true;
        const t0 = performance.now();
        forkJoin({
            sessions: this.apiService.GetConnectionsWebSocket().pipe(catchError(() => of(null))),
            health: this.apiService.GetWsHealthStatus(true).pipe(catchError(() => of(null))),
        })
            .pipe(takeUntil(this.destroy$))
            .subscribe(({ sessions, health }) => {
                this.wsLatencyMs = Math.max(1, Math.round(performance.now() - t0));
                this.isRefreshingStatus = false;
                this.wsHealthSnapshot = health;

                const rawList = Array.isArray(sessions)
                    ? sessions
                    : Array.isArray(sessions?.message)
                        ? sessions.message
                        : Array.isArray(sessions?.clients)
                            ? sessions.clients
                            : Array.isArray(sessions?.Cuerpo)
                                ? sessions.Cuerpo
                                : [];

                if (rawList.length > 0 || sessions) {
                    const prevHistoryMap = new Map<string, Message[]>();
                    this.users.forEach((u) => prevHistoryMap.set(u.id, u.history));

                    const selfKeys = new Set(
                        [
                            this.Token?.Usuario?.usuario,
                            this.Token?.Usuario?.login,
                            this.Token?.Usuario?.nombre,
                            this.Token?.Usuario?.id,
                            this.Token?.Usuario?.cedula,
                            this.loginService?.Usuario?.login,
                            this.currentUserName,
                        ]
                            .map((v) => String(v || '').trim().toLowerCase())
                            .filter((v) => v.length > 0 && v !== 'admin')
                    );

                    const isSelfUser = (u: any, mappedName: string, mappedId: string): boolean => {
                        const candidates = [
                            mappedId,
                            mappedName,
                            u?.login,
                            u?.userName,
                            u?.usuario,
                            u?.nombre,
                            u?.cedula,
                        ]
                            .map((v) => String(v || '').trim().toLowerCase())
                            .filter(Boolean);
                        return candidates.some((c) => selfKeys.has(c));
                    };

                    this.users = rawList
                        .map((u: any) => {
                            const name = u?.name || u?.Name || u?.login || u?.userName || 'Usuario';
                            const id = u?.id || u?.ID || name;
                            return {
                                raw: u,
                                user: {
                                    id,
                                    name,
                                    mac_address: u?.mac_address || u?.mac || 'WEB',
                                    remote_addr: u?.remote_addr || u?.ip || '',
                                    status: u?.status || 'online',
                                    history: prevHistoryMap.get(id) || [],
                                } as User,
                            };
                        })
                        .filter(({ raw, user }) => !isSelfUser(raw, user.name, user.id))
                        .map(({ user }) => user);

                    if (this.activeUser && !this.users.some((u) => u.id === this.activeUser?.id)) {
                        this.activeUser = null;
                    }

                    if (prevHistoryMap.size === 0) {
                        this.loadStoredHistory();
                    }
                    if (this.users.length > 0 && !this.activeUser && !this.activeGroup) {
                        this.selectUser(this.users[0]);
                    }
                }
                this.cdr.detectChanges();
                setTimeout(() => feather.replace(), 50);
            });
    }

    selectGroup(group: ChatGroup): void {
        this.activeGroup = group;
        this.activeUser = undefined as any;
        this.campaignTargetMode = group.id === 'all' ? 'all' : 'groups';
        if (group.id !== 'all') {
            this.campaignGroupsCtrl.setValue(group.id);
        }
        this.openCampaignModal(this.campaignTargetMode);
    }

    openCampaignModal(mode: 'all' | 'groups' | 'users' = 'all'): void {
        this.campaignTargetMode = mode;
        this.lastCampaignResult = null;
        this.showCampaignModal = true;
        this.cdr.markForCheck();
        setTimeout(() => feather.replace(), 50);
    }

    closeCampaignModal(): void {
        this.showCampaignModal = false;
        this.cdr.markForCheck();
    }

    sendCampaignBroadcast(): void {
        const message = (this.campaignMessageCtrl.value || '').trim();
        if (!message) {
            this.utilService.AlertMini('top-end', 'warning', 'El mensaje de campaña es obligatorio.', 3000);
            return;
        }
        const groups = this.campaignTargetMode === 'groups'
            ? (this.campaignGroupsCtrl.value || '').split(',').map((g) => g.trim()).filter(Boolean)
            : [];
        const users = this.campaignTargetMode === 'users'
            ? (this.campaignUsersCtrl.value || '').split(',').map((u) => u.trim()).filter(Boolean)
            : [];

        this.isSendingCampaign = true;
        this.apiService.BroadcastWsCampaign({
            type: (this.campaignTypeCtrl.value || 'campaign_mass').trim(),
            title: (this.campaignTitleCtrl.value || '').trim() || undefined,
            message,
            groups: groups.length ? groups : undefined,
            users: users.length ? users : undefined,
            persist_offline: Boolean(this.campaignPersistCtrl.value),
        }).subscribe({
            next: (resp) => {
                this.isSendingCampaign = false;
                this.lastCampaignResult = resp?.result || resp;
                this.campaignMessageCtrl.setValue('');
                this.utilService.AlertMini('top-end', 'success', 'Difusión masiva enviada correctamente.', 3000);
                this.cdr.markForCheck();
            },
            error: (err) => {
                this.isSendingCampaign = false;
                const errMsg = err?.error?.error || 'Error enviando campaña masiva WebSocket.';
                this.utilService.AlertMini('top-end', 'error', errMsg, 3500);
                this.cdr.markForCheck();
            }
        });
    }

    private resolveOrRegisterUser(identifier?: string): User | undefined {
        const raw = String(identifier || '').trim();
        if (!raw) return undefined;
        const key = raw.toLowerCase();
        let user = this.users.find(
            u => u.id === raw || (u.name || '').trim().toLowerCase() === key
        );
        if (!user) {
            user = {
                id: raw,
                name: raw,
                mac_address: 'API',
                remote_addr: '',
                status: 'online',
                history: [],
            };
            this.users = [user, ...this.users];
        }
        return user;
    }

    loadStoredHistory() {
        const storedHistory = this.wsSandraService.messages;
        if (!storedHistory || storedHistory.length === 0) return;

        storedHistory.forEach((msg: any) => {
            // Buscar usuario a quien asociar el mensaje
            // Si el mensaje es de 'user', es un mensaje ENVIADO. Necesitamos 'to' para saber a quién.
            // Si el mensaje es de un id de usuario, es un mensaje RECIBIDO.

            if (msg.from === 'user' || msg.from === 'Admin') {
                if (msg.to) {
                    const targetUser = this.resolveOrRegisterUser(msg.to);
                    if (targetUser) {
                        targetUser.history.push({
                            id: msg.id || Date.now().toString(),
                            sender: 'Admin',
                            text: msg.message,
                            displayedText: msg.message,
                            timestamp: msg.time ? new Date(msg.time) : new Date(),
                            type: 'sent',
                            status: msg.status || 'Cifrado',
                            isAccepted: msg.isAccepted || false
                        });
                    }
                }
            } else {
                const sender = this.resolveOrRegisterUser(msg.from);
                if (sender) {
                    sender.history.push({
                        id: msg.id || Date.now().toString(),
                        sender: sender.name,
                        text: msg.message,
                        displayedText: msg.message,
                        timestamp: msg.time ? new Date(msg.time) : new Date(),
                        type: 'received',
                        status: msg.status || 'Cifrado'
                    });
                }
            }
        });
        this.cdr.detectChanges();
    }

    ngAfterViewChecked() {
        this.scrollToBottom();
    }

    sendMessage() {
        const msg = this.newMessageCtrl.value;
        if (!msg || msg.trim() === '') return;

        // Lógica simple para comandos
        if (msg.startsWith('/')) {
            const command = msg.split(' ')[0];
            this.executeCommand(command);
            this.newMessageCtrl.setValue('');
            return;
        }

        const msgHistory: Message = {
            id: Date.now().toString(),
            sender: 'Admin',
            text: msg,
            displayedText: msg,
            timestamp: new Date(),
            type: 'sent',
            status: 'Cifrado'
        };

        this.messages.push(msgHistory);
        if (this.activeUser) {
            this.activeUser.history.push(msgHistory);
        }

        // Mapeo de Payload para el Backend (Sandra ResponsePayload)
        const payload = {
            type: 'chat',
            clientId: this.activeUser?.id, // UUID del cliente/usuario
            message: msg,
            from: this.Token?.Usuario?.usuario || 'sistema', // Usuario desde JWT session
            To: this.activeUser?.name
        };

        // Persistir en el historial local (chat_history)
        this.wsSandraService.saveChatroomMessage({
            from: 'Admin',
            to: this.activeUser?.id,
            message: msg,
            id: msgHistory.id,
            time: msgHistory.timestamp.toISOString(),
            status: msgHistory.status
        });

        const originalId = msgHistory.id;
        const originalMessage = msg;
        this.newMessageCtrl.setValue('');

        this.apiService.SendMessage(payload).subscribe(
            (data: any) => {
                console.log('Respuesta del servidor:', data);

                // Si el servidor confirma la entrega
                if (data && data.status === 'success' || (data.message && data.message.includes('enviado'))) {
                    // Buscar el mensaje original en la lista actual y en el historial del usuario activo
                    const msgToUpdate = this.messages.find(m => m.id === originalId);
                    if (msgToUpdate) {
                        msgToUpdate.isAccepted = true;
                        msgToUpdate.status = 'Enviado';
                    }

                    if (this.activeUser) {
                        const histMsg = this.activeUser.history.find(m => m.id === originalId);
                        if (histMsg) {
                            histMsg.isAccepted = true;
                            histMsg.status = 'Enviado';
                        }
                    }

                    // Actualizar en el historial persistente (buscando en el array de WsSandraService)
                    const persistentMsg = this.wsSandraService.messages.find(m => m.id === originalId);
                    if (persistentMsg) {
                        persistentMsg.isAccepted = true;
                        persistentMsg.status = 'Enviado';
                        // Forzar guardado en localStorage
                        localStorage.setItem('chat_history', JSON.stringify(this.wsSandraService.messages));
                    }
                }
            },
            (error: any) => {
                console.error('Error al enviar mensaje:', error);
                const msgToUpdate = this.messages.find(m => m.id === originalId);
                if (msgToUpdate) {
                    msgToUpdate.status = 'Error';
                }
            }
        );
    }

    typeMessage(msg: Message) {
        let i = 0;
        const fullText = msg.text;
        msg.displayedText = '';

        const interval = setInterval(() => {
            if (i < fullText.length) {
                msg.displayedText += fullText.charAt(i);
                i++;
                this.scrollToBottom();
            } else {
                clearInterval(interval);
            }
        }, 30);
    }

    executeCommand(cmd: string) {
        const msg: Message = {
            id: 'c' + Date.now(),
            sender: 'SISTEMA',
            text: `[SISTEMA] Comando ejecutado: ${cmd}`,
            displayedText: `[SISTEMA] Comando ejecutado: ${cmd}`,
            timestamp: new Date(),
            type: 'received'
        };
        this.messages.push(msg);
        if (this.activeUser) this.activeUser.history.push(msg);
    }

    selectUser(user: User) {
        this.activeGroup = null;
        this.activeUser = user;
        // Al seleccionar, mostramos el texto completo sin efectos de escritura para historial
        this.messages = user.history.map(m => {
            if (!m.displayedText) m.displayedText = m.text;
            return m;
        });
    }

    scrollToBottom(): void {
        try {
            this.myScrollContainer.nativeElement.scrollTop = this.myScrollContainer.nativeElement.scrollHeight;
        } catch (err) { }
    }

    onAttach() {
        this.fileInput.nativeElement.click();
    }

    handleFileUpload(event: any) {
        const file = event.target.files[0];
        if (!file) return;

        this.isUploading = true;
        this.uploadProgress = 0;

        // Simular progreso de carga
        const interval = setInterval(() => {
            if (this.uploadProgress < 100) {
                this.uploadProgress += 10;
            } else {
                clearInterval(interval);
                this.isUploading = false;

                const extension = file.name.split('.').pop()?.toUpperCase() || 'FILE';

                const payload = {
                    type: 'chat',
                    id: this.activeUser?.id,
                    message: `Archivo enviado: ${file.name} (${(file.size / 1024).toFixed(2)} KB)`,
                    from: this.loginService.Usuario?.login || 'sistema',
                    timestamp: new Date().toISOString(),
                    operation: 'file_transfer' // Metadata adicional si fuera necesario
                };

                const msgHistory: Message = {
                    id: Date.now().toString(),
                    sender: 'Admin',
                    text: '',
                    timestamp: new Date(),
                    type: 'sent',
                    status: 'Transferido',
                    fileInfo: {
                        name: file.name,
                        size: (file.size / 1024).toFixed(2) + ' KB',
                        extension: extension,
                        icon: this.getFileIcon(extension)
                    }
                };

                this.messages.push(msgHistory);
                if (this.activeUser) {
                    this.activeUser.history.push(msgHistory);
                }

                // Persistir en el historial local (chat_history)
                this.wsSandraService.saveChatroomMessage({
                    from: 'Admin',
                    to: this.activeUser?.id,
                    message: payload.message,
                    id: msgHistory.id,
                    time: msgHistory.timestamp.toISOString(),
                    status: msgHistory.status
                });

                this.apiService.SendMessage(payload).subscribe();
                this.uploadProgress = 0;
            }
        }, 200);
    }

    getFileIcon(ext: string): string {
        const icons: any = {
            'PDF': 'file-text',
            'DOC': 'file-text',
            'DOCX': 'file-text',
            'XLS': 'file-text',
            'XLSX': 'file-text',
            'JPG': 'image',
            'PNG': 'image',
            'GIF': 'image',
            'ZIP': 'archive',
            'RAR': 'archive',
            'LOG': 'database',
            'TXT': 'file-text'
        };
        return icons[ext] || 'file';
    }
}