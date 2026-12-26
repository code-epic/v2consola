import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';
import { environment } from 'environments/environment';
import { ApiService } from '@services/apicore/api.service';
import { ConnectedPeer, MiapInviteSignal } from '../models/miap-chatroom.models';

@Injectable({ providedIn: 'root' })
export class ChatroomSseService implements OnDestroy {
    private readonly connectedSubject = new BehaviorSubject<boolean>(false);
    public readonly sseConnected$ = this.connectedSubject.asObservable();

    private readonly presenceSubject = new Subject<ConnectedPeer[]>();
    public readonly presenceSnapshot$ = this.presenceSubject.asObservable();

    private readonly naturalMessageSubject = new Subject<any>();
    public readonly naturalMessages$ = this.naturalMessageSubject.asObservable();

    private readonly miapInviteSubject = new Subject<MiapInviteSignal>();
    public readonly miapInvites$ = this.miapInviteSubject.asObservable();

    private readonly authErrorSubject = new Subject<{ status: number; message: string }>();
    public readonly authErrors$ = this.authErrorSubject.asObservable();

    private abortCtrl: AbortController | null = null;
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private reconnectAttempt = 0;
    private stopped = true;

    constructor(
        private apiService: ApiService,
        private zone: NgZone
    ) {}

    ngOnDestroy(): void {
        this.stop();
    }

    start(): void {
        if (!this.stopped && this.abortCtrl) {
            return;
        }
        this.stopped = false;
        this.reconnectAttempt = 0;
        void this.openStream();
    }

    stop(): void {
        this.stopped = true;
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
        if (this.abortCtrl) {
            this.abortCtrl.abort();
            this.abortCtrl = null;
        }
        this.connectedSubject.next(false);
    }

    private getActiveToken(): string {
        return (
            sessionStorage.getItem('token') ||
            localStorage.getItem('token') ||
            ''
        ).trim();
    }

    private async openStream(): Promise<void> {
        if (this.stopped || typeof fetch === 'undefined') {
            return;
        }
        const token = this.getActiveToken();
        if (!token) {
            return;
        }

        if (this.abortCtrl) {
            this.abortCtrl.abort();
        }
        this.abortCtrl = new AbortController();
        const url = `${environment.API}sandra_ws/stream`;

        try {
            const integrityHeaders = await this.apiService.getIntegrityHeaders('');
            const isInsideSdc = typeof window !== 'undefined' && window.parent && window.parent !== window;
            const resp = await fetch(url, {
                method: 'GET',
                headers: {
                    Accept: 'text/event-stream',
                    Authorization: `Bearer ${token}`,
                    ...(isInsideSdc ? { 'X-Client-Platform': 'SDC' } : {}),
                    ...integrityHeaders
                },
                signal: this.abortCtrl.signal
            });

            if (resp.status === 401 || resp.status === 403) {
                this.zone.run(() => {
                    this.connectedSubject.next(false);
                    this.authErrorSubject.next({
                        status: resp.status,
                        message: resp.status === 403
                            ? 'Acceso denegado (403) al stream en tiempo real.'
                            : 'Sesión expirada (401) en stream SSE.'
                    });
                });
                this.stopped = true;
                return;
            }

            if (!resp.ok || !resp.body) {
                this.scheduleReconnect();
                return;
            }

            this.reconnectAttempt = 0;
            this.zone.run(() => this.connectedSubject.next(true));

            const reader = resp.body.getReader();
            const decoder = new TextDecoder('utf-8');
            let buffer = '';

            while (!this.stopped) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const frames = buffer.split('\n\n');
                buffer = frames.pop() || '';

                for (const frame of frames) {
                    this.dispatchFrame(frame);
                }
            }
        } catch (err: any) {
            if (err?.name === 'AbortError' || this.stopped) {
                return;
            }
        } finally {
            this.zone.run(() => this.connectedSubject.next(false));
        }

        if (!this.stopped) {
            this.scheduleReconnect();
        }
    }

    private dispatchFrame(rawFrame: string): void {
        const lines = rawFrame.split('\n');
        let eventName = 'natural_message';
        const dataParts: string[] = [];

        for (const line of lines) {
            if (!line || line.startsWith(':')) continue;
            if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
                dataParts.push(line.slice(5).trim());
            }
        }

        if (dataParts.length === 0) return;
        let parsed: any;
        try {
            parsed = JSON.parse(dataParts.join(''));
        } catch {
            return;
        }

        this.zone.run(() => {
            if (eventName === 'presence_snapshot' && Array.isArray(parsed?.clients)) {
                this.presenceSubject.next(this.normalizePeers(parsed.clients));
                return;
            }
            if (eventName === 'miap_invite' || parsed?.type === 'miap_invite') {
                const meta = parsed?.meta || parsed?.message || {};
                const sid = String(meta?.session_id || parsed?.id || '').trim();
                const fromLogin = String(parsed?.from || meta?.from_login || '').trim();
                if (sid && fromLogin) {
                    this.miapInviteSubject.next({
                        session_id: sid,
                        from_login: fromLogin,
                        from_name: meta?.from_name || fromLogin,
                        from_role: meta?.from_role || '',
                        from_domain: meta?.from_domain || '',
                        from_transport: meta?.from_transport || '',
                        issued_at: Date.now()
                    });
                }
                return;
            }
            this.naturalMessageSubject.next(parsed);
        });
    }

    normalizePeers(rawList: any[]): ConnectedPeer[] {
        return (rawList || []).map((u: any) => {
            const login = String(u?.login || u?.name || u?.Name || u?.userName || 'usuario').trim();
            const displayName = String(u?.display_name || u?.nombre || u?.name || login).trim();
            const mac = String(u?.mac_address || u?.mac || 'WEB').trim();
            const transportsRaw: string[] = Array.isArray(u?.transports)
                ? u.transports
                : [mac !== 'WEB' && mac !== 'API' ? 'SDC' : 'Web'];
            const presence =
                u?.presence === 'in_private_channel' || u?.presence === 'away'
                    ? u.presence
                    : u?.status === 'busy'
                        ? 'in_private_channel'
                        : 'available';

            return {
                id: String(u?.id || u?.ID || login),
                login,
                name: login,
                displayName,
                role: String(u?.role || 'Operador'),
                domain: String(u?.domain || 'sandra.core'),
                mac_address: mac,
                remote_addr: String(u?.remote_addr || u?.ip || ''),
                status: u?.status || (presence === 'in_private_channel' ? 'busy' : 'online'),
                presence,
                transports: transportsRaw as any,
                miapCapable: Boolean(u?.miap_capable ?? true)
            };
        });
    }

    private scheduleReconnect(): void {
        if (this.stopped || this.reconnectTimer) return;
        const delayMs = Math.min(2000 * Math.pow(2, this.reconnectAttempt), 15000);
        this.reconnectAttempt++;
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            void this.openStream();
        }, delayMs);
    }
}
