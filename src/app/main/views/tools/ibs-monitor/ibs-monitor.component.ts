import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  OnInit,
  TemplateRef,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { NgbModal, NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { NgSelectModule } from '@ng-select/ng-select';
import { CodemirrorModule } from '@ctrl/ngx-codemirror';
import { Subject, Subscription } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import Swal from 'sweetalert2';

import {
  ApiService,
  IBSAlertEvent,
  IBSConfig,
  IBSDomainSummary,
  IBSEstadoResponse,
  IBSHealthSnapshot,
  IBSProbeResult,
  IBSRuleFileSummary,
  IBSRuleReadResponse,
  IBSRulesListResponse,
  IBSServiceHealth,
  IBSTargetConfig,
} from '@services/apicore/api.service';
import { UtilService } from '@services/util/util.service';
import { MensajeService } from '@services/util/mensaje.service';
import { CoreDirectivesModule } from '@core/directives/directives';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
import {
  IbsAudioService,
  IBSSignalLevel,
  IBSSoundPack,
} from './ibs-audio.service';

export type IBSThemeId = 'sandra-pastel' | 'noc-dark' | 'high-contrast';
export type IBSDensity = 'comfortable' | 'compact';
export type IBSSortMode = 'severity' | 'latency' | 'name' | 'domain' | 'port';
export type IBSNocViewMode = 'domains' | 'wall' | 'cards' | 'table';
export type IBSStatusFilter = 'ALL' | 'GREEN' | 'YELLOW' | 'ORANGE' | 'RED' | 'DOWN_OR_CB';

export interface IBSDownAssertion {
  code: string;
  label: string;
  detail: string;
  severity: 'ok' | 'warn' | 'orange' | 'critical' | 'disabled';
  isConfirmedDown: boolean;
}

export interface IBSWidgetConfig {
  showKpis: boolean;
  showCharts: boolean;
  showAlertsBanner: boolean;
  showEventsLog: boolean;
  onlyIncidents: boolean;
  hiddenDomains: string[];
}

export interface IBSDashboardProfile {
  profileName: string;
  inheritedFrom: string;
  theme: IBSThemeId;
  density: IBSDensity;
  nocView: IBSNocViewMode;
  columns: 2 | 3 | 4;
  sortBy: IBSSortMode;
  pollIntervalSec: number;
  widgets: IBSWidgetConfig;
  colors: {
    green: string;
    yellow: string;
    orange: string;
    red: string;
  };
  sound: {
    enabled: boolean;
    pack: IBSSoundPack;
    volume: number;
    alertOnRed: boolean;
    alertOnOrange: boolean;
    alertOnYellow: boolean;
    alertOnGreen: boolean;
  };
}

export interface IBSLiveEvent {
  timestamp: string;
  level: IBSSignalLevel | 'INFO';
  service: string;
  message: string;
  source: 'SSE' | 'POLLING' | 'WS' | 'PROBE' | 'ACK' | 'ENGINE' | 'RULES';
}

const DEFAULT_BASE_PROFILE: IBSDashboardProfile = {
  profileName: 'NOC Flota IBS AS400 (60+ Canales)',
  inheritedFrom: 'Perfil Base del Sistema',
  theme: 'sandra-pastel',
  density: 'compact',
  nocView: 'wall',
  columns: 3,
  sortBy: 'severity',
  pollIntervalSec: 5,
  widgets: {
    showKpis: true,
    showCharts: true,
    showAlertsBanner: true,
    showEventsLog: false,
    onlyIncidents: false,
    hiddenDomains: [],
  },
  colors: {
    green: '#2d9d66',
    yellow: '#e09b2d',
    orange: '#ea7326',
    red: '#d9485f',
  },
  sound: {
    enabled: true,
    pack: 'sandra_soft',
    volume: 70,
    alertOnRed: true,
    alertOnOrange: true,
    alertOnYellow: true,
    alertOnGreen: false,
  },
};

const STORAGE_KEY_BASE = 'sandra_ibs_base_profile_v2';
const STORAGE_KEY_ACTIVE = 'sandra_ibs_active_profile_v2';

@Component({
  selector: 'app-ibs-monitor',
  templateUrl: './ibs-monitor.component.html',
  styleUrls: ['./ibs-monitor.component.scss'],
  encapsulation: ViewEncapsulation.None,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    NgbModule,
    NgSelectModule,
    CodemirrorModule,
    CoreDirectivesModule,
    ContentHeaderComponent,
  ],
})
export class IbsMonitorComponent implements OnInit, OnDestroy {
  @ViewChild('monitorRoot') monitorRoot?: ElementRef<HTMLElement>;
  @ViewChild('modalTargetTemplate') modalTargetTemplate?: TemplateRef<any>;
  @ViewChild('modalNewFileTemplate') modalNewFileTemplate?: TemplateRef<any>;
  @ViewChild('modalInspectTemplate') modalInspectTemplate?: TemplateRef<any>;

  private _unsubscribeAll = new Subject<void>();
  private _pollTimer: any = null;
  private _sseAbort: AbortController | null = null;
  private _prevStates = new Map<string, IBSSignalLevel>();
  private _wsSub?: Subscription;

  public contentHeader: object = {
    headerTitle: 'Monitor IBS AS400',
    actionButton: true,
    breadcrumb: {
      type: '',
      links: [
        { name: 'Home', isLink: true, link: '/home' },
        { name: 'Herramientas', isLink: false },
        { name: 'Monitor IBS AS400', isLink: false },
      ],
    },
  };

  // Navegación principal de 3 módulos
  public activeTab: 'noc' | 'rules' | 'studio' = 'noc';

  // Estado del Monitor NOC
  public estadoIBS: IBSEstadoResponse | null = null;
  public persistirAutoStart: boolean = false;
  public snapshot: IBSHealthSnapshot | null = null;
  public services: IBSServiceHealth[] = [];
  public activeAlerts: IBSAlertEvent[] = [];
  public isLoadingHealth: boolean = false;
  public isEngineBusy: boolean = false;
  public isReloading: boolean = false;
  public probingServices = new Set<string>();
  public ackingServices = new Set<string>();
  public isBulkRunning: boolean = false;
  public bulkProgressText: string = '';
  public liveChannel: 'SSE' | 'POLLING' | 'WS' | 'OFFLINE' = 'POLLING';
  public lastSyncAt: string = '';
  public isFullscreen: boolean = false;

  // Filtros NOC de alta escala (60+ canales)
  public statusFilter: IBSStatusFilter = 'ALL';
  public searchTerm: string = '';
  public selectedDomainFilter: string = '';
  public selectedTagFilter: string = '';
  public portFilter: string = '';

  // Paginación para Tarjetas / Tabla en flotas grandes
  public currentPage: number = 1;
  public pageSize: number = 24;
  public readonly pageSizeOptions: number[] = [12, 24, 48, 100];

  // Selección múltiple para acciones masivas
  public selectedServices = new Set<string>();

  // Canal inspeccionado en Modal de Diagnóstico
  public inspectedService: IBSServiceHealth | null = null;

  // Bitácora de eventos en vivo y configurador rápido de tarjetas
  public liveEvents: IBSLiveEvent[] = [];
  public showCardConfigurator: boolean = false;

  // Editor de Reglas ./rules_ibs/* (estilo forensic-explorer)
  public rulesListResponse: IBSRulesListResponse | null = null;
  public ruleFiles: IBSRuleFileSummary[] = [];
  public ruleSearchTerm: string = '';
  public isLoadingRulesList: boolean = false;
  public selectedRuleFile: string = 'targets.json';
  public activeRuleRead: IBSRuleReadResponse | null = null;
  public isLoadingRuleRead: boolean = false;
  public ruleEditorMode: 'visual' | 'json' = 'visual';
  public ruleJsonText: string = '';
  public ruleTargetSearch: string = '';
  public ruleDomainFilter: string = '';
  public isSavingRule: boolean = false;
  public isDirtyJson: boolean = false;

  public visualConfig: {
    auto_start: boolean;
    interval_ms: number;
    ws_broadcast_enabled: boolean;
  } = {
    auto_start: true,
    interval_ms: 5000,
    ws_broadcast_enabled: true,
  };

  public codeMirrorOptions: any = {
    theme: 'idea',
    mode: { name: 'javascript', json: true },
    lineNumbers: true,
    lineWrapping: true,
    foldGutter: true,
    gutters: ['CodeMirror-linenumbers', 'CodeMirror-foldgutter'],
    autoCloseBrackets: true,
    matchBrackets: true,
    indentUnit: 2,
    tabSize: 2,
  };

  // Modal Target (Crear / Editar)
  public isEditingTarget: boolean = false;
  public modalTargetArchivo: string = 'targets.json';
  public targetForm: IBSTargetConfig = this.crearTargetVacio();
  public targetTagsText: string = '';
  public isSavingTarget: boolean = false;

  // Modal Nuevo Archivo JSON en ./rules_ibs/
  public newFileName: string = '';
  public newFileIntervalMs: number = 5000;
  public newFileAutoStart: boolean = true;
  public newFileWsBroadcast: boolean = true;
  public isCreatingFile: boolean = false;

