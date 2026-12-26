import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Subject, Subscription } from 'rxjs';
import { firstValueFrom } from 'rxjs';
import { environment } from 'environments/environment';
import { ApiService, getHttpOptions } from '@services/apicore/api.service';
import { SdcMiapBridgeService } from './sdc-miap-bridge.service';
import { EncryptedFilebucketService } from './encrypted-filebucket.service';
import {
    ChatroomRichMessage,
    ConnectedPeer,
    MIAP_FLAG_ACK,
    MIAP_FLAG_FILE_REF,
    MIAP_FLAG_SECRET,
    MIAP_FLAG_TEXT,
    MiapFileRefPayload,
    MiapInviteSignal,
    MiapPayloadV1,
    MiapSecretPayload,
    MiapSessionSnapshot,
    VolatileSecretBox
} from '../models/miap-chatroom.models';

const COUNTER_DIR_BIT = 0x80000000;
const COUNTER_SEQ_MASK = 0x7fffffff;

interface WebCryptoEpochState {
    epoch: number;
    headerKey: Uint8Array;
    txCk: Uint8Array;
    rxCk: Uint8Array;
}

@Injectable({ providedIn: 'root' })
export class MiapSessionOrchestratorService implements OnDestroy {
    private readonly snapshotSubject = new BehaviorSubject<MiapSessionSnapshot>(this.emptySnapshot());
    public readonly snapshot$ = this.snapshotSubject.asObservable();

    private readonly messagesChangedSubject = new Subject<string>();
    public readonly messagesChanged$ = this.messagesChangedSubject.asObservable();

    /** Memoria estrictamente volátil por login remoto (JAMÁS se persiste en storage) */
    private readonly privateHistories = new Map<string, ChatroomRichMessage[]>();

    private bridgeSub?: Subscription;
    private sseAbort: AbortController | null = null;
    private ssePeerToken = '';
    private pingInterval: ReturnType<typeof setInterval> | null = null;
    private lastPingSentAt = 0;

    // Estado criptográfico en RAM para modo WebCrypto puro (fuera de SDC)
    private webLocalPrivateKey: CryptoKey | null = null;
    private webLocalPublicBytes: Uint8Array | null = null;
    private webRootKey: Uint8Array | null = null;
    private webSessionIdBytes: Uint8Array | null = null;
    private webIsInitiator = false;
    private webCurrentEpoch: WebCryptoEpochState | null = null;
    private webPrevEpoch: WebCryptoEpochState | null = null;
    private webSendSeq = 0;
    private webRecvSeq = 0;
    private webSeen = new Set<string>();

    constructor(
        private http: HttpClient,
        private apiService: ApiService,
        private sdcBridge: SdcMiapBridgeService,
        private fileBucketService: EncryptedFilebucketService,
        private zone: NgZone
    ) {
        this.bridgeSub = this.sdcBridge.events$.subscribe((ev) => {
            this.zone.run(() => this.handleSdcBridgeEvent(ev));
        });
    }

    ngOnDestroy(): void {
        void this.destroyActiveSession(false);
        this.bridgeSub?.unsubscribe();
    }

    get currentSnapshot(): MiapSessionSnapshot {
        return this.snapshotSubject.value;
    }

    getPrivateHistory(peerLogin: string): ChatroomRichMessage[] {
        return [...(this.privateHistories.get(peerLogin.toLowerCase()) || [])];
    }

    clearPrivateHistory(peerLogin: string): void {
        const key = (peerLogin || '').toLowerCase();
        if (!key) return;
        this.privateHistories.delete(key);
        this.messagesChangedSubject.next(key);
    }

    /**
     * Inicia un canal privado MIAP 1.0 con un usuario conectado y le envía señalización opaca de rendez-vous.
     */
    async startPrivateChannel(
        peer: ConnectedPeer,
        selfInfo: { login: string; name: string; role: string; domain: string },
        existingSessionId?: string
    ): Promise<void> {
        await this.destroyActiveSession(false);

        const sessionId = existingSessionId || this.generateRandomHex(16);
        const useSdc = await this.sdcBridge.ensureConnected();

        this.updateSnapshot({
            ...this.emptySnapshot(),
            state: 'negotiating',
            sessionId,
            peerLogin: peer.login,
            peerName: peer.displayName || peer.name,
            peerRole: peer.role,
            peerDomain: peer.domain,
            engine: useSdc ? 'rust-sdc' : 'webcrypto-ram',
            transport: useSdc ? 'SDC-WSS' : 'MIAP-SSE'
        });

        try {
            if (useSdc) {
                const token = this.readVolatileJwt();
                await this.sdcBridge.invoke('MIAP_CONNECT_SESSION', {
                    sessionId,
                    jwt: token || undefined
                });
            } else {
                await this.connectViaWebCryptoSse(sessionId);
            }

            this.updateSnapshot({
                ...this.currentSnapshot,
                state: 'awaiting_peer'
            });
            this.startKeepalivePing();

            // Si somos quienes iniciamos la sesión, enviar invitación opaca de rendez-vous al par
            if (!existingSessionId) {
                await firstValueFrom(
                    this.apiService.SendMessage({
                        type: 'miap_invite',
                        clientId: '',
                        to: peer.login,
                        from: selfInfo.login,
                        message: 'Invitación a Canal Privado MIAP 1.0',
                        meta: {
                            session_id: sessionId,
                            from_login: selfInfo.login,
                            from_name: selfInfo.name,
                            from_role: selfInfo.role,
                            from_domain: selfInfo.domain,
                            from_transport: useSdc ? 'SDC' : 'Web'
                        }
                    })
                ).catch(() => {});
            }
        } catch (err: any) {
            this.handleAuthorizationOrTransportError(err);
        }
    }

