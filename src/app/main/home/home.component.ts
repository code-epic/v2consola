import { Component, OnInit, OnDestroy, ViewEncapsulation, ChangeDetectorRef, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { NgbModal } from '@ng-bootstrap/ng-bootstrap';
import { AppWizardModalComponent } from 'app/shared/components/app-wizard-modal/app-wizard-modal.component';
import { Subject, forkJoin, fromEvent, merge, of, timer } from 'rxjs';
import { catchError, takeUntil } from 'rxjs/operators';
import { ApiService } from '@services/apicore/api.service';
import { DominioService, SistemaAutorizadoParsed } from '@services/seguridad/dominio.service';
import { SessionService, ConnectionStatus, WsTicketMeta } from '@services/util/session.service';
import { environment } from 'environments/environment';

export interface IEcosystemNode {
  id: string;
  title: string;
  category: string;
  description: string;
  telemetry: string;
  status: string;
  icon: string;
  badgeClass: string;
  accent: 'emerald' | 'cyan' | 'purple' | 'amber';
}

export interface IStorageAudit {
  totalBytes: number;
  totalMb: number;
  formattedSize: string;
  totalKeys: number;
  localKeys: number;
  sessionKeys: number;
  quotaPercent: number;
}

export interface IJwtAudit {
  hasToken: boolean;
  storageKey: string;
  user: string;
  login: string;
  role: string;
  app: string;
  exp: number | null;
  remainingSec: number | null;
  remainingLabel: string;
  status: 'Vigente' | 'Próximo a expirar' | 'Expirado' | 'Sin expiración' | 'Sin Token';
  tone: 'online' | 'warn' | 'offline';
}

export interface IEnvAudit {
  viewport: string;
  dpr: number;
  protocol: string;
  hostname: string;
  isSecureContext: boolean;
  isOnline: boolean;
  domainHealthLabel: string;
  domainHealthTone: 'online' | 'warn' | 'offline';
}

export interface IDomainScopeAudit {
  isRoot: boolean;
  modo: string;
  sistemasCount: number;
  accesosResumen: string;
  contextosTotal: number;
  sistemasPreview: { id: string; acceso: string; contextos: string[] }[];
}

export interface IGraphEdge {
  id: 'tl' | 'bl' | 'tr' | 'br';
  accent: 'emerald' | 'cyan' | 'purple' | 'amber';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  d: string;
}

export interface IOrbitalRay {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.scss'],
  encapsulation: ViewEncapsulation.None
})
export class HomeComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();
  private resizeObserver?: ResizeObserver;

  @ViewChild('canvasZone') canvasZoneRef?: ElementRef<HTMLElement>;
  @ViewChild('orbitalMedallion') medallionRef?: ElementRef<HTMLElement>;

  public svgWidth: number = 1200;
  public svgHeight: number = 440;
  public graphEdges: IGraphEdge[] = [];
  public orbitalRays: IOrbitalRay[] = [];

  public currentDate: Date = new Date();
  public version: string = environment.version;
  public usuarioNombre: string = 'Operador';
  public usuarioCorreo: string = '';
  public usuarioSistema: string = 'sandra.app.consola';
  public logoUrl: string = 'assets/images/logo/sandra.webp';
  public isLoading: boolean = true;

  // Monitor de WebSocket y Usuarios en Línea
  public wsStatus: ConnectionStatus = ConnectionStatus.DISCONNECTED;
  public wsStatusLabel: string = 'Desconectado';
  public wsStatusTone: 'online' | 'warn' | 'offline' = 'offline';
  public wsLatencyMs: number | null = null;
  public wsHealth: any = null;
  public ticketMeta: WsTicketMeta | null = null;
  public onlineUsers: { id: string; name: string; remote_addr?: string; status?: string }[] = [];
  public isRefreshingWs: boolean = false;

  // Auditorías reales del navegador, JWT, entorno y dominio
  public storageAudit: IStorageAudit = {
    totalBytes: 0,
    totalMb: 0,
    formattedSize: '0 KB',
    totalKeys: 0,
    localKeys: 0,
    sessionKeys: 0,
    quotaPercent: 0,
  };

  public jwtAudit: IJwtAudit = {
    hasToken: false,
    storageKey: '',
    user: 'Operador',
    login: '',
    role: 'Operador L7',
    app: 'sandra.app.consola',
    exp: null,
    remainingSec: null,
    remainingLabel: '—',
    status: 'Sin Token',
    tone: 'offline',
  };

  public envAudit: IEnvAudit = {
    viewport: '—',
    dpr: 1,
    protocol: 'https:',
    hostname: 'localhost',
    isSecureContext: true,
    isOnline: true,
    domainHealthLabel: 'Verificando',
    domainHealthTone: 'warn',
  };

  public domainAudit: IDomainScopeAudit = {
    isRoot: false,
    modo: 'SIN DOMINIO',
    sistemasCount: 0,
    accesosResumen: 'Sin restricciones',
    contextosTotal: 0,
    sistemasPreview: [],
  };

  public get ticketIssuedAtLabel(): string {
    if (!this.ticketMeta?.issuedAt) return '—';
    return new Date(this.ticketMeta.issuedAt).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  public get versionShort(): string {
    const raw = String(this.version || '').trim();
    const match = raw.match(/\d+\.\d+\.\d+/);
    return match ? `v${match[0]}` : raw || 'v1.0.0';
  }

  // Nodos representativos del ecosistema Sandra Server Core L7
  public leftEcosystemNodes: IEcosystemNode[] = [
    {
      id: 'core-l7',
      title: 'Sandra Core L7',
      category: 'Seguridad de Aplicación',
      description: 'Defensa perimetral con reto criptográfico PoW, JWT y gobierno de dominios',
      telemetry: 'Evaluando JWT y Dominio...',
      status: 'Activo',
      icon: 'shield',
      badgeClass: 'badge-emerald',
      accent: 'emerald',
    },
    {
      id: 'apicore',
      title: 'APICore Engine',
      category: 'Micro-Kernel de Servicios',
      description: 'Orquestación de servicios, drivers de persistencia y cuota de almacenamiento',
      telemetry: 'Auditando Storage...',
      status: 'Sincronizado',
      icon: 'cpu',
      badgeClass: 'badge-cyan',
      accent: 'cyan',
    }
  ];

  public rightEcosystemNodes: IEcosystemNode[] = [
    {
      id: 'telemetria',
      title: 'Telemetría WSS',
      category: 'Canal de Comunicación',
      description: 'Streaming bidireccional seguro de eventos, sockets y latencia en tiempo real',
      telemetry: 'Conectando canal WSS...',
      status: 'En Línea',
      icon: 'radio',
      badgeClass: 'badge-purple',
      accent: 'purple',
    },
    {
      id: 'boveda',
      title: 'Bóveda & Trazabilidad',
      category: 'Criterio & Auditoría',
      description: 'Custodia de origen TLS, contexto seguro y alcance de sistemas autorizados',
      telemetry: 'Verificando origen...',
      status: 'Protegido',
      icon: 'lock',
      badgeClass: 'badge-amber',
      accent: 'amber',
    }
  ];

  constructor(
    private apiService: ApiService,
    private dominioService: DominioService,
    private sessionService: SessionService,
    private modalService: NgbModal,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.ejecutarAuditoriasCliente();
    this.iniciarEsqueletoCarga();
    this.suscribirEstadoWs();
    this.suscribirEventosEntorno();

    // Actualización cada 1s para cuenta regresiva del JWT y cada 5s para storage/entorno
    timer(1000, 1000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.actualizarCuentaRegresivaJwt();
        this.actualizarTarjetasDinamicas();
        this.cdr.markForCheck();
      });

    timer(5000, 5000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.auditarStorage();
        this.actualizarEntornoCliente();
        this.evaluarDominioJwt();
        this.actualizarTarjetasDinamicas();
        this.cdr.markForCheck();
      });

    timer(200, 15000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => this.refreshWsMonitor());
  }

  ngOnDestroy(): void {
    this.resizeObserver?.disconnect();
    this.destroy$.next();
    this.destroy$.complete();
  }

  public abrirWizardAplicacion(): void {
    this.modalService.open(AppWizardModalComponent, {
      centered: true,
      size: 'lg',
      backdrop: 'static',
      keyboard: true,
    });
  }

  private suscribirEventosEntorno(): void {
    merge(
      fromEvent(window, 'resize'),
      fromEvent(window, 'online'),
      fromEvent(window, 'offline'),
      fromEvent(window, 'storage')
    )
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        this.auditarStorage();
        this.actualizarEntornoCliente();
        this.leerEvaluarJwt();
        this.evaluarDominioJwt();
        this.actualizarTarjetasDinamicas();
        this.recalcularGrafo();
        this.cdr.markForCheck();
      });
  }

  private ejecutarAuditoriasCliente(): void {
    this.auditarStorage();
    this.leerEvaluarJwt();
    this.actualizarEntornoCliente();
    this.evaluarDominioJwt();
    this.actualizarTarjetasDinamicas();
  }

  private auditarStorage(): void {
    let localBytes = 0;
    let sessionBytes = 0;
    let localKeys = 0;
    let sessionKeys = 0;

    try {
      localKeys = localStorage.length;
      for (let i = 0; i < localKeys; i++) {
        const k = localStorage.key(i) || '';
        const v = localStorage.getItem(k) || '';
        localBytes += (k.length + v.length) * 2;
      }
    } catch {
      // Storage inaccesible en modo restringido
    }

    try {
      sessionKeys = sessionStorage.length;
      for (let i = 0; i < sessionKeys; i++) {
        const k = sessionStorage.key(i) || '';
        const v = sessionStorage.getItem(k) || '';
        sessionBytes += (k.length + v.length) * 2;
      }
    } catch {
      // Storage inaccesible en modo restringido
    }

    const totalBytes = localBytes + sessionBytes;
    const totalMb = totalBytes / (1024 * 1024);
    const totalKb = totalBytes / 1024;
    const formattedSize = totalMb >= 1
      ? `${totalMb.toFixed(2)} MB`
      : `${totalKb.toFixed(1)} KB`;
    const quotaPercent = Math.min(100, Number(((totalBytes / (5 * 1024 * 1024)) * 100).toFixed(1)));

    this.storageAudit = {
      totalBytes,
      totalMb,
      formattedSize,
      totalKeys: localKeys + sessionKeys,
      localKeys,
      sessionKeys,
      quotaPercent,
    };
  }

  private leerEvaluarJwt(): void {
    const candidateKeys = ['token', 'jwt', 'access_token', 'sandra_token'];
    let foundToken = '';
    let foundKey = '';

    for (const key of candidateKeys) {
      try {
        const ssVal = sessionStorage.getItem(key);
        if (ssVal && ssVal !== 'undefined' && ssVal !== 'null') {
          foundToken = ssVal;
          foundKey = `sessionStorage.${key}`;
          break;
        }
        const lsVal = localStorage.getItem(key);
        if (lsVal && lsVal !== 'undefined' && lsVal !== 'null') {
          foundToken = lsVal;
          foundKey = `localStorage.${key}`;
          break;
        }
      } catch {
        // Ignorar errores de acceso
      }
    }

    if (!foundToken) {
      this.jwtAudit = {
        hasToken: false,
        storageKey: '',
        user: 'Operador',
        login: '',
        role: 'Sin sesión',
        app: 'sandra.app.consola',
        exp: null,
        remainingSec: null,
        remainingLabel: '—',
        status: 'Sin Token',
        tone: 'offline',
      };
      return;
    }

    const payload = this.decodeJwtPayloadSafe(foundToken);
    if (!payload) {
      this.jwtAudit = {
        hasToken: true,
        storageKey: foundKey,
        user: 'Operador',
        login: '',
        role: 'Token opaco',
        app: 'sandra.app.consola',
        exp: null,
        remainingSec: null,
        remainingLabel: 'No decodificable',
        status: 'Sin expiración',
        tone: 'warn',
      };
      return;
    }

    const u = payload?.Usuario || {};
    const user = String(u.nombre || payload.name || payload.sub || u.usuario || 'Operador');
    const login = String(u.usuario || u.login || payload.user || payload.sub || '');
    const role = String(u.cargo || u.Perfil?.nombre || payload.role || 'Operador L7');
    const app = String(u.sistema || payload.app || 'sandra.app.consola');
    const exp = typeof payload.exp === 'number' ? payload.exp : null;

    this.usuarioNombre = user;
    this.usuarioCorreo = String(u.correo || '');
    this.usuarioSistema = app;

    this.jwtAudit = {
      hasToken: true,
      storageKey: foundKey,
      user,
      login,
      role,
      app,
      exp,
      remainingSec: null,
      remainingLabel: '—',
      status: 'Vigente',
      tone: 'online',
    };

    this.actualizarCuentaRegresivaJwt();
  }

  private decodeJwtPayloadSafe(token: string): any | null {
    try {
      const parts = token.split('.');
      if (parts.length < 2) return null;
      let base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const pad = base64.length % 4;
      if (pad) {
        base64 += '='.repeat(4 - pad);
      }
      const binary = atob(base64);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const jsonStr = new TextDecoder().decode(bytes);
      return JSON.parse(jsonStr);
    } catch {
      return null;
    }
  }

  private actualizarCuentaRegresivaJwt(): void {
    if (!this.jwtAudit.hasToken) return;
    if (this.jwtAudit.exp === null) {
      this.jwtAudit.remainingSec = null;
      this.jwtAudit.remainingLabel = 'Sin expiración';
      this.jwtAudit.status = 'Sin expiración';
      this.jwtAudit.tone = 'online';
      return;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const diff = this.jwtAudit.exp - nowSec;
    this.jwtAudit.remainingSec = diff;

    if (diff <= 0) {
      this.jwtAudit.remainingLabel = 'Expirado';
      this.jwtAudit.status = 'Expirado';
      this.jwtAudit.tone = 'offline';
      return;
    }

    const hrs = Math.floor(diff / 3600);
    const mins = Math.floor((diff % 3600) / 60);
    const secs = diff % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    this.jwtAudit.remainingLabel = hrs > 0
      ? `${pad(hrs)}h ${pad(mins)}m ${pad(secs)}s`
      : `${pad(mins)}m ${pad(secs)}s`;

    if (diff <= 300) {
      this.jwtAudit.status = 'Próximo a expirar';
      this.jwtAudit.tone = 'warn';
    } else {
      this.jwtAudit.status = 'Vigente';
      this.jwtAudit.tone = 'online';
    }
  }

  private actualizarEntornoCliente(): void {
    const protocol = window.location.protocol;
    const hostname = window.location.hostname || 'localhost';
    const isSecureContext = Boolean(window.isSecureContext);
    const isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    const dpr = Number((window.devicePixelRatio || 1).toFixed(2));
    const viewport = `${window.innerWidth} x ${window.innerHeight}`;

    let domainHealthLabel = 'Origen Seguro (HTTPS/WSS)';
    let domainHealthTone: 'online' | 'warn' | 'offline' = 'online';

    if (!isOnline) {
      domainHealthLabel = 'Sin Red';
      domainHealthTone = 'offline';
    } else if (!isSecureContext || protocol !== 'https:') {
      const isLocal = hostname === 'localhost' || hostname === '127.0.0.1';
      domainHealthLabel = isLocal ? 'Entorno Local' : 'Contexto No Seguro';
      domainHealthTone = isLocal ? 'warn' : 'offline';
    }

    this.envAudit = {
      viewport,
      dpr,
      protocol,
      hostname,
      isSecureContext,
      isOnline,
      domainHealthLabel,
      domainHealthTone,
    };
  }

  private evaluarDominioJwt(): void {
    const isRoot = this.dominioService.isRoot();
    const dom = this.dominioService.getDominio();

    if (isRoot) {
      const sistemas = dom?.sistemas || [];
      this.domainAudit = {
        isRoot: true,
        modo: 'GOBERNANZA ROOT',
        sistemasCount: sistemas.length,
        accesosResumen: 'Gobernanza total',
        contextosTotal: this.contarContextosUnicos(sistemas),
        sistemasPreview: sistemas.slice(0, 3).map((s) => ({
          id: s.id,
          acceso: s.acceso,
          contextos: Array.from(s.contextos),
        })),
      };
      return;
    }

    if (!dom) {
      this.domainAudit = {
        isRoot: false,
        modo: 'SIN DOMINIO',
        sistemasCount: 0,
        accesosResumen: 'Acceso por rol base',
        contextosTotal: 0,
        sistemasPreview: [],
      };
      return;
    }

    const accesos = Array.from(new Set(dom.sistemas.map((s) => s.acceso)));
    this.domainAudit = {
      isRoot: false,
      modo: dom.modo === 'FEDERADO' ? 'DOMINIO EXTENDIDO' : dom.modo,
      sistemasCount: dom.sistemas.length,
      accesosResumen: accesos.length > 0 ? accesos.join(', ') : 'Sin sistemas',
      contextosTotal: this.contarContextosUnicos(dom.sistemas),
      sistemasPreview: dom.sistemas.slice(0, 3).map((s) => ({
        id: s.id,
        acceso: s.acceso,
        contextos: Array.from(s.contextos),
      })),
    };
  }

  private contarContextosUnicos(sistemas: SistemaAutorizadoParsed[]): number {
    const all = new Set<string>();
    sistemas.forEach((s) => s.contextos.forEach((c) => all.add(c)));
    return all.size;
  }

  private suscribirEstadoWs(): void {
    this.sessionService.connectionStatus$
      .pipe(takeUntil(this.destroy$))
      .subscribe((st) => {
        this.wsStatus = st;
        switch (st) {
          case ConnectionStatus.CONNECTED:
            this.wsStatusLabel = 'Conectado (WSS)';
            this.wsStatusTone = 'online';
            break;
          case ConnectionStatus.CONNECTING:
          case ConnectionStatus.RECONNECTING:
            this.wsStatusLabel = st === ConnectionStatus.RECONNECTING ? 'Reconectando...' : 'Conectando...';
            this.wsStatusTone = 'warn';
            break;
          case ConnectionStatus.POSSIBLE_CERT_ERROR:
            this.wsStatusLabel = 'Error SSL / Certificado';
            this.wsStatusTone = 'offline';
            break;
          case ConnectionStatus.ERROR:
            this.wsStatusLabel = 'Error de conexión';
            this.wsStatusTone = 'offline';
            break;
          default:
            this.wsStatusLabel = 'Desconectado';
            this.wsStatusTone = 'offline';
            break;
        }
        this.actualizarTarjetasDinamicas();
        this.cdr.markForCheck();
      });

    this.sessionService.ticketMeta$
      .pipe(takeUntil(this.destroy$))
      .subscribe((meta) => {
        this.ticketMeta = meta;
        this.cdr.markForCheck();
      });
  }

  public refreshWsMonitor(): void {
    this.isRefreshingWs = true;
    const t0 = performance.now();
    forkJoin({
      sessions: this.apiService.GetConnectionsWebSocket().pipe(catchError(() => of(null))),
      health: this.apiService.GetWsHealthStatus(false).pipe(catchError(() => of(null))),
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe(({ sessions, health }) => {
        this.wsLatencyMs = Math.max(1, Math.round(performance.now() - t0));
        this.isRefreshingWs = false;
        this.wsHealth = health;

        const rawUsers = Array.isArray(sessions?.message) ? sessions.message : [];
        this.onlineUsers = rawUsers.map((u: any) => ({
          id: u?.id || '',
          name: u?.name || u?.login || 'Usuario',
          remote_addr: u?.remote_addr || '',
          status: u?.status || 'online',
        }));

        this.actualizarTarjetasDinamicas();
        this.recalcularGrafo();
        this.cdr.markForCheck();
      });
  }

  private actualizarTarjetasDinamicas(): void {
    const coreNode = this.leftEcosystemNodes.find((n) => n.id === 'core-l7');
    if (coreNode) {
      coreNode.status = this.jwtAudit.hasToken && this.jwtAudit.tone === 'online'
        ? 'Activo / Vigente'
        : this.jwtAudit.status;
      coreNode.badgeClass = this.jwtAudit.tone === 'online'
        ? 'badge-emerald'
        : this.jwtAudit.tone === 'warn'
          ? 'badge-amber'
          : 'badge-danger';
      coreNode.telemetry = this.jwtAudit.hasToken
        ? `JWT ${this.jwtAudit.remainingLabel} • ${this.domainAudit.modo}`
        : `Sin token activo • ${this.domainAudit.modo}`;
    }

    const apiNode = this.leftEcosystemNodes.find((n) => n.id === 'apicore');
    if (apiNode) {
      apiNode.status = this.envAudit.isOnline ? 'Sincronizado' : 'Sin Red';
      apiNode.badgeClass = this.envAudit.isOnline ? 'badge-cyan' : 'badge-danger';
      apiNode.telemetry = `${this.storageAudit.formattedSize} (${this.storageAudit.totalKeys} llaves • ${this.storageAudit.quotaPercent}%)`;
    }

    const teleNode = this.rightEcosystemNodes.find((n) => n.id === 'telemetria');
    if (teleNode) {
      const lat = this.wsLatencyMs !== null ? `${this.wsLatencyMs} ms` : '—';
      teleNode.status = this.wsStatusTone === 'online' ? 'En Línea' : this.wsStatusLabel;
      teleNode.badgeClass = this.wsStatusTone === 'online'
        ? 'badge-purple'
        : this.wsStatusTone === 'warn'
          ? 'badge-amber'
          : 'badge-danger';
      teleNode.telemetry = `${this.onlineUsers.length} en línea • ${lat} • ${this.envAudit.viewport}`;
    }

    const bovedaNode = this.rightEcosystemNodes.find((n) => n.id === 'boveda');
    if (bovedaNode) {
      const isOk = this.envAudit.isSecureContext && this.envAudit.isOnline;
      bovedaNode.status = isOk ? `${this.envAudit.domainHealthLabel} / Protegido` : this.envAudit.domainHealthLabel;
      bovedaNode.badgeClass = this.envAudit.domainHealthTone === 'online'
        ? 'badge-amber'
        : this.envAudit.domainHealthTone === 'warn'
          ? 'badge-amber'
          : 'badge-danger';
      const proto = this.envAudit.protocol.replace(':', '').toUpperCase();
      const ctxLabel = this.envAudit.isSecureContext ? 'Contexto Seguro' : 'No Seguro';
      bovedaNode.telemetry = `${proto} • ${this.envAudit.hostname} • ${this.domainAudit.sistemasCount} sist. • ${ctxLabel}`;
    }
  }

  private iniciarEsqueletoCarga(): void {
    const minWaitTime = 450;
    const startTime = performance.now();

    const img = new Image();
    img.src = this.logoUrl;

    const finalizar = () => {
      const elapsed = performance.now() - startTime;
      const delay = Math.max(0, minWaitTime - elapsed);
      setTimeout(() => {
        this.isLoading = false;
        this.cdr.detectChanges();
        this.iniciarObservadorGrafo();
        requestAnimationFrame(() => this.recalcularGrafo());
      }, delay);
    };

    if (img.complete) {
      finalizar();
    } else {
      img.onload = () => finalizar();
      img.onerror = () => finalizar();
      setTimeout(() => {
        if (this.isLoading) {
          this.isLoading = false;
          this.cdr.detectChanges();
          this.iniciarObservadorGrafo();
          requestAnimationFrame(() => this.recalcularGrafo());
        }
      }, 850);
    }
  }

  private iniciarObservadorGrafo(): void {
    const zone = this.canvasZoneRef?.nativeElement;
    if (!zone || typeof ResizeObserver === 'undefined') return;
    this.resizeObserver?.disconnect();
    this.resizeObserver = new ResizeObserver(() => {
      requestAnimationFrame(() => this.recalcularGrafo());
    });
    this.resizeObserver.observe(zone);
    const med = this.medallionRef?.nativeElement;
    if (med) {
      this.resizeObserver.observe(med);
    }
    zone.querySelectorAll<HTMLElement>('.ecosystem-card').forEach((card) => {
      this.resizeObserver?.observe(card);
    });
  }

  private recalcularGrafo(): void {
    const zone = this.canvasZoneRef?.nativeElement;
    const med = this.medallionRef?.nativeElement;
    if (!zone || !med || this.isLoading) return;

    const canvasRect = zone.getBoundingClientRect();
    if (canvasRect.width < 100 || canvasRect.height < 100) return;

    this.svgWidth = Math.round(canvasRect.width);
    this.svgHeight = Math.round(canvasRect.height);

    const medRect = med.getBoundingClientRect();
    const hubCx = medRect.left - canvasRect.left + medRect.width / 2;
    const hubCy = medRect.top - canvasRect.top + medRect.height / 2;
    const hubR = medRect.width / 2;

    // 4 rayos diagonales tenues alrededor del anillo exterior
    const rayAngles = [45, 135, 225, 315];
    this.orbitalRays = rayAngles.map((deg) => {
      const rad = (deg * Math.PI) / 180;
      return {
        x1: Number((hubCx + (hubR + 4) * Math.cos(rad)).toFixed(1)),
        y1: Number((hubCy + (hubR + 4) * Math.sin(rad)).toFixed(1)),
        x2: Number((hubCx + (hubR + 28) * Math.cos(rad)).toFixed(1)),
        y2: Number((hubCy + (hubR + 28) * Math.sin(rad)).toFixed(1)),
      };
    });

    const specs: {
      nodeId: string;
      edgeId: 'tl' | 'bl' | 'tr' | 'br';
      side: 'left' | 'right';
      isTop: boolean;
      accent: 'emerald' | 'cyan' | 'purple' | 'amber';
    }[] = [
      { nodeId: 'core-l7', edgeId: 'tl', side: 'left', isTop: true, accent: 'emerald' },
      { nodeId: 'apicore', edgeId: 'bl', side: 'left', isTop: false, accent: 'cyan' },
      { nodeId: 'telemetria', edgeId: 'tr', side: 'right', isTop: true, accent: 'purple' },
      { nodeId: 'boveda', edgeId: 'br', side: 'right', isTop: false, accent: 'amber' },
    ];

    const angleRad = (24 * Math.PI) / 180;
    const nextEdges: IGraphEdge[] = [];

    for (const s of specs) {
      const cardEl = zone.querySelector<HTMLElement>(`[data-node-id="${s.nodeId}"]`);
      if (!cardEl) continue;
      const cardRect = cardEl.getBoundingClientRect();

      const x1 = Number(
        (s.side === 'left'
          ? hubCx - hubR * Math.cos(angleRad)
          : hubCx + hubR * Math.cos(angleRad)
        ).toFixed(1)
      );
      const y1 = Number(
        (hubCy + (s.isTop ? -1 : 1) * hubR * Math.sin(angleRad)).toFixed(1)
      );

      const x2 = Number(
        (s.side === 'left'
          ? cardRect.right - canvasRect.left
          : cardRect.left - canvasRect.left
        ).toFixed(1)
      );
      const y2 = Number((cardRect.top - canvasRect.top + cardRect.height / 2).toFixed(1));

      const midX = Number(((x1 + x2) / 2).toFixed(1));
      const d = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;

      nextEdges.push({
        id: s.edgeId,
        accent: s.accent,
        x1,
        y1,
        x2,
        y2,
        d,
      });
    }

    this.graphEdges = nextEdges;
    this.cdr.detectChanges();
  }
}