  // Perfil Configurable, Compartido y Heredado
  public profile: IBSDashboardProfile = this.cloneProfile(DEFAULT_BASE_PROFILE);
  public baseProfile: IBSDashboardProfile = this.cloneProfile(DEFAULT_BASE_PROFILE);
  public inheritanceSource: 'shared-url' | 'inherited-base' | 'custom' = 'inherited-base';

  public readonly themeOptions: Array<{
    id: IBSThemeId;
    name: string;
    desc: string;
    previewBg: string;
    previewCard: string;
  }> = [
    {
      id: 'sandra-pastel',
      name: 'Sandra Pastel NOC',
      desc: 'Claro elegante con acentos lavanda y semáforos de 4 estados',
      previewBg: '#f6f4fc',
      previewCard: '#ffffff',
    },
    {
      id: 'noc-dark',
      name: 'NOC Nocturno',
      desc: 'Sala de operaciones oscura con baja fatiga visual 24/7',
      previewBg: '#0f172a',
      previewCard: '#1e293b',
    },
    {
      id: 'high-contrast',
      name: 'Alto Contraste Sala TV',
      desc: 'Máxima legibilidad a distancia para muro de 60+ canales',
      previewBg: '#090b10',
      previewCard: '#161b26',
    },
  ];

  public readonly soundPacks: Array<{
    id: IBSSoundPack;
    name: string;
    desc: string;
  }> = [
    { id: 'sandra_soft', name: 'Sandra Armónico', desc: 'Tonos suaves y limpios para oficina y seguimiento continuo' },
    { id: 'noc_classic', name: 'Sirena NOC Clásica', desc: 'Alarma doble tono de alta presencia para sala de control' },
    { id: 'sonar_pulse', name: 'Pulso Sonar', desc: 'Pulsos cristalinos tipo radar para alertas inmediatas' },
    { id: 'industrial_klaxon', name: 'Alarma Industrial (Klaxon)', desc: 'Sirena bitonal grave-aguda de máxima urgencia ante caídas L4' },
    { id: 'digital_chime', name: 'Timbre Digital (Chime)', desc: 'Notificación moderna tipo consola aérea sin fatiga auditiva' },
    { id: 'fire_alarm_deep', name: 'Alarma Incendio Profunda', desc: 'Temporal-3 opaca, grave y dramática para criticidad extrema' },
  ];

  constructor(
    private apiService: ApiService,
    private utilservice: UtilService,
    private mensajeService: MensajeService,
    private modalService: NgbModal,
    private route: ActivatedRoute,
    private router: Router,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone,
    public audioService: IbsAudioService,
  ) {}

  ngOnInit(): void {
    this.cargarPerfilesYHerencia();
    this.cargarEstadoIBS();
    this.cargarSaludIBS(true);
    this.cargarListaReglas(false);
    this.suscribirWebSocketIBS();
    this.iniciarCanalEnVivo();

    document.addEventListener('fullscreenchange', this.onFullscreenChange);
  }

  ngOnDestroy(): void {
    this.detenerCanalEnVivo();
    this.limpiarTemaGlobalSistema();
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    if (this._wsSub) this._wsSub.unsubscribe();
    this._unsubscribeAll.next();
    this._unsubscribeAll.complete();
  }

  private aplicarTemaGlobalSistema(theme: IBSThemeId): void {
    if (typeof document === 'undefined' || !document.body) return;
    document.body.classList.remove('ibs-global-noc-dark', 'ibs-global-high-contrast');
    if (theme === 'noc-dark') {
      document.body.classList.add('ibs-global-noc-dark');
    } else if (theme === 'high-contrast') {
      document.body.classList.add('ibs-global-high-contrast');
    }
  }

  private limpiarTemaGlobalSistema(): void {
    if (typeof document === 'undefined' || !document.body) return;
    document.body.classList.remove('ibs-global-noc-dark', 'ibs-global-high-contrast');
  }

  private onFullscreenChange = (): void => {
    this.ngZone.run(() => {
      this.isFullscreen = !!document.fullscreenElement;
      this.cdr.detectChanges();
    });
  };

  // =========================================================================
  // EXTRACTORES RESILIENTES PARA core/ibs.ServiceStatus (60+ CANALES)
  // =========================================================================

  public normalizeState(svc: IBSServiceHealth): IBSSignalLevel {
    const raw = String(svc?.state || svc?.status || svc?.color || '').toUpperCase().trim();
    if (raw === 'GREEN' || raw === 'OK' || raw === 'UP' || raw === 'HEALTHY') return 'GREEN';
    if (raw === 'YELLOW' || raw === 'WARN' || raw === 'WARNING' || raw === 'DEGRADED') return 'YELLOW';
    if (raw === 'ORANGE' || raw === 'MSGW' || raw === 'L7_TIMEOUT') return 'ORANGE';
    if (raw === 'RED' || raw === 'DOWN' || raw === 'CRITICAL' || raw === 'ERROR') return 'RED';

    const lat = this.getL7Latency(svc);
    if (lat > 0) {
      const greenMax = this.getSlaGreen(svc);
      const yellowMax = this.getSlaYellow(svc);
      if (lat <= greenMax) return 'GREEN';
      if (lat <= yellowMax) return 'YELLOW';
      return 'RED';
    }
    return 'GREEN';
  }

  public getServiceName(svc: IBSServiceHealth): string {
    return svc?.target?.name || svc?.name || svc?.service || 'CANAL_IBS';
  }

  public getServiceTitle(svc: IBSServiceHealth): string {
    return svc?.target?.title || svc?.title || '';
  }

  public getServiceDomain(svc: IBSServiceHealth): string {
    const d = (svc?.target?.domain || svc?.domain || '').trim();
    return d || 'General';
  }

  public getServiceHost(svc: IBSServiceHealth): string {
    return svc?.target?.host || svc?.host || '';
  }

  public getServicePort(svc: IBSServiceHealth): number {
    return Number(svc?.target?.port ?? svc?.port ?? 0);
  }

  public getServiceAddress(svc: IBSServiceHealth): string {
    if (svc?.address) return svc.address;
    const h = this.getServiceHost(svc);
    const p = this.getServicePort(svc);
    return h && p ? `${h}:${p}` : h || 'N/A';
  }

  public isServiceTls(svc: IBSServiceHealth): boolean {
    return Boolean(svc?.target?.tls ?? svc?.tls);
  }

  public isServiceEnabled(svc: IBSServiceHealth): boolean {
    if (svc?.target && svc.target.enabled !== undefined) return Boolean(svc.target.enabled);
    if (svc?.enabled !== undefined) return Boolean(svc.enabled);
    return true;
  }

  public getServiceTags(svc: IBSServiceHealth): string[] {
    return svc?.target?.tags || svc?.tags || [];
  }

  public getSlaGreen(svc: IBSServiceHealth): number {
    return Number(svc?.target?.sla_green_ms ?? svc?.sla_green_ms ?? 300);
  }

  public getSlaYellow(svc: IBSServiceHealth): number {
    return Number(svc?.target?.sla_yellow_ms ?? svc?.sla_yellow_ms ?? 1000);
  }

  public getL4Latency(svc: IBSServiceHealth): number {
    return Math.round(Number(svc?.l4_latency_ms ?? svc?.l4_ms ?? 0));
  }

  public getTlsLatency(svc: IBSServiceHealth): number {
    return Math.round(Number(svc?.tls_latency_ms ?? 0));
  }

  public getL7Latency(svc: IBSServiceHealth): number {
    return Math.round(Number(svc?.l7_latency_ms ?? svc?.l7_ms ?? svc?.latency_ms ?? svc?.l4_latency_ms ?? 0));
  }

  public getLatencyBarPercent(svc: IBSServiceHealth): number {
    const lat = this.getL7Latency(svc);
    const maxRef = Math.max(this.getSlaYellow(svc), 100);
    return Math.min(100, Math.max(5, Math.round((lat / (maxRef * 1.25)) * 100)));
  }

  public isServiceAcked(svc: IBSServiceHealth): boolean {
    return Boolean(svc?.active_alert?.acknowledged || svc?.acknowledged || svc?.acked);
  }

  public getAckedBy(svc: IBSServiceHealth): string {
    return svc?.active_alert?.acknowledged_by || svc?.acked_by || '';
  }

  public getServiceHistory(svc: IBSServiceHealth): IBSProbeResult[] {
    return Array.isArray(svc?.history) ? svc.history : [];
  }