    async acceptIncomingInvite(
        invite: MiapInviteSignal,
        peer: ConnectedPeer | undefined,
        selfInfo: { login: string; name: string; role: string; domain: string }
    ): Promise<void> {
        const targetPeer: ConnectedPeer = peer || {
            id: invite.from_login,
            login: invite.from_login,
            name: invite.from_login,
            displayName: invite.from_name || invite.from_login,
            role: invite.from_role || 'Operador',
            domain: invite.from_domain || 'sandra.core',
            mac_address: 'MIAP',
            remote_addr: '',
            status: 'busy',
            presence: 'in_private_channel',
            transports: ['MIAP 1.0'],
            miapCapable: true
        };
        await this.startPrivateChannel(targetPeer, selfInfo, invite.session_id);
        void firstValueFrom(
            this.apiService.SendMessage({
                type: 'miap_signal',
                clientId: '',
                to: invite.from_login,
                from: selfInfo.login,
                message: 'Invitación MIAP 1.0 aceptada',
                meta: {
                    session_id: invite.session_id,
                    action: 'accept'
                }
            })
        ).catch(() => {});
    }

    async rejectIncomingInvite(invite: MiapInviteSignal, selfLogin: string): Promise<void> {
        if (!invite?.from_login || !invite?.session_id) return;
        await firstValueFrom(
            this.apiService.SendMessage({
                type: 'miap_signal',
                clientId: '',
                to: invite.from_login,
                from: selfLogin,
                message: 'Invitación MIAP 1.0 rechazada',
                meta: {
                    session_id: invite.session_id,
                    action: 'reject'
                }
            })
        ).catch(() => {});
    }

    async fetchPendingInvites(): Promise<MiapInviteSignal[]> {
        try {
            const resp = await firstValueFrom(
                this.http.get<{ invites?: any[] }>(`${environment.API}miap/invites/pending`, getHttpOptions())
            );
            const list = Array.isArray(resp?.invites) ? resp.invites : [];
            return list
                .map((raw) => ({
                    type: 'miap_invite' as const,
                    session_id: String(raw?.meta?.session_id || raw?.session_id || ''),
                    from_login: String(raw?.meta?.from_login || raw?.from || ''),
                    from_name: String(raw?.meta?.from_name || raw?.from || ''),
                    from_role: String(raw?.meta?.from_role || 'Operador'),
                    from_domain: String(raw?.meta?.from_domain || 'sandra.core'),
                    from_transport: String(raw?.meta?.from_transport || ''),
                    issued_at: raw?.time ? new Date(raw.time).getTime() : Date.now()
                }))
                .filter((i) => i.session_id && i.from_login);
        } catch {
            return [];
        }
    }

    async sendEncryptedText(text: string, senderName: string): Promise<void> {
        const snap = this.currentSnapshot;
        if (snap.state !== 'active_e2ee') {
            throw new Error('El canal privado aún está esperando el emparejamiento criptográfico del par.');
        }
        const payload: MiapPayloadV1 = {
            v: 1,
            kind: 'text',
            body: text,
            sent_at: Date.now()
        };
        const sentMeta = await this.transmitTypedPayload(payload, MIAP_FLAG_TEXT);
        this.appendPrivateMessage(snap.peerLogin, {
            id: sentMeta.msgIdHex || `m_${Date.now()}`,
            msgIdHex: sentMeta.msgIdHex,
            sender: senderName,
            text,
            displayedText: text,
            timestamp: new Date(),
            type: 'sent',
            status: `MIAP e${sentMeta.epoch}`,
            isAccepted: false,
            isPrivateMiap: true,
            epoch: sentMeta.epoch
        });
    }

    async sendEncryptedSecret(
        input: {
            label: string;
            secretKind: 'key' | 'password' | 'token' | 'seed';
            value: string;
            ttlRevealSec: number;
            autoClearClipboardSec: number;
        },
        senderName: string
    ): Promise<void> {
        const snap = this.currentSnapshot;
        if (snap.state !== 'active_e2ee') {
            throw new Error('El canal privado MIAP no está activo.');
        }
        const payload: MiapSecretPayload = {
            v: 1,
            kind: 'secret',
            label: input.label.trim() || 'Secreto protegido',
            secret_kind: input.secretKind,
            value: input.value,
            ttl_reveal_sec: input.ttlRevealSec,
            auto_clear_clipboard_sec: input.autoClearClipboardSec,
            sent_at: Date.now()
        };
        const secretBox = this.createVolatileSecretBox(payload);
        const sentMeta = await this.transmitTypedPayload(payload, MIAP_FLAG_SECRET);
        // Borrar referencia inmediata del objeto temporal
        (payload as any).value = '';

        this.appendPrivateMessage(snap.peerLogin, {
            id: sentMeta.msgIdHex || `sec_${Date.now()}`,
            msgIdHex: sentMeta.msgIdHex,
            sender: senderName,
            text: '',
            timestamp: new Date(),
            type: 'sent',
            status: `Secreto MIAP e${sentMeta.epoch}`,
            isAccepted: false,
            isPrivateMiap: true,
            epoch: sentMeta.epoch,
            secretBox
        });
    }

    async sendEncryptedFile(
        file: File,
        senderName: string,
        onProgress?: (pct: number) => void
    ): Promise<void> {
        const snap = this.currentSnapshot;
        if (snap.state !== 'active_e2ee') {
            throw new Error('El canal privado MIAP debe estar emparejado antes de transferir archivos cifrados.');
        }
        const uploaded = await this.fileBucketService.encryptAndUploadMiapAttachment(
            file,
            snap.sessionId,
            onProgress
        );
        if (!uploaded.miapRef) {
            throw new Error('No se generó referencia criptográfica FileBucket.');
        }
        const sentMeta = await this.transmitTypedPayload(uploaded.miapRef, MIAP_FLAG_FILE_REF);
        this.appendPrivateMessage(snap.peerLogin, {
            id: sentMeta.msgIdHex || `f_${Date.now()}`,
            msgIdHex: sentMeta.msgIdHex,
            sender: senderName,
            text: '',
            timestamp: new Date(),
            type: 'sent',
            status: `FileBucket E2EE e${sentMeta.epoch}`,
            isAccepted: false,
            isPrivateMiap: true,
            epoch: sentMeta.epoch,
            attachment: uploaded.attachment
        });
    }

