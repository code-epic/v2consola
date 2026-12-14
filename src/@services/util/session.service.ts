import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injectable, OnDestroy } from "@angular/core";
import { Subject, Observable, timer, BehaviorSubject, Subscription } from "rxjs";
import { takeUntil } from "rxjs/operators";
import jwt_decode from "jwt-decode";
import { environment } from "environments/environment";

interface InitialClientMessage {
  ID: string;
  Message: string;
}

interface WsTicketResponse {
  ticket: string;
  expires_in: number;
  login?: string;
  nombre?: string;
}

export interface WsTicketMeta {
  expiresInSec: number;
  issuedAt: number;
  requestDurationMs: number;
}

// Estados de la conexión
export enum ConnectionStatus {
  DISCONNECTED = 0,
  CONNECTING = 1,
  CONNECTED = 2,
  RECONNECTING = 3,
  ERROR = 4, // Para errores irrecuperables después de los reintentos
  POSSIBLE_CERT_ERROR = 5, // Cierre inmediato (probablemente problema de certificado SSL)
}

@Injectable({
  providedIn: "root",
})
export class SessionService implements OnDestroy {
  private readonly ticketUrl = `${environment.API}sandra_ws/ticket`;
  private readonly sessionsUrl = `${environment.API}sandra_sessions`;
  private readonly sendMessageUrl = `${environment.API}sandra_send-message`;

  private ws!: WebSocket;
  private userId!: string; // Almacenará el ID del usuario
  private userName: string;

  private messagesSubject = new Subject<string>(); // Emite mensajes entrantes (string JSON)
  public messages$: Observable<string> = this.messagesSubject.asObservable();

  private connectionStatusSubject = new BehaviorSubject<ConnectionStatus>(
    ConnectionStatus.DISCONNECTED,
  );
  public connectionStatus$: Observable<ConnectionStatus> =
    this.connectionStatusSubject.asObservable();

  private ticketMetaSubject = new BehaviorSubject<WsTicketMeta | null>(null);
  public ticketMeta$: Observable<WsTicketMeta | null> =
    this.ticketMetaSubject.asObservable();

  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5; // Límite de intentos de reconexión
  private initialReconnectInterval = 1000; // Intervalo inicial de reconexión en ms (1 segundo)
  private maxReconnectInterval = 30000; // Intervalo máximo de reconexión (30 segundos)

  private hasConnectedOnce: boolean = false;
  private isRequestingTicket: boolean = false;
  private reconnectSub?: Subscription;
  private ticketSub?: Subscription;
  private handshakeTimerSub?: Subscription;

  private messageBuffer: string[] = []; // Buffer para mensajes que no se pudieron enviar

  private readonly destroy$ = new Subject<void>(); // Para desuscribirse al destruir el servicio