  /**
   * Afirmación operativa estructurada para identificar con claridad cuándo y por qué
   * un servicio/canal IBS está dado de baja, bloqueado en MSGW o en confirmación anti-flapping.
   */
  public getDownAssertion(svc: IBSServiceHealth): IBSDownAssertion {
    if (!this.isServiceEnabled(svc)) {
      return {
        code: 'BAJA_MANUAL',
        label: 'Dado de baja (Deshabilitado)',
        detail: 'El canal fue deshabilitado en ./rules_ibs y no está siendo sondeado.',
        severity: 'disabled',
        isConfirmedDown: true,
      };
    }

    const state = this.normalizeState(svc);
    const cls = (svc?.classification || '').trim() || 'OK';
    const failures = Number(svc?.consecutive_failures || 0);
    const redCycles = Number(svc?.red_cycles || 0);
    const cbOpen = Boolean(svc?.circuit_breaker_open);
    const pending = String(svc?.pending_state || '').toUpperCase();

    if (state === 'RED' && cbOpen) {
      return {
        code: 'BAJA_CB_ABIERTO',
        label: `Baja Confirmada · CB Abierto (${redCycles} ciclos)`,
        detail: `${cls}${svc?.last_error ? ' · ' + svc.last_error : ' · Servicio inalcanzable en capa L4'}`,
        severity: 'critical',
        isConfirmedDown: true,
      };
    }

    if (state === 'RED') {
      return {
        code: 'CAIDO_L4',
        label: `Caído L4 (${failures} fallos)`,
        detail: `${cls}${svc?.last_error ? ' · ' + svc.last_error : ' · Puerto cerrado o timeout TCP'}`,
        severity: 'critical',
        isConfirmedDown: true,
      };
    }

    if (state === 'ORANGE') {
      return {
        code: 'BLOQUEO_MSGW',
        label: `Bloqueo MSGW / L7 (${failures} fallos)`,
        detail: `${cls}${svc?.last_error ? ' · ' + svc.last_error : ' · TCP responde pero el proceso AS400 no contesta L7'}`,
        severity: 'orange',
        isConfirmedDown: true,
      };
    }

    if (pending === 'RED' || pending === 'ORANGE') {
      return {
        code: 'CONFIRMANDO_BAJA',
        label: `Confirmando fallo (${failures} pulso · → ${pending})`,
        detail: `Histéresis anti-flapping activa (${cls}). Esperando confirmación en el siguiente ciclo.`,
        severity: 'warn',
        isConfirmedDown: false,
      };
    }

    if (state === 'YELLOW') {
      return {
        code: 'DEGRADADO_SLA',
        label: `Latencia sobre SLA (${this.getL7Latency(svc)} ms)`,
        detail: `L7 excede SLA Verde (${this.getSlaGreen(svc)} ms) · Clasificación: ${cls}`,
        severity: 'warn',
        isConfirmedDown: false,
      };
    }

    return {
      code: cls || 'OK',
      label: 'Operativo en SLA',
      detail: `L4 ${this.getL4Latency(svc)}ms · L7 ${this.getL7Latency(svc)}ms`,
      severity: 'ok',
      isConfirmedDown: false,
    };
  }

  // =========================================================================
  // MÉTRICAS GLOBALES Y ANALÍTICA DE DOMINIOS (60+ SERVICIOS)
  // =========================================================================

  get engineRunning(): boolean {
    if (this.estadoIBS) {
      return Boolean(this.estadoIBS.activo ?? this.estadoIBS.running);
    }
    return Boolean(this.snapshot?.running ?? this.snapshot?.active ?? true);
  }

  get countTotal(): number {
    return this.services.length;
  }

  get countGreen(): number {
    return this.services.filter((s) => this.normalizeState(s) === 'GREEN').length;
  }

  get countYellow(): number {
    return this.services.filter((s) => this.normalizeState(s) === 'YELLOW').length;
  }

  get countOrange(): number {
    return this.services.filter((s) => this.normalizeState(s) === 'ORANGE').length;
  }

  get countRed(): number {
    return this.services.filter((s) => this.normalizeState(s) === 'RED').length;
  }

  get countDownConfirmed(): number {
    return this.services.filter((s) => this.getDownAssertion(s).isConfirmedDown).length;
  }

  get availabilityGlobalPct(): number {
    if (!this.services.length) return 100;
    const ops = this.countGreen + this.countYellow;
    return Math.round((ops * 1000) / this.services.length) / 10;
  }

  get avgLatencyMs(): number {
    if (!this.services.length) return 0;
    const sum = this.services.reduce((acc, s) => acc + this.getL7Latency(s), 0);
    return Math.round(sum / this.services.length);
  }

  get globalSignalLevel(): IBSSignalLevel {
    const raw = String(this.snapshot?.global_state || '').toUpperCase();
    if (raw === 'RED' || this.countRed > 0) return 'RED';
    if (raw === 'ORANGE' || this.countOrange > 0) return 'ORANGE';
    if (raw === 'YELLOW' || this.countYellow > 0) return 'YELLOW';
    return 'GREEN';
  }

  get globalStatusHeadline(): string {
    if (!this.engineRunning) return 'Motor IBS en Pausa · Sondeo pasivo detenido';
    if (this.countRed > 0) {
      return `Crítico L4 · ${this.countRed} caído(s)${this.countOrange ? ` · ${this.countOrange} MSGW` : ''} · Disponibilidad ${this.availabilityGlobalPct}%`;
    }
    if (this.countOrange > 0) {
      return `Alerta MSGW / L7 · ${this.countOrange} canal(es) bloqueados · Disponibilidad ${this.availabilityGlobalPct}%`;
    }
    if (this.countYellow > 0) {
      return `Advertencia SLA · ${this.countYellow} canal(es) con latencia elevada · Disponibilidad ${this.availabilityGlobalPct}%`;
    }
    return this.countTotal > 0
      ? `Flota Operativa · ${this.countGreen}/${this.countTotal} canales en verde (${this.availabilityGlobalPct}%)`
      : 'Sin canales IBS configurados en ./rules_ibs';
  }

  get unackedAlerts(): IBSAlertEvent[] {
    return (this.activeAlerts || []).filter((a) => !a.acknowledged);
  }

  get domainSummaries(): IBSDomainSummary[] {
    if (Array.isArray(this.snapshot?.domains) && this.snapshot.domains.length > 0) {
      return this.snapshot.domains;
    }
    // Cálculo en cliente si el snapshot no trajo domains
    const map = new Map<string, IBSDomainSummary & { _sum: number; _cnt: number }>();
    const rank = (s: IBSSignalLevel) => (s === 'RED' ? 4 : s === 'ORANGE' ? 3 : s === 'YELLOW' ? 2 : 1);

    this.services.forEach((svc) => {
      const dom = this.getServiceDomain(svc);
      let entry = map.get(dom);
      if (!entry) {
        entry = {
          domain: dom,
          state: 'GREEN',
          total: 0,
          green: 0,
          yellow: 0,
          orange: 0,
          red: 0,
          avg_l7_ms: 0,
          max_l7_ms: 0,
          availability_pct: 100,
          _sum: 0,
          _cnt: 0,
        };
        map.set(dom, entry);
      }
      const st = this.normalizeState(svc);
      entry.total++;
      if (st === 'GREEN') entry.green++;
      else if (st === 'YELLOW') entry.yellow++;
      else if (st === 'ORANGE') entry.orange++;
      else entry.red++;
      if (rank(st) > rank(entry.state as IBSSignalLevel)) entry.state = st;
      const l7 = this.getL7Latency(svc);
      if (l7 > 0) {
        entry._sum += l7;
        entry._cnt++;
        if (l7 > entry.max_l7_ms) entry.max_l7_ms = l7;
      }
    });

    return Array.from(map.values()).map((e) => ({
      domain: e.domain,
      state: e.state,
      total: e.total,
      green: e.green,
      yellow: e.yellow,
      orange: e.orange,
      red: e.red,
      avg_l7_ms: e._cnt > 0 ? Math.round(e._sum / e._cnt) : 0,
      max_l7_ms: e.max_l7_ms,
      availability_pct: e.total > 0 ? Math.round(((e.green + e.yellow) * 1000) / e.total) / 10 : 100,
    }));
  }

  get availableDomains(): string[] {
    return this.domainSummaries.map((d) => d.domain);
  }

  get visibleDomainSummaries(): IBSDomainSummary[] {
    const hidden = new Set((this.profile.widgets?.hiddenDomains || []).map((d) => d.toLowerCase()));
    return this.domainSummaries.filter((d) => !hidden.has(d.domain.toLowerCase()));
  }

  public isDomainVisible(domain: string): boolean {
    const hidden = this.profile.widgets?.hiddenDomains || [];
    return !hidden.some((d) => d.toLowerCase() === domain.toLowerCase());
  }

  public toggleDomainVisibility(domain: string): void {
    const current = [...(this.profile.widgets?.hiddenDomains || [])];
    const idx = current.findIndex((d) => d.toLowerCase() === domain.toLowerCase());
    if (idx >= 0) {
      current.splice(idx, 1);
    } else {
      current.push(domain);
    }
    this.profile.widgets = { ...this.profile.widgets, hiddenDomains: current };
    this.currentPage = 1;
    this.onProfileChanged(false);
  }

  public mostrarTodosLosDominios(): void {
    this.profile.widgets = { ...this.profile.widgets, hiddenDomains: [] };
    this.currentPage = 1;
    this.onProfileChanged(false);
  }