    createVolatileSecretBox(payload: MiapSecretPayload): VolatileSecretBox {
        const rawBytes = new TextEncoder().encode(payload.value);
        const maskKey = new Uint8Array(rawBytes.length);
        crypto.getRandomValues(maskKey);
        const maskedBytes = new Uint8Array(rawBytes.length);
        for (let i = 0; i < rawBytes.length; i++) {
            maskedBytes[i] = rawBytes[i] ^ maskKey[i];
        }
        rawBytes.fill(0);
        return {
            label: payload.label,
            secretKind: payload.secret_kind,
            maskKey,
            maskedBytes,
            ttlRevealSec: Math.max(3, Math.min(60, Number(payload.ttl_reveal_sec) || 10)),
            autoClearClipboardSec: Math.max(0, Math.min(120, Number(payload.auto_clear_clipboard_sec) ?? 15))
        };
    }

    unmaskSecretString(box: VolatileSecretBox): string {
        const temp = new Uint8Array(box.maskedBytes.length);
        for (let i = 0; i < temp.length; i++) {
            temp[i] = box.maskedBytes[i] ^ box.maskKey[i];
        }
        const decoded = new TextDecoder().decode(temp);
        temp.fill(0);
        return decoded;
    }

    async copySecretSecurely(box: VolatileSecretBox): Promise<void> {
        const plain = this.unmaskSecretString(box);
        const ttl = box.autoClearClipboardSec;
        const useSdc = await this.sdcBridge.ensureConnected();
        if (useSdc) {
            await this.sdcBridge.invoke('MIAP_SECURE_COPY', { secret: plain, ttlSecs: ttl });
            return;
        }
        await navigator.clipboard.writeText(plain);
        if (ttl > 0) {
            setTimeout(() => {
                navigator.clipboard.writeText('').catch(() => {});
            }, ttl * 1000);
        }
    }

    async destroyActiveSession(sendBye = true): Promise<void> {
        this.stopKeepalivePing();
        const snap = this.currentSnapshot;

        if (snap.engine === 'rust-sdc' && this.sdcBridge.isAvailable && snap.sessionId) {
            await this.sdcBridge.invoke('MIAP_DISCONNECT_SESSION', { sessionId: snap.sessionId }).catch(() => {});
        }
        if (this.ssePeerToken && sendBye) {
            await this.sendSseControlLine('MIAP/1.0 BYE').catch(() => {});
        }
        if (this.sseAbort) {
            this.sseAbort.abort();
            this.sseAbort = null;
        }
        this.ssePeerToken = '';
        this.zeroizeWebCryptoState();
        this.fileBucketService.revokeAllEphemeralUrls();

        if (snap.peerLogin) {
            this.zeroizePeerHistory(snap.peerLogin);
        }
        this.updateSnapshot(this.emptySnapshot());
    }

    purgeAllVolatileData(): void {
        for (const [peerKey] of this.privateHistories) {
            this.zeroizePeerHistory(peerKey);
        }
        this.privateHistories.clear();
        this.fileBucketService.revokeAllEphemeralUrls();
    }

    // =========================================================================
    // Eventos desde Contenedor Rust SDC
    // =========================================================================
    private handleSdcBridgeEvent(ev: any): void {
        const snap = this.currentSnapshot;
        if (!ev || snap.state === 'idle') return;

        if (ev.kind === 'control') {
            if (ev.verb === 'PING' && this.lastPingSentAt > 0) {
                this.updateSnapshot({ ...snap, rttMs: Math.max(1, Math.round(performance.now() - this.lastPingSentAt)) });
                this.lastPingSentAt = 0;
            } else if (ev.verb === 'BYE') {
                this.updateSnapshot({
                    ...snap,
                    state: 'suspended',
                    errorMessage: 'El par remoto cerró el canal privado MIAP (BYE).'
                });
            } else if (ev.verb === 'ERR') {
                this.updateSnapshot({
                    ...snap,
                    state: 'error',
                    errorMessage: `Relay MIAP reportó error: ${(ev.args || []).join(' ')}`
                });
            }
            return;
        }

        if (ev.kind === 'paired' && ev.status) {
            this.updateSnapshot({
                ...snap,
                state: 'active_e2ee',
                fingerprintSas: ev.status.fingerprint_sas || '',
                role: ev.status.role || '',
                epoch: ev.status.epoch || 1,
                txCount: ev.status.send_counter || 0,
                rxCount: ev.status.recv_counter || 0,
                errorMessage: undefined
            });
            return;
        }

        if ((ev.kind === 'rotated' || ev.kind === 'rekeyed') && ev.status) {
            this.updateSnapshot({
                ...snap,
                state: 'active_e2ee',
                epoch: ev.status.epoch,
                fingerprintSas: ev.status.fingerprint_sas || snap.fingerprintSas
            });
            return;
        }

        if (ev.kind === 'integrity_error') {
            this.recordIntegrityFailure(ev.message || 'Fallo de integridad AEAD en trama recibida.');
            return;
        }

        if (ev.kind === 'incoming_payload') {
            if (ev.status) {
                this.updateSnapshot({
                    ...snap,
                    epoch: ev.status.epoch,
                    txCount: ev.status.send_counter,
                    rxCount: ev.status.recv_counter
                });
            }
            this.processOpenedPayload(ev.payload, ev.msgIdHex || `rx_${Date.now()}`, ev.epoch || snap.epoch);
            return;
        }

        if (ev.kind === 'closed') {
            this.updateSnapshot({
                ...snap,
                state: 'suspended',
                errorMessage: `Canal MIAP desconectado (${ev.reason || 'cerrado'}).`
            });
        }
    }

