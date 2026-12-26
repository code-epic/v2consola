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
import { ChatroomSseService } from './services/chatroom-sse.service';
import { SdcMiapBridgeService } from './services/sdc-miap-bridge.service';
import { EncryptedFilebucketService } from './services/encrypted-filebucket.service';
import { MiapSessionOrchestratorService } from './services/miap-session-orchestrator.service';
import { ChatroomRichMessage, ConnectedPeer, MiapInviteSignal, MiapSessionSnapshot } from './models/miap-chatroom.models';
import { MiapPrivateChannelComponent } from './components/miap-private-channel/miap-private-channel.component';

import * as feather from 'feather-icons';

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
    login?: string;
    role?: string;
    domain?: string;
    presence?: string;
    transports?: string[];
    miapCapable?: boolean;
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
    imports: [CommonModule, ReactiveFormsModule, RouterModule, CoreCommonModule, MiapPrivateChannelComponent]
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

    // Segmentación explícita de canales (Canal Real Activo vs Canal Privado MIAP)
    activeChannelSegment: 'real' | 'private' = 'real';
    private readonly recentNaturalMsgIds = new Set<string>();

    // MIAP 1.0 / presencia SSE
    sseConnected = false;
    connectedPeers: ConnectedPeer[] = [];
    pendingMiapInvite: MiapInviteSignal | null = null;
    miapSnapshot: MiapSessionSnapshot;
    privateModeForPeerLogin = '';
    revealSecretId: string | null = null;
    revealSecretValue = '';
    revealSecretTimer: any = null;
    secretLabelCtrl = new FormControl('Secreto seguro');
    secretKindCtrl = new FormControl('password');
    secretValueCtrl = new FormControl('');
    secretTtlCtrl = new FormControl(10);
    secretClipboardTtlCtrl = new FormControl(15);
    showSecretComposer = false;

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
    privatePeers: ConnectedPeer[] = [];
    activePrivatePeer: ConnectedPeer | null = null;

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
        private cdr: ChangeDetectorRef,
        private chatroomSse: ChatroomSseService,
        private sdcBridge: SdcMiapBridgeService,
        private fileBucketService: EncryptedFilebucketService,
        private miap: MiapSessionOrchestratorService
    ) {
        this.Token = this.loginService.getUserDecrypt(sessionStorage.getItem('token'));
        this.miapSnapshot = this.miap.currentSnapshot;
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

    get filteredPrivatePeers(): ConnectedPeer[] {
        const q = (this.searchUserCtrl.value || '').toLowerCase().trim();
        if (!q) return this.privatePeers;
        return this.privatePeers.filter((p) =>
            (p.displayName || '').toLowerCase().includes(q) ||
            (p.login || '').toLowerCase().includes(q) ||
            (p.transports || []).join(' ').toLowerCase().includes(q)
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

        this.chatroomSse.sseConnected$
            .pipe(takeUntil(this.destroy$))
            .subscribe((v) => { this.sseConnected = v; this.cdr.markForCheck(); });
        this.chatroomSse.presenceSnapshot$
            .pipe(takeUntil(this.destroy$))
            .subscribe((peers) => this.mergePresenceSnapshot(peers));
        this.chatroomSse.authErrors$
            .pipe(takeUntil(this.destroy$))
            .subscribe((e) => this.utilService.AlertMini('top-end', 'error', e.message, 3500));
        this.chatroomSse.naturalMessages$
            .pipe(takeUntil(this.destroy$))
            .subscribe((data) => this.handleNaturalIncoming(data));
        this.chatroomSse.miapInvites$
            .pipe(takeUntil(this.destroy$))
            .subscribe((invite) => this.handleMiapInvite(invite));

        // Ambos transportes (SSE natural + WebSocket) alimentan el Canal Real Activo con deduplicación por ID
        this.wsSandraService.chatroomMessages$
            .pipe(takeUntil(this.destroy$))
            .subscribe((data: any) => {
                this.handleNaturalIncoming(data);
            });

        this.miap.snapshot$
            .pipe(takeUntil(this.destroy$))
            .subscribe((snap) => {
                this.miapSnapshot = snap;
                if (snap.state === 'active_e2ee' && snap.peerLogin) {
                    this.privateModeForPeerLogin = snap.peerLogin.toLowerCase();
                }
                if (snap.state === 'idle') {
                    this.privateModeForPeerLogin = '';
                    this.hideRevealedSecret();
                }
                this.cdr.markForCheck();
            });
        this.miap.messagesChanged$
            .pipe(takeUntil(this.destroy$))
            .subscribe((peerLogin) => {
                if (this.activeUser && (this.activeUser.login || this.activeUser.name || '').toLowerCase() === peerLogin.toLowerCase()) {
                    this.messages = this.getRenderedMessagesForActive();
                    this.cdr.detectChanges();
                    this.scrollToBottom();
                }
            });

        this.chatroomSse.start();
        void this.sdcBridge.ensureConnected();
        void this.miap.fetchPendingInvites().then((invites) => {
            if (invites.length > 0 && !this.pendingMiapInvite) {
                this.handleMiapInvite(invites[invites.length - 1]);
            }
        });
    }

    ngOnDestroy(): void {
        this.destroy$.next();
        this.destroy$.complete();
        this.chatroomSse.stop();
        this.hideRevealedSecret();
        this.miap.purgeAllVolatileData();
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

    // =====================================================================
    // MIAP 1.0 / Presencia / Mensajería privada
    // =====================================================================
    selfIdentity() {
        const u = this.Token?.Usuario || {};
        return {
            login: String(u.usuario || u.login || this.currentUserName || 'admin').trim(),
            name: String(u.nombre || u.usuario || this.currentUserName || 'Admin').trim(),
            role: String(u.rol || u.role || 'Operador'),
            domain: String(u.dominio || u.domain || 'sandra.core')
        };
    }

    private handleNaturalIncoming(data: any): void {
        if (!data || data.type === 'miap_invite') return;
        const dedupKey = String(data?.id || `${data?.from || ''}:${data?.time || ''}:${typeof data?.message === 'object' ? JSON.stringify(data.message) : (data?.message || '')}`);
        if (this.recentNaturalMsgIds.has(dedupKey)) return;
        this.recentNaturalMsgIds.add(dedupKey);
        if (this.recentNaturalMsgIds.size > 300) {
            const first = this.recentNaturalMsgIds.values().next().value;
            if (first) this.recentNaturalMsgIds.delete(first);
        }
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
            // Persistencia local existente (natural) solo fuera de modo privado
            if (this.saveHistoryCtrl.value) {
                this.wsSandraService.saveChatroomMessage({
                    from: sender.name,
                    to: this.currentUserName,
                    message: incomingMsg.text,
                    id: incomingMsg.id,
                    time: incomingMsg.timestamp.toISOString(),
                    status: incomingMsg.status
                });
            }
            if (
                this.activeUser &&
                (this.activeUser.id === sender.id ||
                    (this.activeUser.name || '').trim().toLowerCase() === (sender.name || '').trim().toLowerCase())
            ) {
                if (this.isPrivateModeForActive()) {
                    this.messages = this.getRenderedMessagesForActive();
                } else {
                    this.messages = this.mapNaturalHistory(sender.history);
                    this.typeMessage(incomingMsg);
                }
            }
            this.cdr.detectChanges();
        }
    }

    private handleMiapInvite(invite: MiapInviteSignal): void {
        const selfLogin = this.selfIdentity().login.toLowerCase();
        const sameLogin = invite.from_login.toLowerCase() === selfLogin;
        const fromSdcToWeb = String(invite.from_transport || '').toUpperCase() === 'SDC' && !this.sdcBridge.isAvailable;
        if (sameLogin && !fromSdcToWeb) return;
        // Si ya hay sesión activa/negociando con ese peer+session, ignorar
        if (this.miapSnapshot.sessionId === invite.session_id && this.miapSnapshot.state !== 'idle') return;
        this.pendingMiapInvite = invite;
        // Auto-registro visual del peer emisor si no existe
        this.resolveOrRegisterUser(invite.from_login);
        this.utilService.AlertMini('top-end', 'info', `Solicitud de canal privado MIAP de ${invite.from_name || invite.from_login}.`, 3500);
        this.cdr.markForCheck();
    }

    private mergePresenceSnapshot(peers: ConnectedPeer[]): void {
        this.connectedPeers = peers;
        const selfKeys = new Set([this.selfIdentity().login.toLowerCase(), (this.currentUserName || '').toLowerCase()]);
        this.privatePeers = peers.filter((p) => {
            const loginLower = (p.login || p.name || '').toLowerCase();
            if (!selfKeys.has(loginLower)) return true;
            // Permitir puente SDC -> Web cuando el mismo usuario está conectado en Desktop
            return !this.sdcBridge.isAvailable && (p.transports || []).some((t) => String(t).toUpperCase() === 'SDC');
        });

        if (this.activePrivatePeer) {
            const k = (this.activePrivatePeer.login || '').toLowerCase();
            const refreshed = this.privatePeers.find((p) => p.login.toLowerCase() === k);
            if (refreshed) this.activePrivatePeer = refreshed;
        } else if (this.privatePeers.length > 0) {
            this.activePrivatePeer = this.privatePeers[0];
        }
        this.cdr.detectChanges();
        setTimeout(() => feather.replace(), 50);
    }

    selectPrivatePeer(peer: ConnectedPeer): void {
        this.activePrivatePeer = peer;
        this.cdr.markForCheck();
    }

    activePeer(): ConnectedPeer | null {
        if (this.activeChannelSegment === 'private') {
            if (this.activePrivatePeer) return this.activePrivatePeer;
            if (this.privatePeers.length > 0) return this.privatePeers[0];
        }
        if (!this.activeUser) return null;
        const login = (this.activeUser.login || this.activeUser.name || '').toLowerCase();
        return this.connectedPeers.find((p) => p.login.toLowerCase() === login) || {
            id: this.activeUser.id,
            login: this.activeUser.login || this.activeUser.name,
            name: this.activeUser.name,
            displayName: this.activeUser.name,
            role: this.activeUser.role || 'Operador',
            domain: this.activeUser.domain || 'sandra.core',
            mac_address: this.activeUser.mac_address,
            remote_addr: this.activeUser.remote_addr,
            status: this.activeUser.status,
            presence: (this.activeUser.presence as any) || 'available',
            transports: (this.activeUser.transports as any) || ['Web'],
            miapCapable: this.activeUser.miapCapable ?? true
        };
    }

    isPrivateModeForActive(): boolean {
        if (!this.activeUser) return false;
        const key = (this.activeUser.login || this.activeUser.name || '').toLowerCase();
        return this.privateModeForPeerLogin === key && this.miapSnapshot.state !== 'idle';
    }

    switchChannelSegment(segment: 'real' | 'private'): void {
        this.activeChannelSegment = segment;
        this.cdr.markForCheck();
    }

    handlePrivateStateChange(snap: MiapSessionSnapshot): void {
        this.miapSnapshot = snap;
        this.cdr.markForCheck();
    }

    getRenderedMessagesForActive(): Message[] {
        if (!this.activeUser) return [];
        return this.mapNaturalHistory(this.activeUser.history || []);
    }

    private mapNaturalHistory(list: Message[]): Message[] {
        return (list || []).map((m) => ({ ...m, displayedText: m.displayedText || m.text }));
    }

    private mapPrivateToView(m: ChatroomRichMessage): Message {
        return {
            id: m.id,
            sender: m.sender,
            text: m.text,
            displayedText: m.displayedText || m.text,
            timestamp: m.timestamp,
            type: m.type === 'system' ? 'received' : m.type,
            status: m.status,
            isAccepted: m.isAccepted,
            fileInfo: m.attachment ? {
                name: m.attachment.origName,
                size: m.attachment.sizeLabel,
                extension: m.attachment.extension,
                icon: m.attachment.icon
            } : undefined,
            attachments: m.secretBox ? [{ __miapSecret: true, box: m.secretBox, msgId: m.id }] : (m.attachment ? [{ __miapFile: true, attachment: m.attachment }] : undefined)
        };
    }

    async startPrivateChannel(): Promise<void> {
        const peer = this.activePeer();
        if (!peer) return;
        this.activeChannelSegment = 'private';
        try {
            await this.miap.startPrivateChannel(peer, this.selfIdentity());
            this.privateModeForPeerLogin = peer.login.toLowerCase();
            this.utilService.AlertMini('top-end', 'success', 'Negociando canal privado MIAP 1.0...', 2500);
        } catch (e: any) {
            this.utilService.AlertMini('top-end', 'error', e?.message || 'No se pudo iniciar canal MIAP.', 4000);
        }
        this.cdr.markForCheck();
    }

    async acceptMiapInvite(): Promise<void> {
        if (!this.pendingMiapInvite) return;
        const invite = this.pendingMiapInvite;
        this.pendingMiapInvite = null;
        this.activeChannelSegment = 'private';
        const peer = this.connectedPeers.find((p) => p.login.toLowerCase() === invite.from_login.toLowerCase()) || this.activePeer() || undefined;
        try {
            await this.miap.acceptIncomingInvite(invite, peer, this.selfIdentity());
            this.privateModeForPeerLogin = invite.from_login.toLowerCase();
            const u = this.resolveOrRegisterUser(invite.from_login);
            if (u) this.selectUser(u);
            this.utilService.AlertMini('top-end', 'success', 'Canal privado MIAP en negociación.', 2500);
        } catch (e: any) {
            this.utilService.AlertMini('top-end', 'error', e?.message || 'No se pudo aceptar invitación MIAP.', 4000);
        }
        this.cdr.markForCheck();
    }

    rejectMiapInvite(): void {
        if (this.pendingMiapInvite) {
            void this.miap.rejectIncomingInvite(this.pendingMiapInvite, this.selfIdentity().login);
        }
        this.pendingMiapInvite = null;
    }

    async closePrivateChannel(): Promise<void> {
        await this.miap.destroyActiveSession(true);
        this.privateModeForPeerLogin = '';
        this.showSecretComposer = false;
        if (this.activeUser) this.messages = this.getRenderedMessagesForActive();
        this.cdr.markForCheck();
    }

    miapBannerText(): string {
        const s = this.miapSnapshot;
        if (!s || s.state === 'idle') return 'Chat natural (texto plano en canal regular).';
        const base = `miap://${s.sessionId.slice(0, 8)} · ${s.state} · ${s.engine}/${s.transport}`;
        if (s.state === 'active_e2ee') return `${base} · SAS ${s.fingerprintSas} · e${s.epoch}`;
        if (s.errorMessage) return `${base} · ${s.errorMessage}`;
        return base;
    }

    toggleSecretComposer(): void {
        this.showSecretComposer = !this.showSecretComposer;
    }

    async sendSecret(): Promise<void> {
        const value = String(this.secretValueCtrl.value || '');
        if (!value.trim()) return;
        try {
            await this.miap.sendEncryptedSecret({
                label: String(this.secretLabelCtrl.value || 'Secreto protegido'),
                secretKind: (String(this.secretKindCtrl.value || 'password') as any),
                value,
                ttlRevealSec: Number(this.secretTtlCtrl.value || 10),
                autoClearClipboardSec: Number(this.secretClipboardTtlCtrl.value || 15)
            }, this.selfIdentity().name);
            this.secretValueCtrl.setValue('');
            this.showSecretComposer = false;
        } catch (e: any) {
            this.utilService.AlertMini('top-end', 'error', e?.message || 'No se pudo enviar secreto MIAP.', 4000);
        }
        this.cdr.markForCheck();
    }

    isSecretMessage(msg: Message): boolean {
        return !!msg.attachments?.[0]?.__miapSecret;
    }
    secretMeta(msg: Message): any {
        return msg.attachments?.[0]?.box;
    }
    isMiapFileMessage(msg: Message): boolean {
        return !!msg.attachments?.[0]?.__miapFile;
    }
    miapFileMeta(msg: Message): any {
        return msg.attachments?.[0]?.attachment;
    }

    revealSecret(msg: Message): void {
        const box = this.secretMeta(msg);
        if (!box) return;
        this.hideRevealedSecret();
        this.revealSecretId = msg.id;
        this.revealSecretValue = this.miap.unmaskSecretString(box);
        this.revealSecretTimer = setTimeout(() => this.hideRevealedSecret(), (box.ttlRevealSec || 10) * 1000);
    }
    hideRevealedSecret(): void {
        if (this.revealSecretTimer) { clearTimeout(this.revealSecretTimer); this.revealSecretTimer = null; }
        if (this.revealSecretValue) this.revealSecretValue = '';
        this.revealSecretId = null;
    }
    async copySecret(msg: Message): Promise<void> {
        const box = this.secretMeta(msg);
        if (!box) return;
        try {
            await this.miap.copySecretSecurely(box);
            this.utilService.AlertMini('top-end', 'success', `Secreto copiado. Limpieza automática en ${box.autoClearClipboardSec}s.`, 2500);
        } catch (e: any) {
            this.utilService.AlertMini('top-end', 'error', e?.message || 'No se pudo copiar el secreto.', 3000);
        }
    }

    async openMiapAttachment(msg: Message): Promise<void> {
        const att = this.miapFileMeta(msg);
        if (!att) return;
        try {
            if (att.isEncryptedMiap && att.miapRef) {
                const { objectUrl } = await this.fileBucketService.downloadAndDecryptMiapFile(att.miapRef);
                window.open(objectUrl, '_blank');
            } else {
                const url = await this.fileBucketService.downloadNaturalBlobUrl(att.bucketId, att.objectName, att.origMime);
                window.open(url, '_blank');
            }
        } catch (e: any) {
            this.utilService.AlertMini('top-end', 'error', e?.message || 'No se pudo abrir el archivo.', 3500);
        }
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
        const msg = String(this.newMessageCtrl.value || '');
        if (!msg || msg.trim() === '') return;

        // Lógica simple para comandos
        if (msg.startsWith('/')) {
            const command = msg.split(' ')[0];
            this.executeCommand(command);
            this.newMessageCtrl.setValue('');
            return;
        }

        // Canal Real Activo: envía siempre por el canal regular WS/SSE (el canal privado MIAP vive en su componente)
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

        const payload = {
            type: 'chat',
            clientId: this.activeUser?.id,
            message: msg,
            from: this.Token?.Usuario?.usuario || 'sistema',
            To: this.activeUser?.name
        };

        // Persistir historial natural local (solo modo no privado)
        if (this.saveHistoryCtrl.value) {
            this.wsSandraService.saveChatroomMessage({
                from: 'Admin',
                to: this.activeUser?.id,
                message: msg,
                id: msgHistory.id,
                time: msgHistory.timestamp.toISOString(),
                status: msgHistory.status
            });
        }

        const originalId = msgHistory.id;
        this.newMessageCtrl.setValue('');

        this.apiService.SendMessage(payload).subscribe({
            next: (data: any) => {
                if (data && (data.status === 'success' || (data.message && String(data.message).includes('enviado')))) {
                    const msgToUpdate = this.messages.find(m => m.id === originalId);
                    if (msgToUpdate) { msgToUpdate.isAccepted = true; msgToUpdate.status = 'Enviado'; }
                    if (this.activeUser) {
                        const histMsg = this.activeUser.history.find(m => m.id === originalId);
                        if (histMsg) { histMsg.isAccepted = true; histMsg.status = 'Enviado'; }
                    }
                    if (this.saveHistoryCtrl.value) {
                        const persistentMsg = this.wsSandraService.messages.find((m: any) => m.id === originalId);
                        if (persistentMsg) {
                            persistentMsg.isAccepted = true;
                            persistentMsg.status = 'Enviado';
                            localStorage.setItem('chat_history', JSON.stringify(this.wsSandraService.messages));
                        }
                    }
                }
            },
            error: () => {
                const msgToUpdate = this.messages.find(m => m.id === originalId);
                if (msgToUpdate) msgToUpdate.status = 'Error';
                this.cdr.markForCheck();
            }
        });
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
        this.messages = this.getRenderedMessagesForActive();
        setTimeout(() => feather.replace(), 0);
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
        const file: File | undefined = event?.target?.files?.[0];
        if (!file) return;

        this.isUploading = true;
        this.uploadProgress = 0;

        const finish = () => {
            this.isUploading = false;
            this.uploadProgress = 0;
            if (this.fileInput?.nativeElement) this.fileInput.nativeElement.value = '';
            this.cdr.markForCheck();
        };

        // Modo natural (Canal Real Activo): subida real a FileBucket + mensaje de referencia
        const bucketId = `chatroom-${String(this.activeUser?.login || this.activeUser?.name || 'general').toLowerCase()}`.replace(/[^a-z0-9_-]/g, '-').slice(0, 48);
        void this.fileBucketService.uploadNaturalAttachment(file, bucketId, (pct) => {
            this.uploadProgress = pct;
            this.cdr.markForCheck();
        }).then((uploaded) => {
            const msgHistory: Message = {
                id: Date.now().toString(),
                sender: 'Admin',
                text: '',
                timestamp: new Date(),
                type: 'sent',
                status: 'Transferido',
                fileInfo: {
                    name: uploaded.attachment.origName,
                    size: uploaded.attachment.sizeLabel,
                    extension: uploaded.attachment.extension,
                    icon: uploaded.attachment.icon
                },
                attachments: [{ __miapFile: true, attachment: uploaded.attachment }]
            };
            this.messages.push(msgHistory);
            if (this.activeUser) this.activeUser.history.push(msgHistory);

            const payload = {
                type: 'chat',
                clientId: this.activeUser?.id,
                message: `Archivo: ${uploaded.attachment.origName} (${uploaded.attachment.sizeLabel}) [FileBucket:${uploaded.attachment.bucketId}/${uploaded.attachment.objectName}]`,
                from: this.Token?.Usuario?.usuario || 'sistema',
                To: this.activeUser?.name
            };
            if (this.saveHistoryCtrl.value) {
                this.wsSandraService.saveChatroomMessage({
                    from: 'Admin',
                    to: this.activeUser?.id,
                    message: payload.message,
                    id: msgHistory.id,
                    time: msgHistory.timestamp.toISOString(),
                    status: msgHistory.status
                });
            }
            this.apiService.SendMessage(payload).subscribe({ next: () => {}, error: () => {} });
            finish();
        }).catch((e: any) => {
            this.utilService.AlertMini('top-end', 'error', e?.message || 'Error subiendo archivo a FileBucket.', 4000);
            finish();
        });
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