  // --- Gráficas Analíticas Consistentes con la Flota Actual ---
  get donutSegments(): Array<{
    level: IBSSignalLevel;
    label: string;
    count: number;
    pct: number;
    color: string;
    dashArray: string;
    dashOffset: number;
  }> {
    const total = Math.max(this.countTotal, 1);
    const circ = 2 * Math.PI * 42; // r = 42 -> ~263.89
    const items: Array<{ level: IBSSignalLevel; label: string; count: number; color: string }> = [
      { level: 'GREEN', label: 'Verde (SLA)', count: this.countGreen, color: this.profile.colors.green },
      { level: 'YELLOW', label: 'Amarillo (Lento)', count: this.countYellow, color: this.profile.colors.yellow },
      { level: 'ORANGE', label: 'Naranja (MSGW)', count: this.countOrange, color: this.profile.colors.orange },
      { level: 'RED', label: 'Rojo (Caído L4)', count: this.countRed, color: this.profile.colors.red },
    ];

    let accLen = 0;
    return items.map((it) => {
      const ratio = this.countTotal > 0 ? it.count / total : 0;
      const segLen = ratio * circ;
      const offset = -accLen;
      accLen += segLen;
      return {
        ...it,
        pct: Math.round(ratio * 100),
        dashArray: `${segLen.toFixed(2)} ${(circ - segLen).toFixed(2)}`,
        dashOffset: Number(offset.toFixed(2)),
      };
    });
  }

  get domainLatencyChartData(): Array<IBSDomainSummary & { avgPct: number; maxPct: number }> {
    const list = this.visibleDomainSummaries;
    const peak = Math.max(100, ...list.map((d) => Math.max(d.max_l7_ms || 0, d.avg_l7_ms || 0)));
    return [...list]
      .sort((a, b) => (b.red * 100 + b.orange * 50 + b.avg_l7_ms) - (a.red * 100 + a.orange * 50 + a.avg_l7_ms))
      .slice(0, 7)
      .map((d) => ({
        ...d,
        avgPct: Math.min(100, Math.max(4, Math.round(((d.avg_l7_ms || 0) / peak) * 100))),
        maxPct: Math.min(100, Math.max(4, Math.round(((d.max_l7_ms || 0) / peak) * 100))),
      }));
  }

  get topBottleneckServices(): Array<{ svc: IBSServiceHealth; level: IBSSignalLevel; lat: number; pct: number }> {
    const hidden = new Set((this.profile.widgets?.hiddenDomains || []).map((d) => d.toLowerCase()));
    const visible = this.services.filter((s) => !hidden.has(this.getServiceDomain(s).toLowerCase()));
    const sevW = (l: IBSSignalLevel) => (l === 'RED' ? 4 : l === 'ORANGE' ? 3 : l === 'YELLOW' ? 2 : 1);
    const sorted = [...visible]
      .sort((a, b) => {
        const sd = sevW(this.normalizeState(b)) - sevW(this.normalizeState(a));
        if (sd !== 0) return sd;
        return this.getL7Latency(b) - this.getL7Latency(a);
      })
      .slice(0, 6);

    const maxLat = Math.max(100, ...sorted.map((s) => this.getL7Latency(s)));
    return sorted.map((svc) => {
      const lat = this.getL7Latency(svc);
      return {
        svc,
        level: this.normalizeState(svc),
        lat,
        pct: Math.min(100, Math.max(8, Math.round((lat / maxLat) * 100))),
      };
    });
  }

  get availableTags(): string[] {
    const set = new Set<string>();
    this.services.forEach((s) => {
      this.getServiceTags(s).forEach((t) => {
        if (t && t.trim()) set.add(t.trim());
      });
    });
    return Array.from(set).sort();
  }