    // =========================================================================
    // Modo WebCrypto RAM + MIAP-SSE (Navegador sin SDC)
    // =========================================================================
    private async connectViaWebCryptoSse(sessionIdHex: string): Promise<void> {
        this.zeroizeWebCryptoState();
        this.webSessionIdBytes = this.hexToBytes(sessionIdHex);

        const kp = (await crypto.subtle.generateKey({ name: 'X25519' } as any, false, ['deriveBits'])) as CryptoKeyPair;
        this.webLocalPrivateKey = kp.privateKey;
        const pubRaw = await crypto.subtle.exportKey('raw', kp.publicKey);
        this.webLocalPublicBytes = new Uint8Array(pubRaw);
        const localPubB64 = this.bytesToBase64(this.webLocalPublicBytes);

        // 1. Solicitar ticket efímero de un solo uso
        const ticketResp = await firstValueFrom(
            this.http.post<{ ticket: string; expires_in: number }>(
                `${environment.API}miap/ticket`,
                {},
                getHttpOptions()
            )
        );
        if (!ticketResp?.ticket) {
            throw new Error('El servidor no emitió ticket MIAP.');
        }

        // 2. Abrir downlink SSE MIAP autenticado con cabecera X-MIAP-Ticket (sin exponer ticket en URL)
        this.sseAbort = new AbortController();
        const jwt = this.readVolatileJwt();
        const integrityHeaders = await this.apiService.getIntegrityHeaders('');
        const resp = await fetch(`${environment.API}miap/stream`, {
            method: 'GET',
            headers: {
                Accept: 'text/event-stream',
                Authorization: `Bearer ${jwt}`,
                'X-MIAP-Ticket': ticketResp.ticket,
                ...integrityHeaders
            },
            signal: this.sseAbort.signal
        });

        if (!resp.ok || !resp.body) {
            const errBody = await resp.text().catch(() => '');
            const err: any = new Error(errBody || `HTTP ${resp.status} abriendo stream MIAP`);
            err.status = resp.status;
            throw err;
        }

        const reader = resp.body.getReader();
        const readyPromise = this.pumpMiapSseReader(reader);
        await readyPromise;

        // 3. Anunciar HELLO sobre el uplink MIAP
        await this.sendSseControlLine(`MIAP/1.0 HELLO ${sessionIdHex} ${localPubB64} sig-web kid-web`);
    }

    private pumpMiapSseReader(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<void> {
        return new Promise<void>((resolveReady, rejectReady) => {
            let readyResolved = false;
            const decoder = new TextDecoder('utf-8');
            let buffer = '';

            const loop = async () => {
                try {
                    while (true) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        buffer += decoder.decode(value, { stream: true });
                        const chunks = buffer.split('\n\n');
                        buffer = chunks.pop() || '';

                        for (const chunk of chunks) {
                            let eventName = 'control';
                            const dataLines: string[] = [];
                            for (const l of chunk.split('\n')) {
                                if (!l || l.startsWith(':')) continue;
                                if (l.startsWith('event:')) eventName = l.slice(6).trim();
                                else if (l.startsWith('data:')) dataLines.push(l.slice(5).trim());
                            }
                            const payloadStr = dataLines.join('');
                            if (!payloadStr) continue;

                            if (eventName === 'ready') {
                                const parsed = JSON.parse(payloadStr);
                                this.ssePeerToken = String(parsed.peer_token || '');
                                if (!readyResolved) {
                                    readyResolved = true;
                                    resolveReady();
                                }
                            } else if (eventName === 'control') {
                                this.zone.run(() => {
                                    void this.handleWebCryptoControl(payloadStr);
                                });
                            } else if (eventName === 'envelope') {
                                this.zone.run(() => {
                                    void this.handleWebCryptoEnvelope(payloadStr);
                                });
                            }
                        }
                    }
                } catch (e: any) {
                    if (!readyResolved) {
                        readyResolved = true;
                        rejectReady(e);
                    }
                } finally {
                    this.ssePeerToken = '';
                    this.stopKeepalivePing();
                    if (!readyResolved) {
                        readyResolved = true;
                        rejectReady(new Error('Stream MIAP cerrado prematuramente'));
                    } else if (this.currentSnapshot.state !== 'idle') {
                        this.zone.run(() => {
                            this.updateSnapshot({
                                ...this.currentSnapshot,
                                state: 'suspended',
                                errorMessage: 'Conexión SSE MIAP finalizada.'
                            });
                        });
                    }
                }
            };
            void loop();
        });
    }

    private async handleWebCryptoControl(rawLine: string): Promise<void> {
        const parts = rawLine.trim().split(/\s+/);
        if (parts.length < 2 || parts[0] !== 'MIAP/1.0') return;
        const verb = parts[1].toUpperCase();
        const args = parts.slice(2);
        const snap = this.currentSnapshot;

        if (verb === 'PING' && this.lastPingSentAt > 0) {
            this.updateSnapshot({ ...snap, rttMs: Math.max(1, Math.round(performance.now() - this.lastPingSentAt)) });
            this.lastPingSentAt = 0;
            return;
        }

        if (verb === 'OK' && args.length >= 2) {
            await this.deriveWebCryptoSession(args[1]);
            return;
        }

        if (verb === 'ROTATE' && args.length >= 2) {
            const nextEpoch = Number(args[1]);
            if (nextEpoch > (this.webCurrentEpoch?.epoch || 0) && this.webRootKey) {
                this.webPrevEpoch = this.webCurrentEpoch;
                this.webCurrentEpoch = await this.deriveWebDirectionalEpoch(this.webRootKey, nextEpoch, this.webIsInitiator);
                this.webSendSeq = 0;
                this.webRecvSeq = 0;
                this.updateSnapshot({ ...snap, epoch: nextEpoch });
            }
            return;
        }

        if (verb === 'BYE') {
            this.updateSnapshot({
                ...snap,
                state: 'suspended',
                errorMessage: 'El par remoto finalizó el canal privado (BYE).'
            });
            return;
        }

        if (verb === 'ERR') {
            this.updateSnapshot({
                ...snap,
                state: 'error',
                errorMessage: `Error del protocolo MIAP: ${args.join(' ')}`
            });
        }
    }

