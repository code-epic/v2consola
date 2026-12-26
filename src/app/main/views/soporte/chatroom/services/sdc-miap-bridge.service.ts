import { Injectable, NgZone, OnDestroy } from '@angular/core';
import { BehaviorSubject, Subject } from 'rxjs';

export interface SdcBridgeReadyInfo {
    engine: 'rust-sdc';
    localPublicB64: string;
    capabilities: string[];
}

@Injectable({ providedIn: 'root' })
export class SdcMiapBridgeService implements OnDestroy {
    private readonly readySubject = new BehaviorSubject<SdcBridgeReadyInfo | null>(null);
    public readonly bridgeReady$ = this.readySubject.asObservable();

    private readonly eventsSubject = new Subject<any>();
    public readonly events$ = this.eventsSubject.asObservable();

    private port: MessagePort | null = null;
    private pending = new Map<string, { resolve: (v: any) => void; reject: (e: Error) => void; timer: any }>();
    private seq = 0;
    private probePromise: Promise<boolean> | null = null;

    constructor(private zone: NgZone) {}

    ngOnDestroy(): void {
        this.dispose();
    }

    get isAvailable(): boolean {
        return this.port !== null && this.readySubject.value !== null;
    }

    ensureConnected(timeoutMs = 700): Promise<boolean> {
        if (this.isAvailable) {
            return Promise.resolve(true);
        }
        if (typeof window === 'undefined' || !window.parent || window.parent === window) {
            return Promise.resolve(false);
        }
        if (this.probePromise) {
            return this.probePromise;
        }

        this.probePromise = new Promise<boolean>((resolve) => {
            const channel = new MessageChannel();
            let settled = false;

            const timeout = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    this.probePromise = null;
                    try {
                        channel.port1.close();
                    } catch {}
                    resolve(false);
                }
            }, timeoutMs);

            channel.port1.onmessage = (ev: MessageEvent) => {
                const msg = ev.data || {};
                if (msg.type === 'SDC_MIAP_BRIDGE_READY') {
                    clearTimeout(timeout);
                    this.port = channel.port1;
                    this.zone.run(() => {
                        this.readySubject.next({
                            engine: 'rust-sdc',
                            localPublicB64: String(msg.localPublicB64 || ''),
                            capabilities: Array.isArray(msg.capabilities) ? msg.capabilities : []
                        });
                    });
                    if (!settled) {
                        settled = true;
                        resolve(true);
                    }
                    return;
                }

                if (msg.type === 'SDC_MIAP_BRIDGE_REPLY' && msg.reqId) {
                    const entry = this.pending.get(msg.reqId);
                    if (entry) {
                        clearTimeout(entry.timer);
                        this.pending.delete(msg.reqId);
                        if (msg.ok) {
                            entry.resolve(msg.result);
                        } else {
                            entry.reject(new Error(msg.error || 'Error en contenedor Rust SDC'));
                        }
                    }
                    return;
                }

                if (msg.type === 'SDC_MIAP_BRIDGE_EVENT' && msg.event) {
                    this.zone.run(() => this.eventsSubject.next(msg.event));
                }
            };

            channel.port1.start();
            try {
                const parentOrigin = document.referrer ? new URL(document.referrer).origin : '*';
                window.parent.postMessage(
                    { type: 'SDC_MIAP_BRIDGE_CONNECT', protocol: 'MIAP/1.0' },
                    parentOrigin,
                    [channel.port2]
                );
            } catch {
                clearTimeout(timeout);
                this.probePromise = null;
                resolve(false);
            }
        });

        return this.probePromise;
    }

    invoke<T = any>(action: string, payload: any = {}, transfer: Transferable[] = [], timeoutMs = 15000): Promise<T> {
        if (!this.port) {
            return Promise.reject(new Error('Bridge SDC no disponible'));
        }
        const reqId = `sdc_${++this.seq}_${Date.now()}`;
        return new Promise<T>((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pending.delete(reqId);
                reject(new Error(`Tiempo agotado en operación SDC (${action})`));
            }, timeoutMs);

            this.pending.set(reqId, { resolve, reject, timer });
            try {
                this.port!.postMessage({ reqId, action, payload }, transfer);
            } catch (err: any) {
                clearTimeout(timer);
                this.pending.delete(reqId);
                reject(new Error(String(err?.message || err)));
            }
        });
    }

    dispose(): void {
        for (const [, entry] of this.pending) {
            clearTimeout(entry.timer);
            entry.reject(new Error('Bridge SDC cerrado'));
        }
        this.pending.clear();
        if (this.port) {
            try {
                this.port.close();
            } catch {}
            this.port = null;
        }
        this.readySubject.next(null);
        this.probePromise = null;
    }
}