  constructor(private http: HttpClient) {
    this.destroy$.subscribe(() => {
      this.closeConnection();
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next(undefined);
    this.destroy$.complete();
  }

  /**
   * Obtiene la lista de IDs de las sesiones de clientes conectadas.
   * @returns Un Observable que emite un array de strings (los IDs de los clientes).
   */
  getConnectedSessions(): Observable<string[]> {
    return this.http.get<string[]>(this.sessionsUrl);
  }

  /**
   * Envía un mensaje a las sesiones conectadas.
   * @returns Un Observable que emite un array de strings (los IDs de los clientes).
   */
  sendConnectedSessions(data: any): Observable<string[]> {
    return this.http.post<string[]>(this.sendMessageUrl, data);
  }

  private getWsOrigin(): string {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${window.location.host}`;
  }

  private isJwtExpired(token: any): boolean {
    if (!token || typeof token.exp !== "number") {
      return false;
    }
    return Date.now() >= token.exp * 1000;
  }

  private clearPendingTimers(): void {
    this.reconnectSub?.unsubscribe();
    this.reconnectSub = undefined;
    this.handshakeTimerSub?.unsubscribe();
    this.handshakeTimerSub = undefined;
  }

  private scheduleReconnect(customMinDelayMs: number = 0): void {
    const tokenStr = sessionStorage.getItem("token");
    if (!tokenStr || tokenStr === "undefined" || tokenStr === "null") {
      this.connectionStatusSubject.next(ConnectionStatus.DISCONNECTED);
      return;
    }
    try {
      const decoded: any = jwt_decode(tokenStr);
      if (this.isJwtExpired(decoded)) {
        console.warn("WebSocketService: JWT expirado; se detiene la reconexión.");
        this.connectionStatusSubject.next(ConnectionStatus.ERROR);
        return;
      }
    } catch {
      this.connectionStatusSubject.next(ConnectionStatus.ERROR);
      return;
    }

    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error(
        "WebSocketService: Límite de intentos de reconexión alcanzado o cierre irrecuperable.",
      );
      this.connectionStatusSubject.next(ConnectionStatus.ERROR);
      return;
    }

    this.reconnectAttempts++;
    const expDelay = Math.min(
      this.maxReconnectInterval,
      this.initialReconnectInterval * Math.pow(2, this.reconnectAttempts - 1),
    );
    const delayMs = Math.max(expDelay, customMinDelayMs);

    this.reconnectSub?.unsubscribe();
    this.reconnectSub = timer(delayMs)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.connect(this.userId, this.userName);
      });
  }

  public connect(userId: string, userName: string): void {
    const tokenStr = sessionStorage.getItem("token");
    if (!tokenStr || tokenStr === "undefined" || tokenStr === "null") {
      return;
    }

    try {
      const token: any = jwt_decode(tokenStr);
      if (this.isJwtExpired(token)) {
        console.warn("WebSocketService: JWT expirado, no se solicitará ticket WS.");
        this.connectionStatusSubject.next(ConnectionStatus.ERROR);
        return;
      }

      this.userId = userId;
      this.userName = token?.Usuario?.usuario || userName;

      if (
        this.isRequestingTicket ||
        (this.ws &&
          (this.ws.readyState === WebSocket.OPEN ||
            this.ws.readyState === WebSocket.CONNECTING))
      ) {
        return;
      }

      this.reconnectSub?.unsubscribe();
      this.reconnectSub = undefined;

      this.connectionStatusSubject.next(
        this.reconnectAttempts === 0
          ? ConnectionStatus.CONNECTING
          : ConnectionStatus.RECONNECTING,
      );

      // Solicitar ticket efímero de un solo uso (Bearer JWT vía AuthInterceptorService)
      this.isRequestingTicket = true;
      const requestedAt = Date.now();

      this.ticketSub?.unsubscribe();
      this.ticketSub = this.http
        .post<WsTicketResponse>(this.ticketUrl, {})
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (resp) => {
            this.isRequestingTicket = false;
            const ticket = resp?.ticket;
            if (!ticket) {
              console.error("WebSocketService: Respuesta sin ticket WS.");
              this.scheduleReconnect();
              return;
            }

            if (resp.login) {
              this.userName = resp.login;
            }

            // Calcular TTL restante del ticket considerando latencia de red
            const expiresInSec = Number(resp.expires_in || 30);
            const ttlMs = Math.max(1000, expiresInSec * 1000);
            const elapsedMs = Date.now() - requestedAt;
            const remainingTtlMs = ttlMs - elapsedMs;

            this.ticketMetaSubject.next({
              expiresInSec,
              issuedAt: Date.now(),
              requestDurationMs: elapsedMs,
            });

            // Si el ticket ya expiró en tránsito (margen de 1.5s), pedir uno nuevo
            if (remainingTtlMs <= 1500) {
              console.warn("WebSocketService: Ticket recibido próximo a expirar; renovando.");
              this.scheduleReconnect(200);
              return;
            }

            this.openWebSocketWithTicket(ticket, remainingTtlMs);
          },
          error: (err: HttpErrorResponse) => {
            this.isRequestingTicket = false;
            if (err?.status === 401 || err?.status === 403) {
              console.error("WebSocketService: Sesión no autorizada al solicitar ticket WS.");
              this.connectionStatusSubject.next(ConnectionStatus.ERROR);
              return;
            }
            console.warn("WebSocketService: Error solicitando ticket WS, reintentando...", err?.status);
            this.scheduleReconnect(err?.status === 429 ? 5000 : 0);
          },
        });
    } catch (error) {
      this.isRequestingTicket = false;
      console.error("Error decodificando token en WebSocket connect:", error);
    }
  }

  private openWebSocketWithTicket(ticket: string, remainingTtlMs: number): void {
    const wsOrigin = this.getWsOrigin();
    const serverUrl = `${wsOrigin}/sandra_ws?userId=${encodeURIComponent(this.userId)}&ticket=${encodeURIComponent(ticket)}`;

    this.ws = new WebSocket(serverUrl);

    // Vigilar expiración del ticket / deadline Anti-Slowloris (máx. 10s o TTL restante)
    const handshakeTimeoutMs = Math.min(remainingTtlMs, 10000);
    this.handshakeTimerSub?.unsubscribe();
    this.handshakeTimerSub = timer(handshakeTimeoutMs)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
          console.warn("WebSocketService: Tiempo de handshake/ticket expirado; cerrando para renovar ticket.");
          this.ws.close(4000, "Ticket handshake timeout");
        }
      });

    this.ws.onopen = () => {
      this.handshakeTimerSub?.unsubscribe();
      this.handshakeTimerSub = undefined;
      this.connectionStatusSubject.next(ConnectionStatus.CONNECTED);
      this.reconnectAttempts = 0;
      this.hasConnectedOnce = true;

      const initialMsg: InitialClientMessage = {
        ID: this.userId,
        Message: "Evaluando conexion",
      };
      this.ws.send(JSON.stringify(initialMsg));
      this.flushMessageBuffer();
    };

    this.ws.onmessage = (event) => {
      this.messagesSubject.next(event.data as string);
    };

    this.ws.onclose = (event) => {
      this.handshakeTimerSub?.unsubscribe();
      this.handshakeTimerSub = undefined;
      this.connectionStatusSubject.next(ConnectionStatus.DISCONNECTED);

      if (
        !event.wasClean &&
        !this.hasConnectedOnce &&
        this.reconnectAttempts === 0
      ) {
        console.warn(
          "WebSocketService: Posible error de certificado SSL detectado.",
        );
        this.connectionStatusSubject.next(
          ConnectionStatus.POSSIBLE_CERT_ERROR,
        );
      }

      if (!event.wasClean) {
        // En cada reconexión automática, scheduleReconnect() llamará a connect() para pedir un nuevo ticket
        this.scheduleReconnect();
      }
    };

    this.ws.onerror = () => {
      // El `onclose` manejará la reconexión y renovación de ticket.
    };
  }

  public sendMessage(message: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(message);
      console.log("WebSocketService: Mensaje enviado:", message);
    } else {
      console.warn("WebSocketService: Conexión no abierta. Mensaje encolado.");
      this.messageBuffer.push(message);
      // Si estamos desconectados o en error, intenta reconectar para vaciar el buffer
      if (
        this.connectionStatusSubject.value === ConnectionStatus.DISCONNECTED ||
        this.connectionStatusSubject.value === ConnectionStatus.ERROR
      ) {
        this.connect(this.userId, this.userName);
      }
    }
  }

  private flushMessageBuffer(): void {
    if (
      this.ws &&
      this.ws.readyState === WebSocket.OPEN &&
      this.messageBuffer.length > 0
    ) {
      console.log(
        `WebSocketService: Vaciando buffer (${this.messageBuffer.length} mensajes)...`,
      );
      while (this.messageBuffer.length > 0) {
        const message = this.messageBuffer.shift();
        if (message) {
          this.ws.send(message);
        }
      }
      console.log("WebSocketService: Buffer vaciado.");
    }
  }

  public closeConnection(): void {
    this.isRequestingTicket = false;
    this.ticketSub?.unsubscribe();
    this.ticketSub = undefined;
    this.clearPendingTimers();
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN ||
        this.ws.readyState === WebSocket.CONNECTING)
    ) {
      // console.log('WebSocketService: Cerrando conexión...');
      this.ws.close(1000, "Cliente cerrando conexión limpiamente");
      this.connectionStatusSubject.next(ConnectionStatus.DISCONNECTED);
      this.reconnectAttempts = 0;
    }
  }
}