    private async deriveWebCryptoSession(peerPubB64: string): Promise<void> {
        if (!this.webLocalPrivateKey || !this.webLocalPublicBytes || !this.webSessionIdBytes) return;
        const peerPubBytes = this.base64ToBytes(peerPubB64);
        if (peerPubBytes.length !== 32) {
            throw new Error('Clave pública efímera del par inválida.');
        }

        const cmp = this.compareBytes(this.webLocalPublicBytes, peerPubBytes);
        if (cmp === 0) {
            throw new Error('Colisión de claves efímeras detectada.');
        }
        this.webIsInitiator = cmp < 0;

        const peerKey = await crypto.subtle.importKey('raw', this.asArrayBuffer(peerPubBytes), { name: 'X25519' } as any, false, []);
        const dhBits = await crypto.subtle.deriveBits(
            { name: 'X25519', public: peerKey } as any,
            this.webLocalPrivateKey,
            256
        );
        const dhBytes = new Uint8Array(dhBits);
        this.webRootKey = await this.hkdfDerive(
            dhBytes,
            new TextEncoder().encode('MIAP/1.0'),
            new TextEncoder().encode('root'),
            32
        );
        dhBytes.fill(0);

        this.webCurrentEpoch = await this.deriveWebDirectionalEpoch(this.webRootKey, 1, this.webIsInitiator);
        this.webSendSeq = 0;
        this.webRecvSeq = 0;
        this.webSeen.clear();

        const sas = await this.computeSasFingerprint(this.webSessionIdBytes, this.webLocalPublicBytes, peerPubBytes);
        this.updateSnapshot({
            ...this.currentSnapshot,
            state: 'active_e2ee',
            fingerprintSas: sas,
            role: this.webIsInitiator ? 'initiator' : 'responder',
            epoch: 1,
            txCount: 0,
            rxCount: 0,
            errorMessage: undefined
        });
    }

    private async deriveWebDirectionalEpoch(rootKey: Uint8Array, epoch: number, isInitiator: boolean): Promise<WebCryptoEpochState> {
        const salt = new Uint8Array(4);
        new DataView(salt.buffer).setUint32(0, epoch, false);
        const material = await this.hkdfDerive(rootKey, salt, new TextEncoder().encode('epoch'), 96);
        const headerKey = material.slice(0, 32);
        const ckA = material.slice(32, 64);
        const ckB = material.slice(64, 96);
        material.fill(0);
        return {
            epoch,
            headerKey,
            txCk: isInitiator ? ckA : ckB,
            rxCk: isInitiator ? ckB : ckA
        };
    }

    private async sealWebCryptoEnvelope(payloadBytes: Uint8Array, flags: number): Promise<{ envelope: Uint8Array; epoch: number; msgIdHex: string }> {
        if (!this.webCurrentEpoch || !this.webSessionIdBytes) {
            throw new Error('Sesión criptográfica MIAP no inicializada.');
        }
        const ep = this.webCurrentEpoch;
        const seq = this.webSendSeq & COUNTER_SEQ_MASK;
        const wireCounter = ((this.webIsInitiator ? 0 : COUNTER_DIR_BIT) | seq) >>> 0;
        const padLen = (256 - (payloadBytes.length % 256)) % 256;
        const msgId = new Uint8Array(16);
        crypto.getRandomValues(msgId);

        const inner = new Uint8Array(31);
        const dv = new DataView(inner.buffer);
        dv.setUint32(0, ep.epoch, false);
        dv.setUint32(4, wireCounter, false);
        dv.setUint16(8, 0, false);
        dv.setUint16(10, 1, false);
        inner.set(msgId, 12);
        inner[28] = flags & 0xff;
        dv.setUint16(29, padLen, false);

        const nonceInfo = this.buildNonceInfo(ep.epoch, wireCounter, 0);
        const nonceH = await this.hkdfDerive(ep.headerKey, new TextEncoder().encode('MIAP-nonce-h'), nonceInfo, 12);
        const hKey = await crypto.subtle.importKey('raw', this.asArrayBuffer(ep.headerKey), { name: 'AES-GCM' }, false, ['encrypt']);
        const sealedHeader = new Uint8Array(
            await crypto.subtle.encrypt(
                { name: 'AES-GCM', iv: this.asArrayBuffer(nonceH), additionalData: this.asArrayBuffer(this.webSessionIdBytes as Uint8Array), tagLength: 128 },
                hKey,
                this.asArrayBuffer(inner)
            )
        );
        inner.fill(0);

        const blob1 = new Uint8Array(59);
        blob1.set(nonceH, 0);
        blob1.set(sealedHeader, 12);

        const counterSalt = new Uint8Array(4);
        new DataView(counterSalt.buffer).setUint32(0, wireCounter, false);
        const msgMaterial = await this.hkdfDerive(ep.txCk, counterSalt, new TextEncoder().encode('msg'), 64);
        const msgKeyBytes = msgMaterial.slice(0, 32);
        msgMaterial.fill(0);

        const nonceM = await this.hkdfDerive(msgKeyBytes, new TextEncoder().encode('MIAP-nonce-m'), nonceInfo, 12);
        const mKey = await crypto.subtle.importKey('raw', this.asArrayBuffer(msgKeyBytes), { name: 'AES-GCM' }, false, ['encrypt']);
        msgKeyBytes.fill(0);

        const plainPadded = new Uint8Array(padLen + payloadBytes.length);
        if (padLen > 0) {
            crypto.getRandomValues(plainPadded.subarray(0, padLen));
        }
        plainPadded.set(payloadBytes, padLen);

        const blob2Body = new Uint8Array(
            await crypto.subtle.encrypt({ name: 'AES-GCM', iv: this.asArrayBuffer(nonceM), additionalData: this.asArrayBuffer(blob1), tagLength: 128 }, mKey, this.asArrayBuffer(plainPadded))
        );
        plainPadded.fill(0);

        const blobLen = 59 + 12 + blob2Body.length;
        const envelope = new Uint8Array(23 + blobLen);
        envelope.set([0x4d, 0x49, 0x41, 0x50, 0x01], 0);
        envelope.set(this.webSessionIdBytes, 5);
        new DataView(envelope.buffer).setUint16(21, blobLen, false);
        envelope.set(blob1, 23);
        envelope.set(nonceM, 23 + 59);
        envelope.set(blob2Body, 23 + 59 + 12);

        this.webSendSeq = seq + 1;
        return {
            envelope,
            epoch: ep.epoch,
            msgIdHex: this.bytesToHex(msgId)
        };
    }