  get filteredServices(): IBSServiceHealth[] {
    const q = (this.searchTerm || '').toLowerCase().trim();
    const dom = (this.selectedDomainFilter || '').toLowerCase().trim();
    const tag = (this.selectedTagFilter || '').toLowerCase().trim();
    const portQ = (this.portFilter || '').trim();

    const hiddenDomains = new Set((this.profile.widgets?.hiddenDomains || []).map((d) => d.toLowerCase()));
    const onlyInc = Boolean(this.profile.widgets?.onlyIncidents);

    let list = this.services.filter((svc) => {
      const state = this.normalizeState(svc);
      if (hiddenDomains.has(this.getServiceDomain(svc).toLowerCase())) {
        return false;
      }
      if (onlyInc && state === 'GREEN' && this.isServiceEnabled(svc)) {
        return false;
      }
      if (this.statusFilter === 'DOWN_OR_CB') {
        if (!this.getDownAssertion(svc).isConfirmedDown) return false;
      } else if (this.statusFilter !== 'ALL' && state !== this.statusFilter) {
        return false;
      }
      if (dom && this.getServiceDomain(svc).toLowerCase() !== dom) {
        return false;
      }
      if (tag && !this.getServiceTags(svc).some((t) => t.toLowerCase() === tag)) {
        return false;
      }
      if (portQ && !String(this.getServicePort(svc)).includes(portQ)) {
        return false;
      }
      if (q) {
        const hay = `${this.getServiceName(svc)} ${this.getServiceTitle(svc)} ${this.getServiceDomain(svc)} ${this.getServiceAddress(svc)} ${svc.classification || ''} ${this.getServiceTags(svc).join(' ')} ${svc.last_error || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sevWeight = (lvl: IBSSignalLevel) =>
      lvl === 'RED' ? 0 : lvl === 'ORANGE' ? 1 : lvl === 'YELLOW' ? 2 : 3;

    list = [...list].sort((a, b) => {
      if (this.profile.sortBy === 'severity') {
        const diff = sevWeight(this.normalizeState(a)) - sevWeight(this.normalizeState(b));
        if (diff !== 0) return diff;
        return this.getL7Latency(b) - this.getL7Latency(a);
      }
      if (this.profile.sortBy === 'latency') {
        return this.getL7Latency(b) - this.getL7Latency(a);
      }
      if (this.profile.sortBy === 'domain') {
        const d = this.getServiceDomain(a).localeCompare(this.getServiceDomain(b));
        if (d !== 0) return d;
        return this.getServiceName(a).localeCompare(this.getServiceName(b));
      }
      if (this.profile.sortBy === 'port') {
        return this.getServicePort(a) - this.getServicePort(b);
      }
      return this.getServiceName(a).localeCompare(this.getServiceName(b));
    });

    return list;
  }

  get pagedServices(): IBSServiceHealth[] {
    const list = this.filteredServices;
    const maxPage = Math.max(1, Math.ceil(list.length / this.pageSize));
    if (this.currentPage > maxPage) this.currentPage = 1;
    const start = (this.currentPage - 1) * this.pageSize;
    return list.slice(start, start + this.pageSize);
  }

  get pageStart(): number {
    return this.filteredServices.length ? (this.currentPage - 1) * this.pageSize + 1 : 0;
  }

  get pageEnd(): number {
    return Math.min(this.currentPage * this.pageSize, this.filteredServices.length);
  }

  public setPageSize(size: number): void {
    this.pageSize = size;
    this.currentPage = 1;
  }

  public filtrarPorDominio(domain: string): void {
    this.selectedDomainFilter = domain;
    this.currentPage = 1;
    if (this.profile.nocView === 'domains') {
      this.profile.nocView = 'table';
      this.onProfileChanged(false);
    }
  }

  public limpiarFiltrosNoc(): void {
    this.statusFilter = 'ALL';
    this.searchTerm = '';
    this.selectedDomainFilter = '';
    this.selectedTagFilter = '';
    this.portFilter = '';
    this.currentPage = 1;
  }

  get themeStyleVars(): Record<string, string> {
    return {
      '--ibs-green': this.profile.colors.green,
      '--ibs-yellow': this.profile.colors.yellow,
      '--ibs-orange': this.profile.colors.orange,
      '--ibs-red': this.profile.colors.red,
    };
  }

  // =========================================================================
  // SELECCIÓN MÚLTIPLE, ACCIONES MASIVAS E INSPECTOR DE CANAL
  // =========================================================================

  public toggleSelectService(name: string): void {
    if (this.selectedServices.has(name)) {
      this.selectedServices.delete(name);
    } else {
      this.selectedServices.add(name);
    }
  }

  get allVisibleSelected(): boolean {
    const visible = this.pagedServices;
    return visible.length > 0 && visible.every((s) => this.selectedServices.has(this.getServiceName(s)));
  }

  public toggleSelectAllVisible(): void {
    const visible = this.pagedServices;
    if (this.allVisibleSelected) {
      visible.forEach((s) => this.selectedServices.delete(this.getServiceName(s)));
    } else {
      visible.forEach((s) => this.selectedServices.add(this.getServiceName(s)));
    }
  }

  public async sondearSeleccionados(): Promise<void> {
    const targets = Array.from(this.selectedServices);
    if (!targets.length || this.isBulkRunning) return;
    this.isBulkRunning = true;
    let done = 0;
    for (const name of targets) {
      this.bulkProgressText = `Sondeando ${done + 1}/${targets.length}: ${name}`;
      this.cdr.detectChanges();
      await new Promise<void>((resolve) => {
        this.apiService.IBSProbe(name).subscribe({
          next: () => resolve(),
          error: () => resolve(),
        });
      });
      done++;
    }
    this.isBulkRunning = false;
    this.bulkProgressText = '';
    this.selectedServices.clear();
    this.cargarSaludIBS(true);
    this.utilservice.AlertMini('top-end', 'success', `${done} sonda(s) L4/L7 completadas`, 2600);
    this.cdr.detectChanges();
  }

  public async ackMasivo(soloSeleccionados: boolean = false): Promise<void> {
    const candidatos = soloSeleccionados
      ? this.services
          .filter((s) => this.selectedServices.has(this.getServiceName(s)) && this.normalizeState(s) !== 'GREEN' && !this.isServiceAcked(s))
          .map((s) => this.getServiceName(s))
      : this.unackedAlerts.map((a) => a.service);

    const unique = Array.from(new Set(candidatos));
    if (!unique.length || this.isBulkRunning) {
      this.utilservice.AlertMini('top-end', 'info', 'No hay alertas activas pendientes de ACK', 2200);
      return;
    }

    this.isBulkRunning = true;
    let done = 0;
    for (const svcName of unique) {
      this.bulkProgressText = `Reconociendo ${done + 1}/${unique.length}: ${svcName}`;
      this.cdr.detectChanges();
      await new Promise<void>((resolve) => {
        this.apiService.IBSAck(svcName).subscribe({
          next: () => resolve(),
          error: () => resolve(),
        });
      });
      done++;
    }
    this.isBulkRunning = false;
    this.bulkProgressText = '';
    this.selectedServices.clear();
    this.cargarSaludIBS(true);
    this.utilservice.AlertMini('top-end', 'success', `${done} alerta(s) reconocidas (ACK)`, 2600);
    this.cdr.detectChanges();
  }

  public abrirInspectorCanal(svc: IBSServiceHealth): void {
    this.inspectedService = svc;
    if (this.modalInspectTemplate) {
      this.modalService.open(this.modalInspectTemplate, {
        centered: true,
        size: 'lg',
        backdrop: true,
        windowClass: 'fondo-modal ibs-studio-modal',
      });
    }
  }

  public toggleDarDeBajaTarget(svc: IBSServiceHealth): void {
    const name = this.getServiceName(svc);
    const actualmenteActivo = this.isServiceEnabled(svc);
    const accion = actualmenteActivo ? 'dar de baja (deshabilitar)' : 'rehabilitar';

    Swal.fire({
      title: `¿Desea ${accion} "${name}"?`,
      text: actualmenteActivo
        ? 'El canal quedará marcado como enabled: false en targets.json y dejará de generar alertas.'
        : 'El canal volverá a monitorearse activamente en el próximo ciclo.',
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: actualmenteActivo ? 'Sí, dar de baja' : 'Sí, rehabilitar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: actualmenteActivo ? '#c4546b' : '#2d8a5e',
      cancelButtonColor: '#8c85a6',
    }).then((res) => {
      if (!res.isConfirmed) return;
      this.ngZone.run(() => {
        const t = svc.target || {
          name,
          title: this.getServiceTitle(svc),
          domain: this.getServiceDomain(svc),
          host: this.getServiceHost(svc),
          port: this.getServicePort(svc),
          tls: this.isServiceTls(svc),
          sla_green_ms: this.getSlaGreen(svc),
          sla_yellow_ms: this.getSlaYellow(svc),
          tags: this.getServiceTags(svc),
        };
        const updated: IBSTargetConfig = { ...t, enabled: !actualmenteActivo };
        this.apiService.IBSRulesAddTarget(this.selectedRuleFile || 'targets.json', { target: updated }).subscribe({
          next: () => {
            this.registrarEvento(
              'INFO',
              name,
              actualmenteActivo ? 'Canal dado de baja (enabled=false)' : 'Canal rehabilitado (enabled=true)',
              'RULES',
            );
            this.utilservice.AlertMini(
              'top-end',
              'success',
              actualmenteActivo ? `${name} dado de baja en caliente` : `${name} rehabilitado en caliente`,
              2500,
            );
            this.modalService.dismissAll();
            this.cargarSaludIBS(true);
            this.cargarListaReglas(false);
          },
          error: (err) => {
            this.utilservice.AlertMini('top-end', 'error', err?.error?.error || 'Error actualizando canal', 3200);
          },
        });
      });
    });
  }

  // =========================================================================
  // TELEMETRÍA EN VIVO: HEALTH + SSE + WEBSOCKET SANDRA + POLLING
  // =========================================================================

  public cargarSaludIBS(silent: boolean = false): void {
    if (!silent) this.isLoadingHealth = true;
    this.apiService
      .IBSHealth()
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (snap) => {
          this.isLoadingHealth = false;
          this.aplicarSnapshot(snap, silent ? 'POLLING' : 'ENGINE');
        },
        error: (err) => {
          this.isLoadingHealth = false;
          if (!silent) {
            this.utilservice.AlertMini(
              'top-end',
              'warning',
              'No se pudo obtener /v1/api/ibs/health. Verifique conectividad con Sandra.',
              3500,
            );
          }
          console.error('IBSHealth error:', err);
          this.cdr.detectChanges();
        },
      });
  }

  private aplicarSnapshot(snap: IBSHealthSnapshot, source: IBSLiveEvent['source']): void {
    if (!snap) return;
    this.snapshot = snap;
    this.activeAlerts = Array.isArray(snap.active_alerts) ? snap.active_alerts : [];

    const rawList: IBSServiceHealth[] = Array.isArray(snap.services)
      ? snap.services
      : Array.isArray(snap.targets)
        ? snap.targets
        : Array.isArray(snap.items)
          ? snap.items
          : [];

    this.evaluarTransicionesYSonido(rawList, source);
    this.services = rawList;
    this.lastSyncAt = new Date().toLocaleTimeString();

    if (this.inspectedService) {
      const targetName = this.getServiceName(this.inspectedService).toLowerCase();
      const refreshed = this.services.find((s) => this.getServiceName(s).toLowerCase() === targetName);
      if (refreshed) this.inspectedService = refreshed;
    }

    this.cdr.detectChanges();
  }

  private evaluarTransicionesYSonido(
    nuevos: IBSServiceHealth[],
    source: IBSLiveEvent['source'],
  ): void {
    const isInitial = this._prevStates.size === 0;
    let highestAlert: IBSSignalLevel | null = null;
    const priority = (lvl: IBSSignalLevel) =>
      lvl === 'RED' ? 4 : lvl === 'ORANGE' ? 3 : lvl === 'YELLOW' ? 2 : 1;

    nuevos.forEach((svc) => {
      const name = this.getServiceName(svc);
      const curr = this.normalizeState(svc);
      const prev = this._prevStates.get(name);
      const acked = this.isServiceAcked(svc);

      if (!isInitial && prev && prev !== curr) {
        this.registrarEvento(
          curr,
          name,
          `Transición: ${prev} → ${curr} (${this.getL7Latency(svc)} ms · ${svc.classification || 'OK'})`,
          source,
        );
        if (!acked) {
          const shouldRing =
            (curr === 'RED' && this.profile.sound.alertOnRed) ||
            (curr === 'ORANGE' && this.profile.sound.alertOnOrange) ||
            (curr === 'YELLOW' && this.profile.sound.alertOnYellow) ||
            (curr === 'GREEN' && this.profile.sound.alertOnGreen);
          if (shouldRing && (!highestAlert || priority(curr) > priority(highestAlert))) {
            highestAlert = curr;
          }
        }
      }
      this._prevStates.set(name, curr);
    });

    if (highestAlert && this.profile.sound.enabled) {
      this.audioService.playAlert(
        highestAlert,
        this.profile.sound.volume / 100,
        this.profile.sound.pack,
      );
    }
  }

  private procesarEventoAlerta(ev: IBSAlertEvent, source: 'SSE' | 'WS'): void {
    if (!ev || !ev.service) return;
    const lvl = (String(ev.to_state || 'RED').toUpperCase() as IBSSignalLevel);
    this.registrarEvento(lvl, ev.service, ev.message || `${ev.from_state} → ${ev.to_state}`, source);
    if (ev.play_sound && !ev.acknowledged && this.profile.sound.enabled) {
      const allow =
        (lvl === 'RED' && this.profile.sound.alertOnRed) ||
        (lvl === 'ORANGE' && this.profile.sound.alertOnOrange) ||
        (lvl === 'YELLOW' && this.profile.sound.alertOnYellow) ||
        (lvl === 'GREEN' && this.profile.sound.alertOnGreen);
      if (allow) {
        this.audioService.playAlert(lvl, this.profile.sound.volume / 100, this.profile.sound.pack);
      }
    }
  }

  private iniciarCanalEnVivo(): void {
    this.detenerCanalEnVivo();
    this.conectarSSEAutenticado();

    const ms = Math.max(3, Number(this.profile.pollIntervalSec || 5)) * 1000;
    this._pollTimer = setInterval(() => {
      if (this.liveChannel !== 'SSE') {
        this.cargarSaludIBS(true);
      }
    }, ms);
  }

  private detenerCanalEnVivo(): void {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
    if (this._sseAbort) {
      this._sseAbort.abort();
      this._sseAbort = null;
    }
  }

  private async conectarSSEAutenticado(): Promise<void> {
    const token = sessionStorage.getItem('token') || '';
    const url = this.apiService.IBSStreamUrl();
    if (!url || typeof fetch === 'undefined') {
      this.liveChannel = 'POLLING';
      return;
    }

    this._sseAbort = new AbortController();
    try {
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          Authorization: 'Bearer ' + token,
        },
        signal: this._sseAbort.signal,
      });

      if (!resp.ok || !resp.body) {
        this.liveChannel = 'POLLING';
        return;
      }

      this.ngZone.run(() => {
        this.liveChannel = 'SSE';
        this.registrarEvento('INFO', 'Canal SSE', 'Stream en tiempo real conectado (/ibs/stream)', 'SSE');
        this.cdr.detectChanges();
      });

      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const chunk of parts) {
          const lines = chunk.split('\n');
          const eventLine = lines.find((l) => l.startsWith('event:'));
          const eventName = eventLine ? eventLine.slice(6).trim() : 'snapshot';
          const dataLine = lines
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim())
            .join('');
          if (!dataLine) continue;
          try {
            const parsed = JSON.parse(dataLine);
            this.ngZone.run(() => {
              if (eventName === 'alert') {
                this.procesarEventoAlerta(parsed, 'SSE');
              } else if (eventName === 'ack') {
                this.registrarEvento('INFO', parsed?.service || 'IBS', `ACK por ${parsed?.acknowledged_by || 'operador'}`, 'ACK');
              } else if (parsed?.services || parsed?.targets || parsed?.items) {
                this.aplicarSnapshot(parsed, 'SSE');
              }
            });
          } catch {
            // ignorar keepalive
          }
        }
      }
    } catch {
      this.ngZone.run(() => {
        if (this.liveChannel === 'SSE') {
          this.liveChannel = 'POLLING';
          this.cdr.detectChanges();
        }
      });
    }
  }

  private suscribirWebSocketIBS(): void {
    this._wsSub = this.mensajeService.progreso$
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe((msg: any) => {
        if (!msg || msg.from !== 'ibs-monitor') return;
        this.ngZone.run(() => {
          const payload = msg.message;
          if (msg.type === 'ibs_alert' && payload) {
            this.procesarEventoAlerta(payload, 'WS');
          } else if (msg.type === 'ibs_ack' && payload) {
            this.registrarEvento('INFO', payload?.service || 'IBS', `ACK por ${payload?.acknowledged_by || 'operador'}`, 'ACK');
          } else if (payload && (payload.services || payload.targets || payload.items)) {
            this.aplicarSnapshot(payload, 'WS');
          }
        });
      });
  }

  private registrarEvento(
    level: IBSLiveEvent['level'],
    service: string,
    message: string,
    source: IBSLiveEvent['source'],
  ): void {
    this.liveEvents = [
      {
        timestamp: new Date().toLocaleTimeString(),
        level,
        service,
        message,
        source,
      },
      ...this.liveEvents,
    ].slice(0, 80);
  }

  // =========================================================================
  // OPERACIONES DEL MOTOR IBS (ESTADO, TOGGLE, RELOAD, PROBE, ACK)
  // =========================================================================

  public cargarEstadoIBS(): void {
    this.apiService
      .IBSEstado()
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (est) => {
          this.estadoIBS = est;
          this.cdr.detectChanges();
        },
        error: () => {},
      });
  }

  public toggleMotorIBS(activo?: boolean): void {
    const deseado = activo !== undefined ? activo : !this.engineRunning;
    this.isEngineBusy = true;
    this.apiService.IBSToggle(deseado, this.persistirAutoStart).subscribe({
      next: (res) => {
        this.isEngineBusy = false;
        const isOn = Boolean(res?.activo ?? res?.running ?? deseado);
        this.estadoIBS = {
          activo: isOn,
          running: isOn,
          auto_start: res?.persistido ? isOn : (this.estadoIBS?.auto_start ?? false),
          interval_ms: this.estadoIBS?.interval_ms ?? 5000,
          global_state: this.estadoIBS?.global_state ?? this.globalSignalLevel,
          total_services: this.countTotal,
        };
        if (res?.snapshot) {
          this.aplicarSnapshot(res.snapshot, 'ENGINE');
        } else {
          this.cargarSaludIBS(true);
        }
        if (res?.persistido) {
          this.cargarListaReglas(false);
        }
        this.registrarEvento(
          isOn ? 'GREEN' : 'YELLOW',
          'Motor IBS',
          `${res?.message || (isOn ? 'Monitor encendido' : 'Monitor apagado')}${res?.persistido ? ' (persistido en targets.json)' : ''}`,
          'ENGINE',
        );
        this.utilservice.AlertMini(
          'top-end',
          isOn ? 'success' : 'info',
          res?.message || (isOn ? 'Monitor IBS encendido en caliente' : 'Monitor IBS apagado en caliente'),
          2600,
        );
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isEngineBusy = false;
        this.utilservice.AlertMini(
          'top-end',
          'error',
          err?.error?.error || 'Error cambiando estado del monitor IBS',
          3500,
        );
        this.cdr.detectChanges();
      },
    });
  }

  public recargarEnCaliente(): void {
    this.isReloading = true;
    this.apiService.IBSReload().subscribe({
      next: (res) => {
        this.isReloading = false;
        this.registrarEvento(
          'INFO',
          'rules_ibs',
          res?.message || `Recarga en caliente (${res?.total_targets ?? 0} targets)`,
          'RULES',
        );
        this.utilservice.AlertMini('top-end', 'success', res?.message || 'Configuración IBS recargada en caliente', 2800);
        this.cargarEstadoIBS();
        this.cargarSaludIBS(true);
        this.cargarListaReglas(false);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isReloading = false;
        this.utilservice.AlertMini('top-end', 'error', err?.error?.error || 'Error en recarga caliente', 3500);
        this.cdr.detectChanges();
      },
    });
  }

  public ejecutarSonda(serviceName: string): void {
    if (!serviceName || this.probingServices.has(serviceName)) return;
    this.probingServices.add(serviceName);
    this.cdr.detectChanges();

    this.apiService.IBSProbe(serviceName).subscribe({
      next: (res: any) => {
        this.probingServices.delete(serviceName);
        const lvl = String(res?.raw_state || res?.state || 'GREEN').toUpperCase() as IBSSignalLevel;
        const lat = Math.round(Number(res?.l7_latency_ms ?? res?.l4_latency_ms ?? 0));
        this.registrarEvento(
          lvl,
          serviceName,
          `Sonda L4/L7 · ${lvl} (${lat} ms · ${res?.classification || 'OK'})`,
          'PROBE',
        );
        this.utilservice.AlertMini(
          'top-end',
          lvl === 'GREEN' ? 'success' : lvl === 'YELLOW' ? 'warning' : 'error',
          `Sonda ${serviceName}: ${lvl} (${lat} ms)`,
          2500,
        );
        this.cargarSaludIBS(true);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.probingServices.delete(serviceName);
        this.utilservice.AlertMini('top-end', 'error', err?.error?.error || `Error sondeando ${serviceName}`, 3200);
        this.cdr.detectChanges();
      },
    });
  }

  public reconocerAlerta(serviceName: string): void {
    if (!serviceName || this.ackingServices.has(serviceName)) return;
    this.ackingServices.add(serviceName);
    this.cdr.detectChanges();

    this.apiService.IBSAck(serviceName).subscribe({
      next: () => {
        this.ackingServices.delete(serviceName);
        this.registrarEvento('INFO', serviceName, 'Alerta reconocida y silenciada (ACK)', 'ACK');
        this.utilservice.AlertMini('top-end', 'success', `Alerta de ${serviceName} reconocida (ACK)`, 2400);
        this.cargarSaludIBS(true);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.ackingServices.delete(serviceName);
        this.utilservice.AlertMini('top-end', 'error', err?.error?.error || `Error enviando ACK a ${serviceName}`, 3200);
        this.cdr.detectChanges();
      },
    });
  }

  public abrirNocEmbebido(): void {
    window.open(this.apiService.IBSNocUrl(), '_blank', 'noopener');
  }

  public toggleFullscreen(): void {
    const el = this.monitorRoot?.nativeElement || document.documentElement;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }

  // =========================================================================
  // CRUD EN CALIENTE DE ./rules_ibs/* (CON TITLE Y DOMAIN)
  // =========================================================================

  public cargarListaReglas(selectFirstIfEmpty: boolean = true): void {
    this.isLoadingRulesList = true;
    this.apiService.IBSRulesList(this.ruleSearchTerm, 20).subscribe({
      next: (res) => {
        this.isLoadingRulesList = false;
        this.rulesListResponse = res;
        this.ruleFiles = res?.archivos || [];

        if (this.ruleFiles.length > 0) {
          const exists = this.ruleFiles.some((f) => f.nombre === this.selectedRuleFile);
          if (!exists && selectFirstIfEmpty) {
            this.selectedRuleFile = this.ruleFiles[0].nombre;
          }
          if (this.selectedRuleFile) {
            this.leerArchivoRegla(this.selectedRuleFile);
          }
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.isLoadingRulesList = false;
        this.cdr.detectChanges();
      },
    });
  }

  public leerArchivoRegla(archivo: string): void {
    if (!archivo) return;
    this.selectedRuleFile = archivo;
    this.isLoadingRuleRead = true;
    this.isDirtyJson = false;

    this.apiService.IBSRulesRead(archivo).subscribe({
      next: (res) => {
        this.isLoadingRuleRead = false;
        this.activeRuleRead = res;
        const cfg = res?.config || { targets: [] };
        this.visualConfig = {
          auto_start: cfg.auto_start !== false,
          interval_ms: Number(cfg.interval_ms || 5000),
          ws_broadcast_enabled: cfg.ws_broadcast_enabled !== false,
        };
        try {
          this.ruleJsonText = JSON.stringify(JSON.parse(res.contenido), null, 2);
        } catch {
          this.ruleJsonText = res?.contenido || JSON.stringify(cfg, null, 2);
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingRuleRead = false;
        this.utilservice.AlertMini('top-end', 'error', err?.error?.error || `No se pudo leer ${archivo}`, 3200);
        this.cdr.detectChanges();
      },
    });
  }

  get ruleDomains(): string[] {
    const set = new Set<string>();
    (this.activeRuleRead?.targets || []).forEach((t) => {
      set.add((t.domain || '').trim() || 'General');
    });
    return Array.from(set).sort();
  }

  get filteredRuleTargets(): IBSTargetConfig[] {
    const list = this.activeRuleRead?.targets || [];
    const q = (this.ruleTargetSearch || '').toLowerCase().trim();
    const dom = (this.ruleDomainFilter || '').toLowerCase().trim();
    return list.filter((t) => {
      if (dom && ((t.domain || 'General').trim().toLowerCase() !== dom)) return false;
      if (!q) return true;
      const hay = `${t.name} ${t.title || ''} ${t.domain || ''} ${t.host}:${t.port} ${(t.tags || []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }

  public formatearRuleJson(): void {
    try {
      const parsed = JSON.parse(this.ruleJsonText);
      this.ruleJsonText = JSON.stringify(parsed, null, 2);
      this.utilservice.AlertMini('top-end', 'info', 'JSON formateado correctamente', 1800);
    } catch (e: any) {
      this.utilservice.AlertMini('top-end', 'error', `JSON inválido: ${e?.message || 'Revise la sintaxis'}`, 3500);
    }
  }

  public guardarParametrosVisuales(): void {
    if (!this.selectedRuleFile || !this.activeRuleRead) return;
    const cfg: IBSConfig = {
      ...(this.activeRuleRead.config || { targets: [] }),
      auto_start: this.visualConfig.auto_start,
      interval_ms: Math.max(1000, Number(this.visualConfig.interval_ms || 5000)),
      ws_broadcast_enabled: this.visualConfig.ws_broadcast_enabled,
      targets: this.activeRuleRead.config?.targets || this.activeRuleRead.targets || [],
    };
    this.persistirArchivoRegla(this.selectedRuleFile, cfg);
  }

  public guardarRuleJson(): void {
    if (!this.selectedRuleFile) return;
    try {
      JSON.parse(this.ruleJsonText);
    } catch (e: any) {
      this.utilservice.AlertMini('top-end', 'error', `JSON inválido: ${e?.message || 'Revise la sintaxis'}`, 3500);
      return;
    }
    this.persistirArchivoRegla(this.selectedRuleFile, { contenido: this.ruleJsonText });
  }

  private persistirArchivoRegla(archivo: string, payload: { contenido: string } | IBSConfig): void {
    this.isSavingRule = true;
    this.apiService.IBSRulesEdit(archivo, payload).subscribe({
      next: (res) => {
        this.isSavingRule = false;
        this.isDirtyJson = false;
        this.registrarEvento('INFO', archivo, res?.message || 'Archivo guardado y recargado en caliente', 'RULES');
        this.utilservice.AlertMini('top-end', 'success', res?.message || `${archivo} actualizado en caliente`, 2600);
        this.leerArchivoRegla(archivo);
        this.cargarListaReglas(false);
        this.cargarSaludIBS(true);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isSavingRule = false;
        this.utilservice.AlertMini('top-end', 'error', err?.error?.error || 'Error guardando archivo IBS', 3800);
        this.cdr.detectChanges();
      },
    });
  }

  public abrirModalNuevoArchivo(): void {
    this.newFileName = '';
    this.newFileIntervalMs = 5000;
    this.newFileAutoStart = true;
    this.newFileWsBroadcast = true;
    if (this.modalNewFileTemplate) {
      this.modalService.open(this.modalNewFileTemplate, {
        centered: true,
        size: 'md',
        backdrop: 'static',
        windowClass: 'fondo-modal ibs-studio-modal',
      });
    }
  }

  public crearNuevoArchivoRegla(): void {
    let clean = (this.newFileName || '').trim();
    if (!clean) {
      this.utilservice.AlertMini('top-end', 'warning', 'Indique un nombre de archivo .json', 2500);
      return;
    }
    if (!clean.toLowerCase().endsWith('.json')) {
      clean += '.json';
    }
    const cfg: IBSConfig = {
      auto_start: this.newFileAutoStart,
      interval_ms: Math.max(1000, Number(this.newFileIntervalMs || 5000)),
      ws_broadcast_enabled: this.newFileWsBroadcast,
      targets: [],
    };
    this.isCreatingFile = true;
    this.apiService.IBSRulesEdit(clean, cfg).subscribe({
      next: (res) => {
        this.isCreatingFile = false;
        this.modalService.dismissAll();
        this.selectedRuleFile = clean;
        this.utilservice.AlertMini('top-end', 'success', res?.message || `Archivo ${clean} creado`, 2600);
        this.cargarListaReglas(false);
        this.leerArchivoRegla(clean);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isCreatingFile = false;
        this.utilservice.AlertMini('top-end', 'error', err?.error?.error || 'No se pudo crear el archivo', 3500);
        this.cdr.detectChanges();
      },
    });
  }

  public eliminarArchivoRegla(archivo: string, event?: Event): void {
    event?.stopPropagation();
    if (archivo.toLowerCase() === 'targets.json') {
      this.utilservice.AlertMini('top-end', 'warning', 'targets.json es el archivo base protegido', 2800);
      return;
    }
    Swal.fire({
      title: `¿Eliminar ${archivo}?`,
      text: 'Se eliminará el archivo de ./rules_ibs/ y el monitor se recargará en caliente.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#c4546b',
      cancelButtonColor: '#8c85a6',
    }).then((result) => {
      if (!result.isConfirmed) return;
      this.ngZone.run(() => {
        this.apiService.IBSRulesDeleteFile(archivo).subscribe({
          next: (res) => {
            this.utilservice.AlertMini('top-end', 'success', res?.message || `${archivo} eliminado`, 2500);
            if (this.selectedRuleFile === archivo) {
              this.selectedRuleFile = 'targets.json';
            }
            this.cargarListaReglas(true);
            this.cargarSaludIBS(true);
          },
          error: (err) => {
            this.utilservice.AlertMini('top-end', 'error', err?.error?.error || 'Error eliminando archivo', 3200);
          },
        });
      });
    });
  }

  // --- CRUD de Targets (incluyendo title y domain) ---

  private crearTargetVacio(): IBSTargetConfig {
    return {
      name: '',
      title: '',
      domain: 'Core Bancario',
      host: '',
      port: 8471,
      tls: false,
      sla_green_ms: 300,
      sla_yellow_ms: 1000,
      l4_timeout_ms: 2000,
      l7_timeout_ms: 4000,
      enabled: true,
      tags: ['AS400', 'IBS'],
    };
  }

  public abrirModalCrearTarget(archivo?: string): void {
    this.isEditingTarget = false;
    this.modalTargetArchivo = archivo || this.selectedRuleFile || 'targets.json';
    this.targetForm = this.crearTargetVacio();
    this.targetTagsText = 'AS400, IBS';
    this.openTargetModal();
  }

  public abrirModalEditarTarget(target: IBSTargetConfig | IBSServiceHealth, archivo?: string): void {
    this.isEditingTarget = true;
    this.modalTargetArchivo = archivo || this.selectedRuleFile || 'targets.json';
    const rawTarget: any = (target as IBSServiceHealth)?.target || target;
    const existing = (this.activeRuleRead?.targets || []).find(
      (t) => t.name.toLowerCase() === (rawTarget?.name || '').toLowerCase(),
    );
    const src: any = existing || rawTarget;
    this.targetForm = {
      name: src.name || src.service || '',
      title: src.title || '',
      domain: src.domain || 'General',
      host: src.host || '',
      port: Number(src.port || 8471),
      tls: Boolean(src.tls),
      sla_green_ms: Number(src.sla_green_ms || 300),
      sla_yellow_ms: Number(src.sla_yellow_ms || 1000),
      l4_timeout_ms: Number(src.l4_timeout_ms || 2000),
      l7_timeout_ms: Number(src.l7_timeout_ms || 4000),
      enabled: src.enabled !== false,
      tags: Array.isArray(src.tags) ? [...src.tags] : [],
    };
    this.targetTagsText = (this.targetForm.tags || []).join(', ');
    this.openTargetModal();
  }

  private openTargetModal(): void {
    if (this.modalTargetTemplate) {
      this.modalService.open(this.modalTargetTemplate, {
        centered: true,
        size: 'lg',
        backdrop: 'static',
        windowClass: 'fondo-modal ibs-studio-modal',
      });
    }
  }

  public guardarTargetModal(): void {
    if (!this.targetForm.name?.trim() || !this.targetForm.host?.trim() || !this.targetForm.port) {
      this.utilservice.AlertMini('top-end', 'warning', 'Código de Canal, Host y Puerto son obligatorios', 2600);
      return;
    }

    const tags = (this.targetTagsText || '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const payload: IBSTargetConfig = {
      name: this.targetForm.name.trim(),
      title: (this.targetForm.title || '').trim(),
      domain: (this.targetForm.domain || 'General').trim(),
      host: this.targetForm.host.trim(),
      port: Number(this.targetForm.port),
      tls: Boolean(this.targetForm.tls),
      sla_green_ms: Number(this.targetForm.sla_green_ms || 300),
      sla_yellow_ms: Number(this.targetForm.sla_yellow_ms || 1000),
      l4_timeout_ms: Number(this.targetForm.l4_timeout_ms || 2000),
      l7_timeout_ms: Number(this.targetForm.l7_timeout_ms || 4000),
      enabled: this.targetForm.enabled !== false,
      tags,
    };

    this.isSavingTarget = true;
    this.apiService.IBSRulesAddTarget(this.modalTargetArchivo, { target: payload }).subscribe({
      next: (res) => {
        this.isSavingTarget = false;
        this.modalService.dismissAll();
        this.registrarEvento('INFO', payload.name, `Target guardado en ${this.modalTargetArchivo}`, 'RULES');
        this.utilservice.AlertMini('top-end', 'success', res?.message || `Target ${payload.name} guardado`, 2500);
        this.leerArchivoRegla(this.modalTargetArchivo);
        this.cargarListaReglas(false);
        this.cargarSaludIBS(true);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isSavingTarget = false;
        this.utilservice.AlertMini('top-end', 'error', err?.error?.error || 'Error guardando target IBS', 3500);
        this.cdr.detectChanges();
      },
    });
  }

  public eliminarTarget(targetName: string): void {
    if (!targetName || !this.selectedRuleFile) return;
    Swal.fire({
      title: `¿Eliminar canal "${targetName}"?`,
      text: `Se removerá de ${this.selectedRuleFile} y se recargará el monitor en caliente.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#c4546b',
      cancelButtonColor: '#8c85a6',
    }).then((result) => {
      if (!result.isConfirmed) return;
      this.ngZone.run(() => {
        this.apiService.IBSRulesDeleteTarget(this.selectedRuleFile, { name: targetName }).subscribe({
          next: (res) => {
            this.registrarEvento('INFO', targetName, `Canal eliminado de ${this.selectedRuleFile}`, 'RULES');
            this.utilservice.AlertMini('top-end', 'success', res?.message || `Canal ${targetName} eliminado`, 2500);
            this.leerArchivoRegla(this.selectedRuleFile);
            this.cargarListaReglas(false);
            this.cargarSaludIBS(true);
          },
          error: (err) => {
            this.utilservice.AlertMini('top-end', 'error', err?.error?.error || 'Error eliminando canal', 3200);
          },
        });
      });
    });
  }

  // =========================================================================
  // CONFIGURACIÓN COMPARTIDA, HEREDADA, TEMAS Y SONIDOS
  // =========================================================================

  private cloneProfile(p: IBSDashboardProfile): IBSDashboardProfile {
    return JSON.parse(JSON.stringify(p));
  }

  private cargarPerfilesYHerencia(): void {
    try {
      const savedBase = localStorage.getItem(STORAGE_KEY_BASE);
      if (savedBase) {
        this.baseProfile = this.mergeProfile(DEFAULT_BASE_PROFILE, JSON.parse(savedBase));
      }
    } catch {
      this.baseProfile = this.cloneProfile(DEFAULT_BASE_PROFILE);
    }

    const sharedParam = this.route.snapshot.queryParamMap.get('ibs_cfg');
    if (sharedParam) {
      try {
        const decoded = JSON.parse(decodeURIComponent(escape(atob(sharedParam))));
        this.profile = this.mergeProfile(this.baseProfile, decoded);
        this.profile.inheritedFrom = `Enlace Compartido (${decoded.profileName || 'NOC'})`;
        this.inheritanceSource = 'shared-url';
        this.guardarPerfilActivoLocal(false);
        this.aplicarTemaGlobalSistema(this.profile.theme);
        return;
      } catch {
        // continuar con local
      }
    }

    try {
      const savedActive = localStorage.getItem(STORAGE_KEY_ACTIVE);
      if (savedActive) {
        this.profile = this.mergeProfile(this.baseProfile, JSON.parse(savedActive));
        this.inheritanceSource = 'custom';
        this.aplicarTemaGlobalSistema(this.profile.theme);
        return;
      }
    } catch {
      // usar base
    }

    this.profile = this.cloneProfile(this.baseProfile);
    this.inheritanceSource = 'inherited-base';
    this.aplicarTemaGlobalSistema(this.profile.theme);
  }

  private mergeProfile(base: IBSDashboardProfile, partial: any): IBSDashboardProfile {
    return {
      ...base,
      ...(partial || {}),
      widgets: { ...base.widgets, ...(partial?.widgets || {}) },
      colors: { ...base.colors, ...(partial?.colors || {}) },
      sound: { ...base.sound, ...(partial?.sound || {}) },
    };
  }

  public onProfileChanged(restartPolling: boolean = false): void {
    this.inheritanceSource = 'custom';
    this.aplicarTemaGlobalSistema(this.profile.theme);
    this.guardarPerfilActivoLocal(false);
    if (restartPolling) {
      this.iniciarCanalEnVivo();
    }
    this.cdr.detectChanges();
  }

  public guardarPerfilActivoLocal(notify: boolean = true): void {
    try {
      localStorage.setItem(STORAGE_KEY_ACTIVE, JSON.stringify(this.profile));
      if (notify) {
        this.utilservice.AlertMini('top-end', 'success', 'Configuración del monitor guardada', 2000);
      }
    } catch {}
  }

  public guardarComoPerfilBaseHeredable(): void {
    this.baseProfile = this.cloneProfile(this.profile);
    this.baseProfile.inheritedFrom = 'Perfil Base Compartido Local';
    this.profile.inheritedFrom = 'Perfil Base Compartido Local';
    this.inheritanceSource = 'inherited-base';
    try {
      localStorage.setItem(STORAGE_KEY_BASE, JSON.stringify(this.baseProfile));
      localStorage.setItem(STORAGE_KEY_ACTIVE, JSON.stringify(this.profile));
      this.utilservice.AlertMini('top-end', 'success', 'Perfil fijado como Base Heredable', 2800);
    } catch {}
  }

  public restaurarHerenciaBase(): void {
    this.profile = this.cloneProfile(this.baseProfile);
    this.inheritanceSource = 'inherited-base';
    this.aplicarTemaGlobalSistema(this.profile.theme);
    localStorage.removeItem(STORAGE_KEY_ACTIVE);
    this.iniciarCanalEnVivo();
    this.utilservice.AlertMini('top-end', 'info', 'Configuración restaurada desde el Perfil Base', 2500);
    this.cdr.detectChanges();
  }

  public restaurarColoresSemaforo(): void {
    this.profile.colors = { ...DEFAULT_BASE_PROFILE.colors };
    this.onProfileChanged(false);
  }

  public copiarEnlaceCompartible(): void {
    try {
      const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(this.profile))));
      const baseUrl = window.location.origin + window.location.pathname;
      const hashPath = window.location.hash ? window.location.hash.split('?')[0] : '';
      const shareUrl = hashPath
        ? `${baseUrl}${hashPath}?ibs_cfg=${encodeURIComponent(encoded)}`
        : `${baseUrl}?ibs_cfg=${encodeURIComponent(encoded)}`;
      navigator.clipboard.writeText(shareUrl).then(() => {
        this.utilservice.AlertMini(
          'top-end',
          'success',
          'Enlace compartible copiado. Quien lo abra heredará este panel NOC.',
          3200,
        );
      });
    } catch {
      this.utilservice.AlertMini('top-end', 'error', 'No se pudo generar el enlace compartible', 2500);
    }
  }

  public exportarPerfilJson(): void {
    const content = JSON.stringify(this.profile, null, 2);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ibs_noc_profile_${Date.now()}.json`;
    link.click();
    window.URL.revokeObjectURL(url);
  }

  public importarPerfilJson(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || '{}'));
        this.profile = this.mergeProfile(this.baseProfile, parsed);
        this.profile.inheritedFrom = `Importado (${file.name})`;
        this.onProfileChanged(true);
        this.utilservice.AlertMini('top-end', 'success', `Perfil "${file.name}" importado`, 2600);
      } catch {
        this.utilservice.AlertMini('top-end', 'error', 'El archivo JSON del perfil no es válido', 3000);
      } finally {
        input.value = '';
      }
    };
    reader.readAsText(file);
  }

  public probarSonido(level: IBSSignalLevel): void {
    this.audioService.playAlert(level, this.profile.sound.volume / 100, this.profile.sound.pack);
  }

  public descargarSonido(level: IBSSignalLevel): void {
    this.audioService.downloadAlertWav(level, this.profile.sound.pack, this.profile.sound.volume / 100);
    const label =
      level === 'GREEN' ? 'Verde' : level === 'YELLOW' ? 'Amarillo' : level === 'ORANGE' ? 'Naranja MSGW' : 'Rojo Crítico';
    this.utilservice.AlertMini('top-end', 'success', `Descargando tono WAV (${label})`, 2200);
  }

  public toggleMuteGlobal(): void {
    this.profile.sound.enabled = !this.profile.sound.enabled;
    this.onProfileChanged(false);
  }
}