    private async handleWebCryptoEnvelope(envelopeB64: string): Promise<void> {
        try {
            if (!this.webCurrentEpoch || !this.webSessionIdBytes) return;
            const envelope = this.base64ToBytes(envelopeB64);
            if (envelope.length < 110) throw new Error('Longitud de sobre MIAP inválida');

            const blob1 = envelope.subarray(23, 23 + 59);
            const blob2 = envelope.subarray(23 + 59);

            let activeEp = this.webCurrentEpoch;
            let innerBytes: Uint8Array;
            try {
                const hKey = await crypto.subtle.importKey('raw', this.asArrayBuffer(activeEp.headerKey), { name: 'AES-GCM' }, false, ['decrypt']);
                innerBytes = new Uint8Array(
                    await crypto.subtle.decrypt(
                        { name: 'AES-GCM', iv: this.asArrayBuffer(blob1.subarray(0, 12)), additionalData: this.asArrayBuffer(this.webSessionIdBytes as Uint8Array), tagLength: 128 },
                        hKey,
                        this.asArrayBuffer(blob1.subarray(12))
                    )
                );
            } catch (err) {
                if (!this.webPrevEpoch) throw err;
                activeEp = this.webPrevEpoch;
                const hKeyPrev = await crypto.subtle.importKey('raw', this.asArrayBuffer(activeEp.headerKey), { name: 'AES-GCM' }, false, ['decrypt']);
                innerBytes = new Uint8Array(
                    await crypto.subtle.decrypt(
                        { name: 'AES-GCM', iv: this.asArrayBuffer(blob1.subarray(0, 12)), additionalData: this.asArrayBuffer(this.webSessionIdBytes as Uint8Array), tagLength: 128 },
                        hKeyPrev,
                        this.asArrayBuffer(blob1.subarray(12))
                    )
                );
            }

            const dv = new DataView(innerBytes.buffer, innerBytes.byteOffset, innerBytes.byteLength);
            const epoch = dv.getUint32(0, false);
            const wireCounter = dv.getUint32(4, false);
            const fragIdx = dv.getUint16(8, false);
            const msgIdHex = this.bytesToHex(innerBytes.subarray(12, 28));
            const padLen = dv.getUint16(29, false);
            innerBytes.fill(0);

            const expectedPeerDir = this.webIsInitiator ? COUNTER_DIR_BIT : 0;
            if (((wireCounter & COUNTER_DIR_BIT) >>> 0) !== (expectedPeerDir >>> 0)) {
                throw new Error('Intento de reflexión criptográfica rechazado');
            }
            const seq = wireCounter & COUNTER_SEQ_MASK;
            const replayKey = `${epoch}:${seq}`;
            if (this.webSeen.has(replayKey)) {
                throw new Error('Sobre MIAP duplicado rechazado');
            }

            const counterSalt = new Uint8Array(4);
            new DataView(counterSalt.buffer).setUint32(0, wireCounter, false);
            const msgMaterial = await this.hkdfDerive(activeEp.rxCk, counterSalt, new TextEncoder().encode('msg'), 64);
            const msgKeyBytes = msgMaterial.slice(0, 32);
            msgMaterial.fill(0);

            const nonceInfo = this.buildNonceInfo(epoch, wireCounter, fragIdx);
            const expectedNonceM = await this.hkdfDerive(msgKeyBytes, new TextEncoder().encode('MIAP-nonce-m'), nonceInfo, 12);
            if (this.compareBytes(blob2.subarray(0, 12), expectedNonceM) !== 0) {
                msgKeyBytes.fill(0);
                throw new Error('Nonce de mensaje divergente');
            }

            const mKey = await crypto.subtle.importKey('raw', this.asArrayBuffer(msgKeyBytes), { name: 'AES-GCM' }, false, ['decrypt']);
            msgKeyBytes.fill(0);

            const plainPadded = new Uint8Array(
                await crypto.subtle.decrypt(
                    { name: 'AES-GCM', iv: this.asArrayBuffer(blob2.subarray(0, 12)), additionalData: this.asArrayBuffer(blob1), tagLength: 128 },
                    mKey,
                    this.asArrayBuffer(blob2.subarray(12))
                )
            );
            if (plainPadded.length < padLen) {
                plainPadded.fill(0);
                throw new Error('Padding MIAP inválido');
            }

            this.webSeen.add(replayKey);
            this.webRecvSeq = Math.max(this.webRecvSeq, seq + 1);
            const payloadSlice = plainPadded.subarray(padLen);
            const textJson = new TextDecoder().decode(payloadSlice);
            plainPadded.fill(0);

            let parsed: any;
            try {
                parsed = JSON.parse(textJson);
            } catch {
                parsed = { v: 1, kind: 'text', body: textJson, sent_at: Date.now() };
            }

            this.updateSnapshot({
                ...this.currentSnapshot,
                rxCount: this.webRecvSeq
            });
            this.processOpenedPayload(parsed, msgIdHex, epoch);
        } catch (e: any) {
            this.recordIntegrityFailure(String(e?.message || 'Fallo de autenticidad AEAD en sobre MIAP'));
        }
    }

    private processOpenedPayload(payload: any, msgIdHex: string, epoch: number): void {
        const snap = this.currentSnapshot;
        if (!payload || !snap.peerLogin) return;

        if (payload.kind === 'ack' && payload.ack_msg_id) {
            const list = this.privateHistories.get(snap.peerLogin.toLowerCase()) || [];
            const target = list.find((m) => m.msgIdHex === payload.ack_msg_id);
            if (target) {
                target.isAccepted = true;
                target.status = `Verificado e${epoch}`;
                this.messagesChangedSubject.next(snap.peerLogin);
            }
            return;
        }

        if (payload.kind === 'typing') {
            return;
        }

        // Enviar ACK autenticado de vuelta
        if (msgIdHex) {
            void this.transmitTypedPayload(
                { v: 1, kind: 'ack', ack_msg_id: msgIdHex, sent_at: Date.now() },
                MIAP_FLAG_ACK
            ).catch(() => {});
        }

        if (payload.kind === 'secret') {
            const box = this.createVolatileSecretBox(payload as MiapSecretPayload);
            (payload as any).value = '';
            this.appendPrivateMessage(snap.peerLogin, {
                id: msgIdHex,
                msgIdHex,
                sender: snap.peerName || snap.peerLogin,
                text: '',
                timestamp: new Date(payload.sent_at || Date.now()),
                type: 'received',
                status: `Secreto MIAP e${epoch}`,
                isPrivateMiap: true,
                epoch,
                secretBox: box
            });
            return;
        }

        if (payload.kind === 'file_ref') {
            const ref = payload as MiapFileRefPayload;
            const ext = (ref.orig_name.split('.').pop() || 'ENC').toUpperCase();
            this.appendPrivateMessage(snap.peerLogin, {
                id: msgIdHex,
                msgIdHex,
                sender: snap.peerName || snap.peerLogin,
                text: '',
                timestamp: new Date(ref.sent_at || Date.now()),
                type: 'received',
                status: `FileBucket E2EE e${epoch}`,
                isPrivateMiap: true,
                epoch,
                attachment: {
                    bucketId: ref.bucket_id,
                    objectName: ref.object_name,
                    origName: ref.orig_name,
                    origMime: ref.orig_mime,
                    sizeBytes: ref.size_plain,
                    sizeLabel: this.fileBucketService.formatBytes(ref.size_plain),
                    extension: ext,
                    icon: this.fileBucketService.resolveIcon(ext),
                    isEncryptedMiap: true,
                    miapRef: ref
                }
            });
            return;
        }

        const bodyText = String(payload.body ?? '');
        this.appendPrivateMessage(snap.peerLogin, {
            id: msgIdHex,
            msgIdHex,
            sender: snap.peerName || snap.peerLogin,
            text: bodyText,
            displayedText: bodyText,
            timestamp: new Date(payload.sent_at || Date.now()),
            type: 'received',
            status: `MIAP e${epoch}`,
            isPrivateMiap: true,
            epoch
        });
    }

    private async transmitTypedPayload(
        body: MiapPayloadV1,
        flags: number
    ): Promise<{ epoch: number; msgIdHex: string }> {
        const snap = this.currentSnapshot;
        if (snap.engine === 'rust-sdc') {
            const res = await this.sdcBridge.invoke('MIAP_SEND_TYPED_PAYLOAD', {
                sessionId: snap.sessionId,
                flags,
                body
            });
            if (res?.status) {
                this.updateSnapshot({
                    ...snap,
                    epoch: res.status.epoch,
                    txCount: res.status.send_counter,
                    rxCount: res.status.recv_counter
                });
            }
            return {
                epoch: res?.sealed?.epoch || snap.epoch,
                msgIdHex: res?.sealed?.msgIdHex || this.generateRandomHex(16)
            };
        }

        const jsonBytes = new TextEncoder().encode(JSON.stringify(body));
        const sealed = await this.sealWebCryptoEnvelope(jsonBytes, flags);
        jsonBytes.fill(0);

        try {
            await firstValueFrom(
                this.http.post(
                    `${environment.API}miap/send`,
                    {
                        peer_token: this.ssePeerToken,
                        envelope_b64: this.bytesToBase64Url(sealed.envelope)
                    },
                    getHttpOptions()
                )
            );
        } catch (err: any) {
            if (err?.status === 401 || err?.status === 403) {
                this.invalidateDeadSseChannel();
            }
            throw err;
        }
        this.updateSnapshot({
            ...snap,
            txCount: this.webSendSeq
        });
        return { epoch: sealed.epoch, msgIdHex: sealed.msgIdHex };
    }

    private async sendSseControlLine(line: string): Promise<any> {
        if (!this.ssePeerToken) {
            return null;
        }
        try {
            return await firstValueFrom(
                this.http.post(
                    `${environment.API}miap/send`,
                    { peer_token: this.ssePeerToken, control: line },
                    getHttpOptions()
                )
            );
        } catch (err: any) {
            if (err?.status === 401 || err?.status === 403) {
                this.invalidateDeadSseChannel();
                return null;
            }
            throw err;
        }
    }

    private invalidateDeadSseChannel(): void {
        this.ssePeerToken = '';
        this.stopKeepalivePing();
        if (this.sseAbort) {
            this.sseAbort.abort();
            this.sseAbort = null;
        }
        const snap = this.currentSnapshot;
        if (snap.state !== 'idle') {
            this.updateSnapshot({
                ...snap,
                state: 'suspended',
                errorMessage: 'Canal SSE MIAP expirado o cerrado.'
            });
        }
    }

    private startKeepalivePing(): void {
        this.stopKeepalivePing();
        this.pingInterval = setInterval(() => {
            const snap = this.currentSnapshot;
            if (snap.state !== 'awaiting_peer' && snap.state !== 'active_e2ee') return;
            this.lastPingSentAt = performance.now();
            if (snap.engine === 'rust-sdc') {
                void this.sdcBridge.invoke('MIAP_PING').catch(() => {});
            } else if (this.ssePeerToken) {
                void this.sendSseControlLine('MIAP/1.0 PING').catch(() => {});
            }
        }, 25000);
    }

    private stopKeepalivePing(): void {
        if (this.pingInterval) {
            clearInterval(this.pingInterval);
            this.pingInterval = null;
        }
        this.lastPingSentAt = 0;
    }

    private recordIntegrityFailure(reason: string): void {
        const snap = this.currentSnapshot;
        const nextAlerts = snap.integrityAlerts + 1;
        this.updateSnapshot({
            ...snap,
            integrityAlerts: nextAlerts,
            errorMessage: `Alerta de integridad (#${nextAlerts}): ${reason}`
        });
        if (snap.peerLogin) {
            this.appendPrivateMessage(snap.peerLogin, {
                id: `int_${Date.now()}`,
                sender: 'SEGURIDAD MIAP',
                text: `Trama descartada por fallo de autenticidad criptográfica (${reason}).`,
                displayedText: `Trama descartada por fallo de autenticidad criptográfica (${reason}).`,
                timestamp: new Date(),
                type: 'system',
                isPrivateMiap: true,
                integrityFailed: true
            });
        }
    }

    private handleAuthorizationOrTransportError(err: any): void {
        const status = Number(err?.status || 0);
        const msg = String(err?.error?.error || err?.message || err || 'Error desconocido en canal MIAP');
        if (status === 403 || msg.includes('403') || msg.includes('MIAP disabled')) {
            this.updateSnapshot({
                ...this.currentSnapshot,
                state: 'unauthorized',
                errorCode: 403,
                errorMessage: msg.includes('MIAP disabled')
                    ? 'El relay MIAP 1.0 está deshabilitado en Sandra Server ([miap] enabled = true en sandra.ini).'
                    : 'Acceso no autorizado (403) para abrir el canal privado MIAP 1.0.'
            });
            return;
        }
        if (status === 401 || msg.includes('401')) {
            this.updateSnapshot({
                ...this.currentSnapshot,
                state: 'unauthorized',
                errorCode: 401,
                errorMessage: 'Sesión JWT expirada o ticket inválido (401). Reautentica tu sesión.'
            });
            return;
        }
        this.updateSnapshot({
            ...this.currentSnapshot,
            state: 'error',
            errorMessage: msg
        });
    }

    private appendPrivateMessage(peerLogin: string, msg: ChatroomRichMessage): void {
        const key = peerLogin.toLowerCase();
        const existing = this.privateHistories.get(key) || [];
        const updated = [...existing.slice(-199), msg];
        this.privateHistories.set(key, updated);
        this.messagesChangedSubject.next(peerLogin);
    }

    private zeroizePeerHistory(peerLogin: string): void {
        const key = peerLogin.toLowerCase();
        const list = this.privateHistories.get(key) || [];
        for (const item of list) {
            if (item.secretBox) {
                item.secretBox.maskKey.fill(0);
                item.secretBox.maskedBytes.fill(0);
            }
            if (item.attachment?.miapRef) {
                item.attachment.miapRef.dek_b64 = '';
                item.attachment.miapRef.nonce_b64 = '';
            }
            item.text = '';
            item.displayedText = '';
        }
        this.privateHistories.delete(key);
        this.messagesChangedSubject.next(peerLogin);
    }

    private zeroizeWebCryptoState(): void {
        this.webLocalPrivateKey = null;
        if (this.webLocalPublicBytes) this.webLocalPublicBytes.fill(0);
        if (this.webRootKey) this.webRootKey.fill(0);
        if (this.webSessionIdBytes) this.webSessionIdBytes.fill(0);
        if (this.webCurrentEpoch) {
            this.webCurrentEpoch.headerKey.fill(0);
            this.webCurrentEpoch.txCk.fill(0);
            this.webCurrentEpoch.rxCk.fill(0);
        }
        if (this.webPrevEpoch) {
            this.webPrevEpoch.headerKey.fill(0);
            this.webPrevEpoch.txCk.fill(0);
            this.webPrevEpoch.rxCk.fill(0);
        }
        this.webLocalPublicBytes = null;
        this.webRootKey = null;
        this.webSessionIdBytes = null;
        this.webCurrentEpoch = null;
        this.webPrevEpoch = null;
        this.webSeen.clear();
        this.webSendSeq = 0;
        this.webRecvSeq = 0;
    }

    private asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    }

    private async hkdfDerive(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, lengthBytes: number): Promise<Uint8Array> {
        const baseKey = await crypto.subtle.importKey('raw', this.asArrayBuffer(ikm), 'HKDF', false, ['deriveBits']);
        const bits = await crypto.subtle.deriveBits(
            { name: 'HKDF', hash: 'SHA-256', salt: this.asArrayBuffer(salt), info: this.asArrayBuffer(info) },
            baseKey,
            lengthBytes * 8
        );
        return new Uint8Array(bits);
    }

    private buildNonceInfo(epoch: number, counter: number, fragIdx: number): Uint8Array {
        const info = new Uint8Array(10);
        const dv = new DataView(info.buffer);
        dv.setUint32(0, epoch, false);
        dv.setUint32(4, counter >>> 0, false);
        dv.setUint16(8, fragIdx, false);
        return info;
    }

    private async computeSasFingerprint(sid: Uint8Array, pubA: Uint8Array, pubB: Uint8Array): Promise<string> {
        const [low, high] = this.compareBytes(pubA, pubB) <= 0 ? [pubA, pubB] : [pubB, pubA];
        const prefix = new TextEncoder().encode('MIAP-SAS-v1');
        const buf = new Uint8Array(prefix.length + sid.length + low.length + high.length);
        buf.set(prefix, 0);
        buf.set(sid, prefix.length);
        buf.set(low, prefix.length + sid.length);
        buf.set(high, prefix.length + sid.length + low.length);
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
        const hex16 = this.bytesToHex(digest.subarray(0, 8)).toUpperCase();
        return `${hex16.slice(0, 4)}-${hex16.slice(4, 8)}-${hex16.slice(8, 12)}-${hex16.slice(12, 16)}`;
    }

    private compareBytes(a: Uint8Array, b: Uint8Array): number {
        const len = Math.min(a.length, b.length);
        for (let i = 0; i < len; i++) {
            if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
        }
        return a.length - b.length;
    }

    private generateRandomHex(byteLen: number): string {
        const b = new Uint8Array(byteLen);
        crypto.getRandomValues(b);
        return this.bytesToHex(b);
    }

    private bytesToHex(b: Uint8Array): string {
        return Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
    }

    private hexToBytes(hex: string): Uint8Array {
        const clean = hex.trim();
        const out = new Uint8Array(clean.length / 2);
        for (let i = 0; i < out.length; i++) {
            out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
        }
        return out;
    }

    private bytesToBase64(bytes: Uint8Array): string {
        let bin = '';
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return btoa(bin);
    }

    private bytesToBase64Url(bytes: Uint8Array): string {
        return this.bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    private base64ToBytes(raw: string): Uint8Array {
        const clean = raw.trim().replace(/-/g, '+').replace(/_/g, '/');
        const pad = clean.length % 4 === 0 ? clean : clean + '='.repeat(4 - (clean.length % 4));
        const bin = atob(pad);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }

    private readVolatileJwt(): string {
        return (sessionStorage.getItem('token') || localStorage.getItem('token') || '').trim();
    }

    private updateSnapshot(next: MiapSessionSnapshot): void {
        this.snapshotSubject.next(next);
    }

    private emptySnapshot(): MiapSessionSnapshot {
        return {
            state: 'idle',
            sessionId: '',
            peerLogin: '',
            peerName: '',
            peerRole: '',
            peerDomain: '',
            engine: 'webcrypto-ram',
            transport: 'MIAP-SSE',
            fingerprintSas: '',
            role: '',
            epoch: 0,
            txCount: 0,
            rxCount: 0,
            rttMs: null,
            integrityAlerts: 0
        };
    }
}
