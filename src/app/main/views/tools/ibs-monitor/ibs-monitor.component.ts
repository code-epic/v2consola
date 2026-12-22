import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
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
import 'app/shared/codemirror-setup';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData } from 'chart.js';
import { SandraSkeletonComponent } from 'app/shared/components/sandra-skeleton/sandra-skeleton.component';
import { Subject, Subscription, forkJoin, of } from 'rxjs';
import { catchError, takeUntil } from 'rxjs/operators';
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
export type IBSNocViewMode = 'nodes' | 'domains' | 'wall' | 'heartbeat' | 'cards' | 'table';
export type IBSStatusFilter = 'ALL' | 'GREEN' | 'YELLOW' | 'ORANGE' | 'RED' | 'DOWN_OR_CB';

export interface IBSNetworkInferenceItem {
  code: 'HOST_DOWN' | 'MSGW_CONGESTION' | 'NET_L4_LATENCY' | 'APP_L7_BOTTLENECK' | 'ALL_CLEAR';
  severity: 'critical' | 'orange' | 'warn' | 'ok';
  title: string;
  detail: string;
  affectedCount: number;
  host?: string;
}

export interface IBSNetworkNodeGroup {
  host: string;
  state: IBSSignalLevel;
  totalPorts: number;
  green: number;
  yellow: number;
  orange: number;
  red: number;
  avgL4Ms: number;
  avgL7Ms: number;
  availabilityPct: number;
  inferenceTag: string;
  services: IBSServiceHealth[];
}

export interface IBSDownAssertion {
  code: string;
  label: string;
  detail: string;
  severity: 'ok' | 'warn' | 'orange' | 'critical' | 'disabled';
  isConfirmedDown: boolean;
}

export interface IBSWidgetConfig {
  showInference: boolean;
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
    showInference: true,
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
    BaseChartDirective,
    SandraSkeletonComponent,
    CoreDirectivesModule,
    ContentHeaderComponent,
  ],
})
export class IbsMonitorComponent implements OnInit, OnDestroy {
  @ViewChild('monitorRoot') monitorRoot?: ElementRef<HTMLElement>;
  @ViewChild('modalTargetTemplate') modalTargetTemplate?: TemplateRef<any>;
  @ViewChild('modalNewFileTemplate') modalNewFileTemplate?: TemplateRef<any>;
  @ViewChild('modalInspectTemplate') modalInspectTemplate?: TemplateRef<any>;
  @ViewChild('modalHistoryPurgeTemplate') modalHistoryPurgeTemplate?: TemplateRef<any>;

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

  // Navegación principal de 4 módulos
  public activeTab: 'noc' | 'rules' | 'history' | 'studio' = 'noc';

  // Historial SQLite WAL (/v1/api/ibs/history/*)
  public historyMode: 'pulses' | 'transitions' | 'hourly' = 'pulses';
  public historyTarget: string = '';
  public historyHours: number = 24;
  public historyDays: number = 7;
  public historyLimit: number = 100;
  public historyItems: any[] = [];
  public historyTotal: number = 0;
  public historyLoading: boolean = false;
  public historyMaintenanceBusy: boolean = false;
  public historyError: string = '';
  public historyDisabledHint: boolean = false;
  public historyPurgeForm = {
    raw_days: 7,
    transitions_days: 30,
    hourly_days: 90,
  };
  public historyStats = {
    total: 0,
    availabilityPct: 100,
    avgL4Ms: 0,
    avgL7Ms: 0,
    maxL7Ms: 0,
    criticalCount: 0,
    greenCount: 0,
    yellowCount: 0,
    orangeCount: 0,
    redCount: 0,
  };

  public historyTrendChartData: ChartData<'line'> = {
    labels: [],
    datasets: [],
  };
  public historyTrendChartOptions: ChartConfiguration<'line'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { position: 'top', labels: { usePointStyle: true, boxWidth: 8, font: { size: 11 } } },
    },
    scales: {
      x: { grid: { display: false }, ticks: { maxTicksLimit: 8, font: { size: 10 } } },
      y: { beginAtZero: true, grid: { color: 'rgba(148,163,184,0.16)' }, ticks: { font: { size: 10 } } },
    },
  };

  public historyDistChartData: ChartData<'doughnut'> = {
    labels: ['GREEN', 'YELLOW', 'ORANGE', 'RED'],
    datasets: [
      {
        data: [0, 0, 0, 0],
        backgroundColor: ['#4d7a64', '#967a5c', '#d97706', '#8c4f58'],
        borderWidth: 2,
        borderColor: '#ffffff',
      },
    ],
  };
  public historyDistChartOptions: ChartConfiguration<'doughnut'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '68%',
    plugins: {
      legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 9, font: { size: 11 } } },
    },
  };

  // Sistema de Ayuda Inmersiva (Glosario / Guía NOC interactiva)
  public activeHelpTopic: string | null = null;
  public readonly nocHelpTopics: Array<{
    id: string;
    shortTitle: string;
    icon: string;
    badge: string;
    title: string;
    summary: string;
    points: Array<{ label: string; desc: string; tone?: 'green' | 'yellow' | 'orange' | 'red' | 'info' }>;
    actionTip: string;
  }> = [
    {
      id: 'noc',
      shortTitle: '¿Qué es NOC?',
      icon: 'activity',
      badge: 'FUNDAMENTOS',
      title: '¿Qué es el Monitor NOC IBS AS400?',
      summary:
        'NOC (Network Operations Center) es el centro de control en tiempo real que supervisa la disponibilidad, velocidad y salud de más de 60 canales transaccionales IBS / IBM i (AS400) desde Sandra Core.',
      points: [
        {
          label: 'Vigilancia continua 24/7',
          desc: 'Sondea cada canal en capa de red (L4 TCP/TLS) y capa de aplicación (L7) sin afectar transacciones productivas.',
          tone: 'info',
        },
        {
          label: '5 Vistas operativas',
          desc: 'Cambia entre Nodos IP, Dominios, Muro TV 60+, Tabla masiva y Tarjetas según estés en escritorio o pantalla de sala.',
          tone: 'green',
        },
        {
          label: 'Recarga en caliente',
          desc: 'Puedes agregar, editar o dar de baja canales en ./rules_ibs sin reiniciar el servidor Sandra.',
          tone: 'info',
        },
      ],
      actionTip: 'Usa el ícono de pantalla completa y el modo Sala Nocturna en «Temas» para proyectar el tablero en un televisor NOC.',
    },
    {
      id: 'semaphore',
      shortTitle: 'Semáforo 4 Luces',
      icon: 'alert-circle',
      badge: 'ESTADOS',
      title: '¿Cómo interpretar el Semáforo de 4 Niveles?',
      summary:
        'Cada canal IBS se clasifica automáticamente en cuatro colores para distinguir entre lentitud normal, bloqueo interno del AS400 y caída real de red.',
      points: [
        {
          label: 'VERDE · Óptimo (SLA OK)',
          desc: 'El puerto TCP/TLS conecta y la respuesta L7 llega dentro del umbral SLA Verde configurado.',
          tone: 'green',
        },
        {
          label: 'AMARILLO · Degradado / Lento',
          desc: 'El servicio responde correctamente pero supera el SLA Verde. Señal temprana de congestión.',
          tone: 'yellow',
        },
        {
          label: 'NARANJA · Bloqueo MSGW / L7',
          desc: 'El socket TCP abre bien, pero el trabajo en AS400 quedó congelado esperando mensaje (MSGW) o superó el Timeout L7.',
          tone: 'orange',
        },
        {
          label: 'ROJO · Caída Crítica L4',
          desc: 'El puerto está cerrado, rechazado o inalcanzable a nivel TCP/TLS. Requiere atención inmediata.',
          tone: 'red',
        },
      ],
      actionTip: 'Haz clic en cualquier tarjeta KPI del semáforo para filtrar al instante solo los canales en ese estado.',
    },
    {
      id: 'msgw',
      shortTitle: 'MSGW y AS400',
      icon: 'cpu',
      badge: 'IBM i / IBS',
      title: '¿Qué significa MSGW en canales IBS?',
      summary:
        'MSGW (Message Wait) es un estado clásico de IBM i / AS400 donde un subsistema o job transaccional se detiene esperando respuesta de un operador, aunque el puerto TCP siga abierto.',
      points: [
        {
          label: '¿Por qué un ping no lo detecta?',
          desc: 'La conexión TCP (L4) responde normal, pero el cliente nunca recibe trama de vuelta (L7 Timeout).',
          tone: 'orange',
        },
        {
          label: 'Detección temprana Sandra',
          desc: 'El monitor distingue L4 OK + L7 colgado y enciende la luz NARANJA antes de que colapse toda la cola bancaria.',
          tone: 'orange',
        },
      ],
      actionTip: 'Al ver un canal en Naranja (MSGW), revisa el subsistema en AS400 (WRKACTJOB) y usa «ACK» para indicar al equipo que ya está en revisión.',
    },
    {
      id: 'latency',
      shortTitle: 'L4 vs L7 y SLA',
      icon: 'zap',
      badge: 'MÉTRICAS',
      title: 'Diferencia entre Latencia L4, TLS y L7',
      summary:
        'Medir las capas por separado permite saber en segundos si un problema pertenece a la red física/firewall o a la aplicación core.',
      points: [
        {
          label: 'L4 (TCP Handshake)',
          desc: 'Tiempo que tarda el paquete en abrir conexión al puerto del host. Si L4 sube o falla, el problema es de red, firewall o host caído.',
          tone: 'info',
        },
        {
          label: 'TLS (Cifrado)',
          desc: 'Tiempo de negociación del certificado cuando el canal usa túnel seguro TLS.',
          tone: 'info',
        },
        {
          label: 'L7 (Aplicación IBS)',
          desc: 'Tiempo total hasta recibir respuesta válida del servicio IBS. Se evalúa contra SLA Verde y SLA Amarillo.',
          tone: 'green',
        },
      ],
      actionTip: 'En el modal de Editar Canal puedes afinar SLA Verde, SLA Amarillo, Timeout L4 y Timeout L7 de forma independiente por servicio.',
    },
    {
      id: 'health',
      shortTitle: 'Health Score & SRE',
      icon: 'shield',
      badge: 'INFERENCIA',
      title: 'Health Score e Inferencia de Red SRE',
      summary:
        'En lugar de obligarte a revisar 60 tarjetas una por una, el motor SRE agrupa fallos por Host/IP y calcula un puntaje de salud de 0 a 100.',
      points: [
        {
          label: 'Correlación por Host/IP',
          desc: 'Si varios puertos del mismo servidor caen juntos, el panel infiere una caída de nodo o enlace y te lleva directo a ese Host.',
          tone: 'red',
        },
        {
          label: 'Health Score (0–100)',
          desc: 'Pondera canales verdes, alertas lentas, bloqueos MSGW y caídas confirmadas para resumir la salud global en un solo número.',
          tone: 'green',
        },
      ],
      actionTip: 'Usa la vista «Nodos IP» para inspeccionar todos los puertos de un mismo servidor agrupados en una sola tarjeta.',
    },
    {
      id: 'ack',
      shortTitle: 'ACK y Circuit Breaker',
      icon: 'bell-off',
      badge: 'OPERACIÓN',
      title: 'Reconocimiento (ACK) y Circuit Breaker (CB)',
      summary:
        'Herramientas operativas para coordinar turnos NOC y evitar saturar canales que ya están caídos.',
      points: [
        {
          label: 'ACK (Acknowledge)',
          desc: 'Marca un incidente como atendido por un operador, silencia la alarma sonora de ese evento y deja trazabilidad en la bitácora.',
          tone: 'yellow',
        },
        {
          label: 'Circuit Breaker (CB)',
          desc: 'Cuando un canal acumula fallos consecutivos, el protector de circuito se abre para evitar tormentas de reintentos y registra baja confirmada.',
          tone: 'red',
        },
        {
          label: 'Persistir Auto-Start',
          desc: 'El botón de guardado junto a Encender/Apagar decide si el estado del motor se graba en auto_start de targets.json para futuros reinicios.',
          tone: 'info',
        },
      ],
      actionTip: 'Presiona la tecla ESC en cualquier momento para cerrar el modal o panel de ayuda abierto.',
    },
    {
      id: 'heartbeat',
      shortTitle: 'Monitor Cardíaco (30s)',
      icon: 'heart',
      badge: 'TELEMETRÍA SINCRONIZADA',
      title: '¿Cómo leer el Monitor Cardíaco Global Sincronizado (30s)?',
      summary:
        'Unifica todos los dominios bancarios (o todos los servicios) sobre una sola línea de tiempo real con ciclo completo de 30 segundos (1 tick/segundo) y colores distintivos por canal.',
      points: [
        {
          label: 'Colores por Dominio / Servicio',
          desc: 'Cada dominio o servicio tiene su propio color, halo pulsante en el extremo derecho y chip interactivo con icono bancario.',
          tone: 'info',
        },
        {
          label: 'Ciclo Completo 30s (Reloj 1s)',
          desc: 'La hora general avanza de forma uniforme segundo a segundo hasta cumplir todo el recorrido de la gráfica sin saltos.',
          tone: 'green',
        },
        {
          label: 'Ritmo según Estado Real',
          desc: 'Verde (sinusal estable), Amarillo (taquicardia SLA), Naranja (arritmia MSGW irregular) y Rojo (asistolia / línea plana L4).',
          tone: 'orange',
        },
      ],
      actionTip: 'Pasa el cursor sobre cualquier chip inferior para resaltar esa curva, haz clic para ocultarla/mostrarla, o pulsa «Pausar» para inspeccionar un pico.',
    },
    {
      id: 'multi-protocol',
      shortTitle: 'Protocolos L4 / L7',
      icon: 'globe',
      badge: 'MULTI-PROTOCOLO',
      title: 'Sondeo Multi-Protocolo sin Romper AS/400',
      summary:
        'Además del framing EBCDIC clásico (ECHO0001 → ECHO0000), el motor soporta sondeos L7 no intrusivos para transferencia de archivos, terminales y bases de datos.',
      points: [
        {
          label: 'ebcdic_echo (AS/400)',
          desc: 'Trama EBCDIC con cabecera Big-Endian de 2 bytes. Si el socket conecta pero no devuelve ECHO0000, clasifica ORANGE (MSGW / INVALID_FRAME).',
          tone: 'green',
        },
        {
          label: 'ftp / sftp / ssh / telnet / tcp',
          desc: 'Valida banner 220 (FTP), SSH-2.0 (SSH/SFTP sin intentos de login), negociación IAC (Telnet) o solo handshake TCP/TLS sin ruido en auth.log.',
          tone: 'info',
        },
        {
          label: 'postgres / mysql / mssql / mongodb / oracle',
          desc: 'Sondeo wire-protocol L7 sin credenciales (SSLRequest, Handshake v10, TDS Prelogin, OP_MSG hello, TNS Connect).',
          tone: 'yellow',
        },
        {
          label: 'db_driver (Pool Sandra)',
          desc: 'Ejecuta PingContext real usando un driver_id registrado en Sandra (ej. DLCAR, MGDBA) sin duplicar contraseñas en targets.json.',
          tone: 'green',
        },
      ],
      actionTip: 'Usa los modelos rápidos al crear un canal para autocompletar puerto, dominio, etiquetas y protocolo.',
    },
    {
      id: 'security-policies',
      shortTitle: 'Allowlist & RBAC',
      icon: 'lock',
      badge: 'SEGURIDAD ZERO-TRUST',
      title: 'Guía de Reglas: Allowlist Anti-SSRF y RBAC NOC',
      summary:
        'Las políticas ibs_allowlist.json e ibs_rbac.json protegen el motor contra escaneos no autorizados (SSRF) y controlan quién puede operar, editar o auditar canales.',
      points: [
        {
          label: 'ibs_allowlist.json (Anti-SSRF)',
          desc: 'Si enforce=true, ProbeTarget y el escáner solo conectan a hosts, subredes CIDR, puertos/rangos y protocolos explícitamente autorizados. block_metadata_ips bloquea 169.254.169.254.',
          tone: 'red',
        },
        {
          label: 'Heredar Reglas Activas',
          desc: 'Desde el modal de Políticas de Seguridad puedes pulsar «Heredar canales activos» para incorporar automáticamente hosts, puertos y protocolos ya configurados en el monitor.',
          tone: 'info',
        },
        {
          label: 'ibs_rbac.json (Roles & Dominio)',
          desc: 'Mapea el alcance del JWT (SOLO_LECTURA → observador, DELEGADO → operador_noc, LECTURA_ESCRITURA → editor_reglas) y asigna usuarios, perfiles y app_roles.',
          tone: 'green',
        },
        {
          label: 'audit_only (Modo Observación)',
          desc: 'Cuando audit_only=true, las acciones fuera de rol se registran en auditoría sin bloquear la operación mientras afinas los permisos.',
          tone: 'yellow',
        },
      ],
      actionTip: 'Puedes editar y aplicar en caliente tanto ibs_allowlist.json como ibs_rbac.json directamente desde el botón de escudo en la cabecera del NOC.',
    },
    {
      id: 'histeresis',
      shortTitle: 'Histéresis (Anti-Flapping)',
      icon: 'sliders',
      badge: 'ESTABILIDAD SRE',
      title: 'Histéresis: Estabilización de Estados y Anti-Flapping',
      summary:
        'La histéresis impide que un micro-corte aislado dispare falsas alarmas o cambios bruscos de color (flapping). El motor exige fallos consecutivos antes de confirmar baja y abrir el Circuit Breaker.',
      points: [
        {
          label: '¿Qué es la Histéresis?',
          desc: 'Es la memoria de transición del canal: en vez de reaccionar a un solo pulso perdido, evalúa la tendencia mediante consecutive_failures y red_cycles.',
          tone: 'info',
        },
        {
          label: 'Fallos / Ciclos Rojo (Inspector)',
          desc: 'En el detalle de cada canal (Fallos / Ciclos Rojo), ves cuántos fallos seguidos lleva frente a los ciclos ROJO confirmados tras superar failure_threshold.',
          tone: 'yellow',
        },
        {
          label: 'Protección de Prestart Jobs (CB)',
          desc: 'Cuando la histéresis confirma caída sostenida, el Circuit Breaker se abre durante circuit_breaker_backoff_ms para no agotar jobs del AS/400.',
          tone: 'red',
        },
        {
          label: 'Recuperación Automática',
          desc: 'Cuando el canal vuelve a responder OK en L4 y L7, el contador de histéresis se reinicia a 0 y restablece el semáforo en VERDE.',
          tone: 'green',
        },
      ],
      actionTip: 'Ajusta failure_threshold y circuit_breaker_backoff_ms en la configuración de targets.json si tu red tiene latencias intermitentes.',
    },
  ];

  public helpSearchTerm: string = '';
  public helpToneFilter: string = 'ALL';

  public get currentHelpTopic() {
    return this.nocHelpTopics.find((t) => t.id === this.activeHelpTopic) || this.nocHelpTopics[0];
  }

  public get filteredHelpTopics() {
    const q = (this.helpSearchTerm || '').trim().toLowerCase();
    if (!q) return this.nocHelpTopics;
    return this.nocHelpTopics.filter((t) => {
      const hay = [
        t.shortTitle,
        t.title,
        t.badge,
        t.summary,
        t.actionTip,
        ...(t.points || []).map((p) => `${p.label} ${p.desc}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  public get filteredHelpPoints() {
    const pts = this.currentHelpTopic?.points || [];
    const q = (this.helpSearchTerm || '').trim().toLowerCase();
    return pts.filter((p) => {
      if (this.helpToneFilter !== 'ALL' && (p.tone || 'info') !== this.helpToneFilter) return false;
      if (!q) return true;
      return `${p.label} ${p.desc}`.toLowerCase().includes(q);
    });
  }

  public clearHelpFilters(): void {
    this.helpSearchTerm = '';
    this.helpToneFilter = 'ALL';
  }

  public abrirGuiaNoc(topicId: string = 'noc', event?: Event): void {
    event?.stopPropagation();
    (document.activeElement as HTMLElement)?.blur();
    this.activeHelpTopic = topicId;
    this.cdr.detectChanges();
  }

  public cerrarGuiaNoc(): void {
    this.activeHelpTopic = null;
    this.cdr.detectChanges();
  }

  @HostListener('document:keydown.escape', ['$event'])
  public onEscapeKey(event: KeyboardEvent): void {
    if (this.activeHelpTopic) {
      event.preventDefault();
      event.stopPropagation();
      this.cerrarGuiaNoc();
      return;
    }
    if (this.modalService.hasOpenModals()) {
      event.preventDefault();
      event.stopPropagation();
      this.modalService.dismissAll('escape');
      return;
    }
    if (this.showCardConfigurator) {
      event.preventDefault();
      this.showCardConfigurator = false;
      this.cdr.detectChanges();
    }
  }

  private getModalBaseOptions(size: 'md' | 'lg' | 'xl' = 'lg'): any {
    (document.activeElement as HTMLElement)?.blur();
    return {
      centered: true,
      size,
      backdrop: true,
      keyboard: true,
      scrollable: true,
      windowClass: 'fondo-modal ibs-studio-modal',
      container: this.isFullscreen && this.monitorRoot?.nativeElement ? this.monitorRoot.nativeElement : 'body',
    };
  }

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

  // Motor de Inferencia de Red + Nodos por Host/IP + Caché Memoizada (60–200+ canales)
  public healthScore: number = 100;
  public networkInferences: IBSNetworkInferenceItem[] = [];
  public networkNodes: IBSNetworkNodeGroup[] = [];
  public avgL4GlobalMs: number = 0;

  // Editor de Reglas ./rules_ibs/* (estilo forensic-explorer)
  public rulesListResponse: IBSRulesListResponse | null = null;
  public ruleFiles: IBSRuleFileSummary[] = [];
  public ruleSearchTerm: string = '';
  public isLoadingRulesList: boolean = false;
  public rulesListError: string = '';
  public selectedRuleFile: string = 'targets.json';
  public activeRuleRead: IBSRuleReadResponse | null = null;
  public isLoadingRuleRead: boolean = false;
  public ruleReadError: string = '';
  private activeRuleReadSub?: Subscription;
  private ruleReadCache = new Map<string, IBSRuleReadResponse>();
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
  public targetFormSubmitted: boolean = false;
  public targetFormErrors: Record<string, string> = {};
  public registeredDrivers: Array<{ id: string; label: string; host?: string; port?: number; driver?: string }> = [];
  public isLoadingDriversList: boolean = false;

  public readonly protocolCatalog: Array<{
    id: string;
    label: string;
    group: string;
    defaultPort: number;
    defaultDomain: string;
    defaultTags: string[];
    hint: string;
    badge: string;
  }> = [
    {
      id: 'ebcdic_echo',
      label: 'AS/400 EBCDIC Echo (Estándar)',
      group: 'AS/400 & Mainframe',
      defaultPort: 8471,
      defaultDomain: 'Core Bancario',
      defaultTags: ['AS400', 'IBS'],
      hint: 'Trama L7 2B Big-Endian (ECHO0001 → ECHO0000)',
      badge: 'EBCDIC',
    },
    {
      id: 'tcp',
      label: 'TCP Puro (Solo L4 / TLS)',
      group: 'Red & Transferencia',
      defaultPort: 80,
      defaultDomain: 'Infraestructura',
      defaultTags: ['TCP', 'L4'],
      hint: 'Valida únicamente handshake TCP (+ TLS si está activo)',
      badge: 'TCP',
    },
    {
      id: 'ftp',
      label: 'FTP (Banner 220)',
      group: 'Red & Transferencia',
      defaultPort: 21,
      defaultDomain: 'Transferencias',
      defaultTags: ['FTP', 'TRANSFER'],
      hint: 'Lee banner ASCII 220 y envía QUIT limpio',
      badge: 'FTP',
    },
    {
      id: 'telnet',
      label: 'Telnet (IAC / Banner)',
      group: 'Red & Transferencia',
      defaultPort: 23,
      defaultDomain: 'Infraestructura',
      defaultTags: ['TELNET'],
      hint: 'Valida negociación IAC (0xFF) o banner ASCII',
      badge: 'TELNET',
    },
    {
      id: 'ssh',
      label: 'SSH (Banner RFC 4253)',
      group: 'Red & Transferencia',
      defaultPort: 22,
      defaultDomain: 'Infraestructura',
      defaultTags: ['SSH'],
      hint: 'Lee banner SSH- sin intentar autenticación (sin ruido en auth.log)',
      badge: 'SSH',
    },
    {
      id: 'sftp',
      label: 'SFTP (Subsistema SSH)',
      group: 'Red & Transferencia',
      defaultPort: 22,
      defaultDomain: 'Transferencias',
      defaultTags: ['SFTP', 'B2B'],
      hint: 'Verifica demonio SSH/SFTP en L7 sin credenciales',
      badge: 'SFTP',
    },
    {
      id: 'postgres',
      label: 'PostgreSQL (Wire SSLRequest)',
      group: 'Bases de Datos (Wire L7)',
      defaultPort: 5432,
      defaultDomain: 'Bases de datos',
      defaultTags: ['POSTGRES', 'DB'],
      hint: 'Envía SSLRequest 8B (S/N) sin usuario ni clave',
      badge: 'PGSQL',
    },
    {
      id: 'mysql',
      label: 'MySQL / MariaDB (Handshake)',
      group: 'Bases de Datos (Wire L7)',
      defaultPort: 3306,
      defaultDomain: 'Bases de datos',
      defaultTags: ['MYSQL', 'DB'],
      hint: 'Lee Initial Handshake Packet v10',
      badge: 'MYSQL',
    },
    {
      id: 'mssql',
      label: 'SQL Server (TDS Prelogin)',
      group: 'Bases de Datos (Wire L7)',
      defaultPort: 1433,
      defaultDomain: 'Bases de datos',
      defaultTags: ['MSSQL', 'DB'],
      hint: 'Envía TDS 7.x PRELOGIN (0x12) sin credenciales',
      badge: 'MSSQL',
    },
    {
      id: 'mongodb',
      label: 'MongoDB (OP_MSG hello)',
      group: 'Bases de Datos (Wire L7)',
      defaultPort: 27017,
      defaultDomain: 'Bases de datos',
      defaultTags: ['MONGODB', 'DB'],
      hint: 'Envía OP_MSG { hello: 1 } sin credenciales',
      badge: 'MONGO',
    },
    {
      id: 'oracle',
      label: 'Oracle (TNS Listener)',
      group: 'Bases de Datos (Wire L7)',
      defaultPort: 1521,
      defaultDomain: 'Bases de datos',
      defaultTags: ['ORACLE', 'TNS'],
      hint: 'Envía paquete TNS CONNECT (ACCEPT/REFUSE)',
      badge: 'ORACLE',
    },
    {
      id: 'db_driver',
      label: 'Driver Registrado Sandra (Pool)',
      group: 'Pool Autenticado Sandra',
      defaultPort: 5432,
      defaultDomain: 'Bases de datos',
      defaultTags: ['DB_DRIVER', 'POOL'],
      hint: 'Ejecuta PingContext real usando un driver_id de Sandra',
      badge: 'DB_DRIVER',
    },
  ];

  // Modal Nuevo Archivo JSON en ./rules_ibs/
  public newFileName: string = '';
  public newFileIntervalMs: number = 5000;
  public newFileAutoStart: boolean = true;
  public newFileWsBroadcast: boolean = true;
  public isCreatingFile: boolean = false;

  // Modal de Políticas de Seguridad (forensic/ibs_allowlist.json & ibs_rbac.json)
  public securityPolicyTab: 'allowlist' | 'rbac' = 'allowlist';
  public isLoadingSecurityPolicies: boolean = false;
  public ibsAllowlistPolicy: any = null;
  public ibsRbacPolicy: any = null;
  public ibsAllowlistError: string = '';
  public ibsRbacError: string = '';
  public readonly ibsRbacRoleKeys: string[] = [
    'observador',
    'operador_noc',
    'editor_reglas',
    'administrador',
  ];
  public readonly ibsProtocolsCatalog: string[] = [
    'ebcdic_echo',
    'tcp_only',
    'tls_handshake',
    'ftp',
    'sftp',
    'ssh',
    'telnet',
    'postgres',
    'mysql',
    'mongodb',
    'mssql',
    'oracle',
    'db_driver',
  ];
  public isSavingSecurityPolicy: boolean = false;
  public ibsAllowlistEdit = {
    enforce: true,
    block_metadata_ips: true,
    allow_loopback: false,
    allow_private_ips: false,
    allowed_hosts_text: '',
    allowed_cidrs_text: '',
    allowed_ports_text: '',
    allowed_protocols: [] as string[],
  };
  public ibsRbacEdit = {
    enforce: true,
    audit_only: false,
    domain_system_id: 'sandra.app.consola',
    dominio_acceso_map: {
      SOLO_LECTURA: 'observador',
      DELEGADO: 'operador_noc',
      LECTURA_ESCRITURA: 'editor_reglas',
    },
    roles: {
      observador: { users_text: '', profiles_text: 'Observador, Auditor', app_roles_text: 'observador' },
      operador_noc: { users_text: '', profiles_text: 'Operador NOC, Operador', app_roles_text: 'operador_noc' },
      editor_reglas: { users_text: '', profiles_text: 'Editor IBS, Programador', app_roles_text: 'editor_reglas' },
      administrador: { users_text: 'root, xterm', profiles_text: 'Administrador', app_roles_text: 'administrador' },
    } as Record<string, { users_text: string; profiles_text: string; app_roles_text: string }>,
    updated_at: '',
  };

  // Modelos rápidos, códigos sugeridos y autocompletados de dominio/etiquetas
  public selectedChannelPresetId: string = '';
  public channelCodeSuggestions: Array<{ code: string; title: string; badge: string; tone: string }> = [];
  public readonly channelPresets: Array<{
    id: string;
    label: string;
    faIcon: string;
    tone: 'violet' | 'mint' | 'sky' | 'amber';
    name: string;
    title: string;
    domain: string;
    protocol: string;
    port: number;
    tags: string[];
    sla_green_ms: number;
    sla_yellow_ms: number;
    driver_id?: string;
  }> = [
    {
      id: 'ibs-core',
      label: 'AS/400 Core',
      faIcon: 'fa-microchip',
      tone: 'violet',
      name: 'IBS-CORE-01',
      title: 'Core Bancario AS/400',
      domain: 'Core Bancario',
      protocol: 'ebcdic_echo',
      port: 8471,
      tags: ['AS400', 'IBS', 'CORE'],
      sla_green_ms: 250,
      sla_yellow_ms: 900,
    },
    {
      id: 'ibs-atm',
      label: 'Red ATM',
      faIcon: 'fa-credit-card',
      tone: 'amber',
      name: 'IBS-ATM',
      title: 'Red de Cajeros Automáticos (ATM)',
      domain: 'Red de Cajeros (ATM)',
      protocol: 'ebcdic_echo',
      port: 8472,
      tags: ['AS400', 'ATM', 'CRITICO'],
      sla_green_ms: 200,
      sla_yellow_ms: 800,
    },
    {
      id: 'sftp-b2b',
      label: 'SFTP B2B',
      faIcon: 'fa-exchange',
      tone: 'mint',
      name: 'SFTP-B2B',
      title: 'Servidor SFTP B2B',
      domain: 'Transferencias',
      protocol: 'sftp',
      port: 22,
      tags: ['SFTP', 'B2B', 'TRANSFER'],
      sla_green_ms: 200,
      sla_yellow_ms: 800,
    },
    {
      id: 'pg-dlcar',
      label: 'PostgreSQL Driver',
      faIcon: 'fa-database',
      tone: 'sky',
      name: 'PG-DLCAR',
      title: 'PostgreSQL DLCAR',
      domain: 'Bases de datos',
      protocol: 'db_driver',
      driver_id: 'DLCAR',
      port: 5432,
      tags: ['DB_DRIVER', 'POSTGRES', 'DB'],
      sla_green_ms: 150,
      sla_yellow_ms: 600,
    },
    {
      id: 'ftp-pagos',
      label: 'FTP Lotes',
      faIcon: 'fa-cloud-upload',
      tone: 'mint',
      name: 'FTP-BATCH',
      title: 'Servidor FTP Compensación',
      domain: 'Transferencias',
      protocol: 'ftp',
      port: 21,
      tags: ['FTP', 'TRANSFER'],
      sla_green_ms: 200,
      sla_yellow_ms: 800,
    },
    {
      id: 'oracle-core',
      label: 'Oracle TNS',
      faIcon: 'fa-server',
      tone: 'amber',
      name: 'ORA-CORE',
      title: 'Listener Oracle Principal',
      domain: 'Bases de datos',
      protocol: 'oracle',
      port: 1521,
      tags: ['ORACLE', 'TNS', 'DB'],
      sla_green_ms: 180,
      sla_yellow_ms: 700,
    },
  ];
  public domainSuggestions: string[] = [];
  public tagSuggestions: string[] = [];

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
    this.iniciarRelojEcgSincronizado();

    document.addEventListener('fullscreenchange', this.onFullscreenChange);
  }

  ngOnDestroy(): void {
    this.detenerCanalEnVivo();
    this.detenerRelojEcgSincronizado();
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
   * Motor de Inferencia SRE sobre la red:
   * Correlaciona los 60+ servicios por Host/IP, Capa L4 (TCP) vs Capa L7 (Aplicación AS400),
   * Circuit Breakers y Dominios para deducir automáticamente la causa raíz y agrupar por Nodo.
   */
  public recomputeNetworkIntelligence(): void {
    const list = this.services || [];
    if (list.length === 0) {
      this.healthScore = 100;
      this.avgL4GlobalMs = 0;
      this.networkNodes = [];
      this.networkInferences = [];
      return;
    }

    const hiddenDomains = new Set((this.profile.widgets?.hiddenDomains || []).map((d) => d.toLowerCase()));
    const visibleList = list.filter((s) => !hiddenDomains.has(this.getServiceDomain(s).toLowerCase()));

    // 1. Health Score ponderado (0..100) + L4 promedio global
    let weightedSum = 0;
    let l4Sum = 0;
    let l4Cnt = 0;
    let highL4Count = 0;
    let appL7OnlySlowCount = 0;

    const nodeMap = new Map<
      string,
      IBSNetworkNodeGroup & { _l4Sum: number; _l4Cnt: number; _l7Sum: number; _l7Cnt: number }
    >();
    const rank = (s: IBSSignalLevel) => (s === 'RED' ? 4 : s === 'ORANGE' ? 3 : s === 'YELLOW' ? 2 : 1);

    for (const svc of visibleList) {
      const st = this.normalizeState(svc);
      const l4 = this.getL4Latency(svc);
      const l7 = this.getL7Latency(svc);
      const slaG = this.getSlaGreen(svc);

      if (st === 'GREEN') weightedSum += 100;
      else if (st === 'YELLOW') weightedSum += 70;
      else if (st === 'ORANGE') weightedSum += 30;
      else weightedSum += 0;

      if (l4 > 0) {
        l4Sum += l4;
        l4Cnt++;
        if (l4 >= 150) highL4Count++;
      }
      if (l4 > 0 && l4 < 60 && l7 > slaG) {
        appL7OnlySlowCount++;
      }

      const host = this.getServiceHost(svc) || 'Host sin definir';
      let node = nodeMap.get(host);
      if (!node) {
        node = {
          host,
          state: 'GREEN',
          totalPorts: 0,
          green: 0,
          yellow: 0,
          orange: 0,
          red: 0,
          avgL4Ms: 0,
          avgL7Ms: 0,
          availabilityPct: 100,
          inferenceTag: 'Nodo Sano',
          services: [],
          _l4Sum: 0,
          _l4Cnt: 0,
          _l7Sum: 0,
          _l7Cnt: 0,
        };
        nodeMap.set(host, node);
      }

      node.totalPorts++;
      node.services.push(svc);
      if (st === 'GREEN') node.green++;
      else if (st === 'YELLOW') node.yellow++;
      else if (st === 'ORANGE') node.orange++;
      else node.red++;

      if (rank(st) > rank(node.state)) node.state = st;
      if (l4 > 0) {
        node._l4Sum += l4;
        node._l4Cnt++;
      }
      if (l7 > 0) {
        node._l7Sum += l7;
        node._l7Cnt++;
      }
    }

    this.healthScore = visibleList.length > 0 ? Math.round(weightedSum / visibleList.length) : 100;
    this.avgL4GlobalMs = l4Cnt > 0 ? Math.round(l4Sum / l4Cnt) : 0;

    // 2. Finalizar nodos de red y generar inferencias correlacionadas
    const inferences: IBSNetworkInferenceItem[] = [];
    const nodes: IBSNetworkNodeGroup[] = [];

    nodeMap.forEach((n) => {
      n.avgL4Ms = n._l4Cnt > 0 ? Math.round(n._l4Sum / n._l4Cnt) : 0;
      n.avgL7Ms = n._l7Cnt > 0 ? Math.round(n._l7Sum / n._l7Cnt) : 0;
      n.availabilityPct = n.totalPorts > 0 ? Math.round(((n.green + n.yellow) * 1000) / n.totalPorts) / 10 : 100;

      // Ordenar puertos dentro del nodo: críticos primero
      n.services.sort((a, b) => rank(this.normalizeState(b)) - rank(this.normalizeState(a)) || this.getServicePort(a) - this.getServicePort(b));

      if (n.red >= 2 && n.red >= Math.ceil(n.totalPorts * 0.5)) {
        n.inferenceTag = 'Posible Caída de Host / Enlace';
        inferences.push({
          code: 'HOST_DOWN',
          severity: 'critical',
          title: `Posible caída de nodo o enlace en ${n.host}`,
          detail: `${n.red} de ${n.totalPorts} puertos inalcanzables en capa TCP L4. Sugiere falla de red, firewall o caída del servidor/LPAR.`,
          affectedCount: n.red,
          host: n.host,
        });
      } else if (n.red > 0) {
        n.inferenceTag = `${n.red} puerto(s) caído(s)`;
      } else if (n.orange > 0) {
        n.inferenceTag = `${n.orange} bloqueo(s) MSGW / L7`;
        inferences.push({
          code: 'MSGW_CONGESTION',
          severity: 'orange',
          title: `Bloqueo de aplicación (MSGW / L7) en ${n.host}`,
          detail: `TCP L4 responde (${n.avgL4Ms}ms), pero ${n.orange} proceso(s) no devuelven respuesta L7. Revise colas/subsistema AS400.`,
          affectedCount: n.orange,
          host: n.host,
        });
      } else if (n.yellow > 0) {
        n.inferenceTag = n.avgL4Ms >= 120 ? 'Latencia de Red (L4)' : 'Saturación App (L7)';
      } else {
        n.inferenceTag = 'Enlace y Puertos Óptimos';
      }

      nodes.push({
        host: n.host,
        state: n.state,
        totalPorts: n.totalPorts,
        green: n.green,
        yellow: n.yellow,
        orange: n.orange,
        red: n.red,
        avgL4Ms: n.avgL4Ms,
        avgL7Ms: n.avgL7Ms,
        availabilityPct: n.availabilityPct,
        inferenceTag: n.inferenceTag,
        services: n.services,
      });
    });

    if (highL4Count >= 3) {
      inferences.push({
        code: 'NET_L4_LATENCY',
        severity: 'warn',
        title: `Congestión de red detectada en capa TCP L4`,
        detail: `${highL4Count} canales registran latencia L4 ≥ 150ms (promedio global L4: ${this.avgL4GlobalMs}ms). Posible saturación en enlace/VPN.`,
        affectedCount: highL4Count,
      });
    } else if (appL7OnlySlowCount >= 2) {
      inferences.push({
        code: 'APP_L7_BOTTLENECK',
        severity: 'warn',
        title: `Red sana (L4 bajo), lentitud en procesamiento L7`,
        detail: `${appL7OnlySlowCount} canales superan SLA Verde en L7 mientras TCP L4 responde < 60ms. Cuello de botella interno del servicio.`,
        affectedCount: appL7OnlySlowCount,
      });
    }

    if (inferences.length === 0) {
      inferences.push({
        code: 'ALL_CLEAR',
        severity: 'ok',
        title: `Topología de red estable (${nodes.length} nodo(s) · ${visibleList.length} canales)`,
        detail: `Latencia TCP L4 promedio de ${this.avgL4GlobalMs}ms y L7 promedio de ${this.avgLatencyMs}ms sin anomalías correlacionadas.`,
        affectedCount: 0,
      });
    }

    this.networkNodes = nodes.sort((a, b) => rank(b.state) - rank(a.state) || b.totalPorts - a.totalPorts);
    this.networkInferences = inferences.slice(0, 4);
  }

  public filtrarPorHost(host: string): void {
    this.searchTerm = host;
    this.currentPage = 1;
    if (this.profile.nocView === 'nodes') {
      this.profile.nocView = 'table';
      this.onProfileChanged(false);
    }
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
      this.modalService.dismissAll('switch-modal');
      this.modalService.open(this.modalInspectTemplate, this.getModalBaseOptions('lg'));
    }
  }

  public editarDesdeInspector(svc: IBSServiceHealth): void {
    this.modalService.dismissAll('to-edit');
    setTimeout(() => {
      this.abrirModalEditarTarget(svc);
    }, 60);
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
    this.recomputeNetworkIntelligence();
    this.registrarMuestraEcg(rawList);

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
      const integrityHeaders = await this.apiService.getIntegrityHeaders('');
      const resp = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          Authorization: 'Bearer ' + token,
          ...integrityHeaders,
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

  public cargarListaReglas(selectFirstIfEmpty: boolean = true, forceRead: boolean = false): void {
    this.isLoadingRulesList = true;
    this.rulesListError = '';
    this.apiService.IBSRulesList(this.ruleSearchTerm, 20).subscribe({
      next: (res) => {
        this.isLoadingRulesList = false;
        this.rulesListResponse = res;
        if (Array.isArray(res?.archivos)) {
          this.ruleFiles = res.archivos;
        }

        if (this.ruleFiles.length > 0) {
          const exists = this.ruleFiles.some((f) => f.nombre === this.selectedRuleFile);
          if (!exists || (selectFirstIfEmpty && !this.selectedRuleFile)) {
            this.selectedRuleFile = this.ruleFiles[0].nombre;
          }
          if (this.selectedRuleFile) {
            this.leerArchivoRegla(this.selectedRuleFile, forceRead);
          }
        } else {
          this.selectedRuleFile = '';
          this.activeRuleRead = null;
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingRulesList = false;
        this.rulesListError =
          err?.error?.msj || err?.error?.error || 'No se pudo consultar la lista de perfiles de reglas.';
        this.cdr.detectChanges();
      },
    });
  }

  private applyRuleReadResponse(res: IBSRuleReadResponse): void {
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
  }

  public leerArchivoRegla(archivo: string, forceRefresh: boolean = false): void {
    if (!archivo) return;
    if (this.activeRuleReadSub) {
      this.activeRuleReadSub.unsubscribe();
      this.activeRuleReadSub = undefined;
    }

    this.selectedRuleFile = archivo;
    this.ruleReadError = '';
    this.isDirtyJson = false;

    const cached = !forceRefresh ? this.ruleReadCache.get(archivo) : undefined;
    if (cached) {
      this.isLoadingRuleRead = false;
      this.applyRuleReadResponse(cached);
      this.cdr.detectChanges();
      return;
    }

    this.isLoadingRuleRead = true;
    this.cdr.detectChanges();

    this.activeRuleReadSub = this.apiService.IBSRulesRead(archivo).subscribe({
      next: (res) => {
        this.isLoadingRuleRead = false;
        this.ruleReadCache.set(archivo, res);
        this.applyRuleReadResponse(res);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingRuleRead = false;
        this.ruleReadError = err?.error?.msj || err?.error?.error || `No se pudo leer ${archivo}`;
        this.utilservice.AlertMini('top-end', 'error', this.ruleReadError, 3200);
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
        this.ruleReadCache.delete(archivo);
        this.registrarEvento('INFO', archivo, res?.message || 'Archivo guardado y recargado en caliente', 'RULES');
        this.utilservice.AlertMini('top-end', 'success', res?.message || `${archivo} actualizado en caliente`, 2600);
        this.cargarListaReglas(false, true);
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
      this.modalService.dismissAll('switch-modal');
      this.modalService.open(this.modalNewFileTemplate, this.getModalBaseOptions('md'));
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
      protocol: 'ebcdic_echo',
      driver_id: '',
      host: '',
      port: 8471,
      tls: false,
      tls_insecure_skip_verify: false,
      echo_request: '',
      echo_expected: '',
      sla_green_ms: 200,
      sla_yellow_ms: 800,
      l4_timeout_ms: 1500,
      l7_timeout_ms: 2000,
      enabled: true,
      tags: ['AS400', 'IBS'],
    };
  }

  public getProtocolMeta(proto?: string) {
    const key = String(proto || 'ebcdic_echo').trim().toLowerCase() || 'ebcdic_echo';
    return this.protocolCatalog.find((p) => p.id === key) || this.protocolCatalog[0];
  }

  public getProtocolIcon(proto?: string): string {
    const key = String(proto || 'ebcdic_echo').trim().toLowerCase();
    if (key === 'ebcdic_echo') return 'cpu';
    if (key === 'tcp') return 'activity';
    if (key === 'ftp' || key === 'sftp') return 'upload-cloud';
    if (key === 'ssh' || key === 'telnet') return 'terminal';
    return 'database';
  }

  private cargarDriversRegistrados(): void {
    if (this.registeredDrivers.length > 0 || this.isLoadingDriversList) return;
    this.isLoadingDriversList = true;
    this.apiService.ListarConexionesActivas({ ping: false, detalle: false }).subscribe({
      next: (resp) => {
        this.isLoadingDriversList = false;
        const lista = Array.isArray(resp?.conexiones) ? resp.conexiones : [];
        this.registeredDrivers = lista
          .filter((c) => Boolean(c?.id))
          .map((c) => ({
            id: String(c.id).trim(),
            label: `${c.id} · ${String(c.driver || c.tipo || 'DB').toUpperCase()} (${c.host || 'localhost'}:${c.puerto || ''})`,
            host: c.host,
            port: Number(c.puerto || 0) || undefined,
            driver: c.driver,
          }));
        this.cdr.detectChanges();
      },
      error: () => {
        this.isLoadingDriversList = false;
      },
    });
  }

  public onProtocolChange(proto: string): void {
    const clean = String(proto || 'ebcdic_echo').trim().toLowerCase();
    this.targetForm.protocol = clean;
    const meta = this.getProtocolMeta(clean);
    if (!this.isEditingTarget) {
      const knownPorts = this.protocolCatalog.map((p) => p.defaultPort);
      if (!this.targetForm.port || knownPorts.includes(Number(this.targetForm.port))) {
        this.targetForm.port = meta.defaultPort;
      }
      const knownDomains = this.protocolCatalog.map((p) => p.defaultDomain);
      if (!this.targetForm.domain || knownDomains.includes(this.targetForm.domain)) {
        this.targetForm.domain = meta.defaultDomain;
      }
      this.targetTagsText = meta.defaultTags.join(', ');
      this.targetForm.tags = [...meta.defaultTags];
    }
    if (clean === 'db_driver') {
      this.cargarDriversRegistrados();
    } else {
      this.targetForm.driver_id = '';
      delete this.targetFormErrors['driver_id'];
    }
    if (this.targetFormSubmitted) {
      this.validarTargetForm();
    }
  }

  public onDriverIdChange(driverId: any): void {
    const id = typeof driverId === 'string' ? driverId.trim() : String(driverId?.id || '').trim();
    this.targetForm.driver_id = id;
    const found = this.registeredDrivers.find((d) => d.id.toLowerCase() === id.toLowerCase());
    if (found && !this.isEditingTarget) {
      if (found.host && !this.targetForm.host?.trim()) {
        this.targetForm.host = found.host;
      }
      if (found.port) {
        this.targetForm.port = found.port;
      }
    }
    if (this.targetFormSubmitted) {
      this.validarTargetForm();
    }
  }

  public validarTargetForm(): boolean {
    const errs: Record<string, string> = {};
    const name = String(this.targetForm.name || '').trim();
    const host = String(this.targetForm.host || '').trim();
    const port = Number(this.targetForm.port);
    const proto = String(this.targetForm.protocol || 'ebcdic_echo').trim().toLowerCase();
    const driverId = String(this.targetForm.driver_id || '').trim();
    const slaG = Number(this.targetForm.sla_green_ms);
    const slaY = Number(this.targetForm.sla_yellow_ms);
    const l4 = Number(this.targetForm.l4_timeout_ms);
    const l7 = Number(this.targetForm.l7_timeout_ms);

    const reName = /^[A-Za-z0-9_.-]{2,64}$/;
    if (!name) {
      errs['name'] = 'El código del canal es obligatorio.';
    } else if (!reName.test(name)) {
      errs['name'] = 'Use 2–64 caracteres alfanuméricos, guión, punto o guión bajo (sin espacios).';
    }

    if (!host) {
      errs['host'] = 'El host o dirección IP es obligatorio.';
    } else if (/\s/.test(host) || /^https?:\/\//i.test(host)) {
      errs['host'] = 'Ingrese solo IP o hostname válido sin espacios ni http://.';
    }

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      errs['port'] = 'El puerto debe estar entre 1 y 65535.';
    }

    if (proto === 'db_driver') {
      if (!driverId) {
        errs['driver_id'] = 'Indique el driver_id registrado en Sandra.';
      } else if (!reName.test(driverId)) {
        errs['driver_id'] = 'driver_id inválido (solo letras, números, _, ., -).';
      }
    }

    if (!Number.isFinite(slaG) || slaG < 10) {
      errs['sla_green_ms'] = 'Mínimo 10 ms.';
    }
    if (!Number.isFinite(slaY) || slaY <= slaG) {
      errs['sla_yellow_ms'] = 'Debe ser mayor que SLA Verde.';
    }
    if (!Number.isFinite(l4) || l4 < 100) {
      errs['l4_timeout_ms'] = 'Mínimo 100 ms.';
    }
    if (!Number.isFinite(l7) || l7 < 100) {
      errs['l7_timeout_ms'] = 'Mínimo 100 ms.';
    }

    this.targetFormErrors = errs;
    return Object.keys(errs).length === 0;
  }

  private reconstruirSugerenciasCanales(): void {
    const domSet = new Set<string>([
      'Core Bancario',
      'Red de Cajeros (ATM)',
      'Transferencias',
      'Pagos',
      'Bases de datos',
      'Infraestructura',
      'Canales B2B',
      'Tarjetas',
    ]);
    const tagSet = new Set<string>([
      'AS400',
      'IBS',
      'ATM',
      'CORE',
      'B2B',
      'SFTP',
      'FTP',
      'SSH',
      'TELNET',
      'DB',
      'POSTGRES',
      'MYSQL',
      'ORACLE',
      'MSSQL',
      'MONGODB',
      'DB_DRIVER',
      'TLS',
      'CRITICO',
    ]);

    for (const s of this.services || []) {
      const dom = String(s?.target?.domain || '').trim();
      if (dom) domSet.add(dom);
      for (const tg of s?.target?.tags || []) {
        if (String(tg).trim()) tagSet.add(String(tg).trim());
      }
    }
    for (const t of this.activeRuleRead?.targets || []) {
      const dom = String(t?.domain || '').trim();
      if (dom) domSet.add(dom);
      for (const tg of t?.tags || []) {
        if (String(tg).trim()) tagSet.add(String(tg).trim());
      }
    }

    this.domainSuggestions = Array.from(domSet);
    this.tagSuggestions = Array.from(tagSet);

    const codeMap = new Map<string, { code: string; title: string; badge: string; tone: string }>();
    for (const p of this.channelPresets) {
      codeMap.set(p.name, {
        code: p.name,
        title: p.title,
        badge: this.getProtocolMeta(p.protocol).badge,
        tone: p.tone,
      });
    }
    for (const s of this.services || []) {
      const n = String(s?.target?.name || s?.service || '').trim();
      if (n && !codeMap.has(n)) {
        codeMap.set(n, {
          code: n,
          title: String(s?.target?.title || s?.target?.domain || 'Canal activo'),
          badge: this.getProtocolMeta(s?.target?.protocol).badge,
          tone: 'violet',
        });
      }
    }
    for (const t of this.activeRuleRead?.targets || []) {
      const n = String(t?.name || '').trim();
      if (n && !codeMap.has(n)) {
        codeMap.set(n, {
          code: n,
          title: String(t?.title || t?.domain || 'Canal en perfil'),
          badge: this.getProtocolMeta(t?.protocol).badge,
          tone: 'mint',
        });
      }
    }
    this.channelCodeSuggestions = Array.from(codeMap.values());
  }

  public onChannelCodeSelect(val: any): void {
    const code = typeof val === 'string' ? val.trim() : String(val?.code || '').trim();
    this.targetForm.name = code;
    const presetMatch = this.channelPresets.find((p) => p.name.toLowerCase() === code.toLowerCase());
    if (presetMatch && !this.isEditingTarget) {
      this.aplicarModeloCanal(presetMatch.id);
    }
    if (this.targetFormSubmitted) {
      this.validarTargetForm();
    }
  }

  public aplicarModeloCanal(presetId: string): void {
    const preset = this.channelPresets.find((p) => p.id === presetId);
    if (!preset) return;
    this.selectedChannelPresetId = preset.id;
    if (!this.isEditingTarget) {
      this.targetForm.name = preset.name;
    }
    this.targetForm.title = preset.title;
    this.targetForm.domain = preset.domain;
    this.targetForm.protocol = preset.protocol;
    this.targetForm.port = preset.port;
    this.targetForm.driver_id = preset.driver_id || '';
    this.targetForm.sla_green_ms = preset.sla_green_ms;
    this.targetForm.sla_yellow_ms = preset.sla_yellow_ms;
    this.targetForm.tags = [...preset.tags];
    this.targetTagsText = preset.tags.join(', ');
    if (preset.protocol === 'db_driver') {
      this.cargarDriversRegistrados();
    }
    if (this.targetFormSubmitted) {
      this.validarTargetForm();
    }
  }

  public aplicarCodigoSugerido(code: string): void {
    if (this.isEditingTarget) return;
    this.targetForm.name = code;
    if (this.targetFormSubmitted) {
      this.validarTargetForm();
    }
  }

  public abrirModalCrearTarget(archivo?: string): void {
    this.isEditingTarget = false;
    this.selectedChannelPresetId = '';
    this.targetFormSubmitted = false;
    this.targetFormErrors = {};
    this.modalTargetArchivo = archivo || this.selectedRuleFile || 'targets.json';
    this.targetForm = this.crearTargetVacio();
    this.targetTagsText = 'AS400, IBS';
    this.reconstruirSugerenciasCanales();
    this.cargarDriversRegistrados();
    this.openTargetModal();
  }

  public abrirModalEditarTarget(target: IBSTargetConfig | IBSServiceHealth, archivo?: string): void {
    this.isEditingTarget = true;
    this.targetFormSubmitted = false;
    this.targetFormErrors = {};
    this.modalTargetArchivo = archivo || this.selectedRuleFile || 'targets.json';
    const rawTarget: any = (target as IBSServiceHealth)?.target || target;
    const existing = (this.activeRuleRead?.targets || []).find(
      (t) => t.name.toLowerCase() === (rawTarget?.name || '').toLowerCase(),
    );
    const src: any = existing || rawTarget;
    const proto = String(src.protocol || 'ebcdic_echo').trim().toLowerCase() || 'ebcdic_echo';
    this.targetForm = {
      name: src.name || src.service || '',
      title: src.title || '',
      domain: src.domain || 'General',
      protocol: proto,
      driver_id: src.driver_id || '',
      host: src.host || '',
      port: Number(src.port || 8471),
      tls: Boolean(src.tls),
      tls_insecure_skip_verify: Boolean(src.tls_insecure_skip_verify),
      echo_request: src.echo_request || '',
      echo_expected: src.echo_expected || '',
      sla_green_ms: Number(src.sla_green_ms || 200),
      sla_yellow_ms: Number(src.sla_yellow_ms || 800),
      l4_timeout_ms: Number(src.l4_timeout_ms || 1500),
      l7_timeout_ms: Number(src.l7_timeout_ms || 2000),
      enabled: src.enabled !== false,
      tags: Array.isArray(src.tags) ? [...src.tags] : [],
    };
    this.targetTagsText = (this.targetForm.tags || []).join(', ');
    this.reconstruirSugerenciasCanales();
    this.cargarDriversRegistrados();
    this.openTargetModal();
  }

  public irAConfigurarPoliticasForenses(): void {
    this.modalService.dismissAll('navigate-forensic');
    this.router.navigate(['/security/rules']);
  }

  public abrirModalPoliticasSeguridad(modal: any): void {
    this.securityPolicyTab = 'allowlist';
    this.cargarPoliticasSeguridadIbs();
    this.modalService.dismissAll('switch-modal');
    this.modalService.open(modal, this.getModalBaseOptions('lg'));
  }

  private splitCsvList(val: string): string[] {
    return (val || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  private syncAllowlistEditFromPolicy(data: any): void {
    if (!data) return;
    this.ibsAllowlistEdit = {
      enforce: data?.enforce !== false,
      block_metadata_ips: data?.block_metadata_ips !== false,
      allow_loopback: Boolean(data?.allow_loopback),
      allow_private_ips: Boolean(data?.allow_private_ips),
      allowed_hosts_text: Array.isArray(data?.allowed_hosts) ? data.allowed_hosts.join(', ') : '',
      allowed_cidrs_text: Array.isArray(data?.allowed_cidrs) ? data.allowed_cidrs.join(', ') : '',
      allowed_ports_text: Array.isArray(data?.allowed_ports) ? data.allowed_ports.join(', ') : '',
      allowed_protocols: Array.isArray(data?.allowed_protocols) ? [...data.allowed_protocols] : [],
    };
  }

  private syncRbacEditFromPolicy(data: any): void {
    if (!data) return;
    const rolesSrc = data?.roles || {};
    const rolesOut: Record<string, { users_text: string; profiles_text: string; app_roles_text: string }> = {};
    for (const rk of this.ibsRbacRoleKeys) {
      const r = rolesSrc[rk] || {};
      rolesOut[rk] = {
        users_text: Array.isArray(r.users) ? r.users.join(', ') : '',
        profiles_text: Array.isArray(r.profiles) ? r.profiles.join(', ') : '',
        app_roles_text: Array.isArray(r.app_roles) ? r.app_roles.join(', ') : '',
      };
    }
    this.ibsRbacEdit = {
      enforce: data?.enforce !== false,
      audit_only: Boolean(data?.audit_only),
      domain_system_id: String(data?.domain_system_id || 'sandra.app.consola'),
      dominio_acceso_map: {
        SOLO_LECTURA: data?.dominio_acceso_map?.SOLO_LECTURA || 'observador',
        DELEGADO: data?.dominio_acceso_map?.DELEGADO || 'operador_noc',
        LECTURA_ESCRITURA: data?.dominio_acceso_map?.LECTURA_ESCRITURA || 'editor_reglas',
      },
      roles: rolesOut,
      updated_at: String(data?.updated_at || ''),
    };
  }

  public cargarPoliticasSeguridadIbs(): void {
    this.isLoadingSecurityPolicies = true;
    this.ibsAllowlistError = '';
    this.ibsRbacError = '';

    forkJoin({
      allowlist: this.apiService.ForensicRead('ibs_allowlist.json').pipe(
        catchError((err) => {
          this.ibsAllowlistError =
            err?.error?.msj || err?.error?.error || 'No se encontró ibs_allowlist.json en políticas forenses.';
          return of(null);
        }),
      ),
      rbac: this.apiService.ForensicRead('ibs_rbac.json').pipe(
        catchError((err) => {
          this.ibsRbacError =
            err?.error?.msj || err?.error?.error || 'No se encontró ibs_rbac.json en políticas forenses.';
          return of(null);
        }),
      ),
    }).subscribe(({ allowlist, rbac }) => {
      this.isLoadingSecurityPolicies = false;
      try {
        this.ibsAllowlistPolicy = allowlist?.contenido ? JSON.parse(allowlist.contenido) : null;
        if (this.ibsAllowlistPolicy) this.syncAllowlistEditFromPolicy(this.ibsAllowlistPolicy);
      } catch {
        this.ibsAllowlistPolicy = null;
        this.ibsAllowlistError = 'El archivo ibs_allowlist.json contiene JSON inválido.';
      }
      try {
        this.ibsRbacPolicy = rbac?.contenido ? JSON.parse(rbac.contenido) : null;
        if (this.ibsRbacPolicy) this.syncRbacEditFromPolicy(this.ibsRbacPolicy);
      } catch {
        this.ibsRbacPolicy = null;
        this.ibsRbacError = 'El archivo ibs_rbac.json contiene JSON inválido.';
      }
      this.cdr.detectChanges();
    });
  }

  public toggleIbsAllowlistProto(proto: string): void {
    const idx = this.ibsAllowlistEdit.allowed_protocols.indexOf(proto);
    if (idx >= 0) {
      this.ibsAllowlistEdit.allowed_protocols.splice(idx, 1);
    } else {
      this.ibsAllowlistEdit.allowed_protocols.push(proto);
    }
  }

  public heredarCanalesEnAllowlist(): void {
    const hostsSet = new Set<string>(this.splitCsvList(this.ibsAllowlistEdit.allowed_hosts_text));
    const portsSet = new Set<string>(this.splitCsvList(this.ibsAllowlistEdit.allowed_ports_text));
    const protosSet = new Set<string>(this.ibsAllowlistEdit.allowed_protocols || []);

    const sources: IBSTargetConfig[] = [
      ...(this.services || []).map((s) => s?.target).filter(Boolean) as IBSTargetConfig[],
      ...(this.activeRuleRead?.targets || []),
    ];

    let added = 0;
    for (const t of sources) {
      const h = String(t?.host || '').trim();
      const p = t?.port ? String(t.port).trim() : '';
      const pr = String(t?.protocol || 'ebcdic_echo').trim().toLowerCase();
      if (h && !hostsSet.has(h)) {
        hostsSet.add(h);
        added++;
      }
      if (p && !portsSet.has(p)) {
        portsSet.add(p);
      }
      if (pr && !protosSet.has(pr)) {
        protosSet.add(pr);
      }
    }

    this.ibsAllowlistEdit.allowed_hosts_text = Array.from(hostsSet).join(', ');
    this.ibsAllowlistEdit.allowed_ports_text = Array.from(portsSet).join(', ');
    this.ibsAllowlistEdit.allowed_protocols = Array.from(protosSet);
    this.utilservice.AlertMini(
      'top-end',
      'info',
      `Reglas heredadas de ${sources.length} canal(es) activos (${added} host(s) nuevos).`,
      2600,
    );
  }

  public crearPlantillaAllowlist(): void {
    this.ibsAllowlistPolicy = {
      enforce: true,
      block_metadata_ips: true,
      allow_loopback: false,
      allow_private_ips: false,
      allowed_hosts: ['10.112.2.50', 'as400.bdt.com.ve'],
      allowed_cidrs: ['10.112.0.0/16'],
      allowed_ports: ['21', '22', '23', '1433', '1521', '3306', '5432', '8471', '9001-9060', '27017'],
      allowed_protocols: [
        'ebcdic_echo',
        'tcp_only',
        'tls_handshake',
        'ftp',
        'sftp',
        'telnet',
        'postgres',
        'mysql',
        'mongodb',
        'mssql',
        'oracle',
        'db_driver',
      ],
    };
    this.ibsAllowlistError = '';
    this.syncAllowlistEditFromPolicy(this.ibsAllowlistPolicy);
    this.heredarCanalesEnAllowlist();
  }

  public guardarAllowlistEnCaliente(): void {
    const payload = {
      enforce: Boolean(this.ibsAllowlistEdit.enforce),
      block_metadata_ips: Boolean(this.ibsAllowlistEdit.block_metadata_ips),
      allow_loopback: Boolean(this.ibsAllowlistEdit.allow_loopback),
      allow_private_ips: Boolean(this.ibsAllowlistEdit.allow_private_ips),
      allowed_hosts: this.splitCsvList(this.ibsAllowlistEdit.allowed_hosts_text),
      allowed_cidrs: this.splitCsvList(this.ibsAllowlistEdit.allowed_cidrs_text),
      allowed_ports: this.splitCsvList(this.ibsAllowlistEdit.allowed_ports_text),
      allowed_protocols: [...this.ibsAllowlistEdit.allowed_protocols],
    };
    this.isSavingSecurityPolicy = true;
    this.apiService
      .ForensicEdit('ibs_allowlist.json', { contenido: JSON.stringify(payload, null, 2) })
      .subscribe({
        next: (resp) => {
          this.isSavingSecurityPolicy = false;
          this.ibsAllowlistPolicy = payload;
          this.ibsAllowlistError = '';
          this.utilservice.AlertMini(
            'top-end',
            'success',
            resp?.msj || 'ibs_allowlist.json guardado y recargado en caliente',
            2800,
          );
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isSavingSecurityPolicy = false;
          this.utilservice.AlertMini(
            'top-end',
            'error',
            err?.error?.msj || err?.error?.error || 'Error guardando ibs_allowlist.json',
            3500,
          );
          this.cdr.detectChanges();
        },
      });
  }

  public crearPlantillaRbac(): void {
    this.ibsRbacPolicy = {
      enforce: true,
      audit_only: false,
      domain_system_id: 'sandra.app.consola',
      dominio_acceso_map: {
        SOLO_LECTURA: 'observador',
        DELEGADO: 'operador_noc',
        LECTURA_ESCRITURA: 'editor_reglas',
      },
      roles: {
        observador: { users: [], profiles: ['Observador', 'Auditor'], app_roles: ['observador'] },
        operador_noc: { users: [], profiles: ['Operador NOC', 'Operador'], app_roles: ['operador_noc'] },
        editor_reglas: { users: [], profiles: ['Editor IBS', 'Programador'], app_roles: ['editor_reglas'] },
        administrador: { users: ['root', 'xterm'], profiles: ['Administrador'], app_roles: ['administrador'] },
      },
      updated_at: new Date().toISOString(),
    };
    this.ibsRbacError = '';
    this.syncRbacEditFromPolicy(this.ibsRbacPolicy);
  }

  public guardarRbacEnCaliente(): void {
    const rolesPayload: Record<string, any> = {};
    for (const rk of this.ibsRbacRoleKeys) {
      const r = this.ibsRbacEdit.roles[rk] || { users_text: '', profiles_text: '', app_roles_text: '' };
      rolesPayload[rk] = {
        users: this.splitCsvList(r.users_text),
        profiles: this.splitCsvList(r.profiles_text),
        app_roles: this.splitCsvList(r.app_roles_text),
      };
    }
    const payload = {
      enforce: Boolean(this.ibsRbacEdit.enforce),
      audit_only: Boolean(this.ibsRbacEdit.audit_only),
      domain_system_id: (this.ibsRbacEdit.domain_system_id || 'sandra.app.consola').trim(),
      dominio_acceso_map: { ...this.ibsRbacEdit.dominio_acceso_map },
      roles: rolesPayload,
      updated_at: new Date().toISOString(),
    };
    this.isSavingSecurityPolicy = true;
    this.apiService
      .ForensicEdit('ibs_rbac.json', { contenido: JSON.stringify(payload, null, 2) })
      .subscribe({
        next: (resp) => {
          this.isSavingSecurityPolicy = false;
          this.ibsRbacPolicy = payload;
          this.ibsRbacEdit.updated_at = payload.updated_at;
          this.ibsRbacError = '';
          this.utilservice.AlertMini(
            'top-end',
            'success',
            resp?.msj || 'ibs_rbac.json guardado y recargado en caliente',
            2800,
          );
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isSavingSecurityPolicy = false;
          this.utilservice.AlertMini(
            'top-end',
            'error',
            err?.error?.msj || err?.error?.error || 'Error guardando ibs_rbac.json',
            3500,
          );
          this.cdr.detectChanges();
        },
      });
  }

  private openTargetModal(): void {
    if (this.modalTargetTemplate) {
      this.modalService.dismissAll('switch-modal');
      const opts = this.getModalBaseOptions('xl');
      opts.windowClass = 'fondo-modal ibs-studio-modal ibs-modal-wide';
      this.modalService.open(this.modalTargetTemplate, opts);
    }
  }

  public guardarTargetModal(): void {
    this.targetFormSubmitted = true;
    if (!this.validarTargetForm()) {
      this.utilservice.AlertMini('top-end', 'warning', 'Revise los campos marcados en rojo antes de guardar.', 2800);
      this.cdr.detectChanges();
      return;
    }

    const tags = Array.isArray(this.targetForm.tags) && this.targetForm.tags.length > 0
      ? this.targetForm.tags.map((t) => String(t).trim()).filter(Boolean)
      : (this.targetTagsText || '')
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);

    const proto = String(this.targetForm.protocol || 'ebcdic_echo').trim().toLowerCase() || 'ebcdic_echo';
    const payload: IBSTargetConfig = {
      name: this.targetForm.name.trim(),
      title: (this.targetForm.title || '').trim(),
      domain: (this.targetForm.domain || 'General').trim(),
      protocol: proto,
      host: this.targetForm.host.trim(),
      port: Number(this.targetForm.port),
      sla_green_ms: Number(this.targetForm.sla_green_ms || 200),
      sla_yellow_ms: Number(this.targetForm.sla_yellow_ms || 800),
      l4_timeout_ms: Number(this.targetForm.l4_timeout_ms || 1500),
      l7_timeout_ms: Number(this.targetForm.l7_timeout_ms || 2000),
      enabled: this.targetForm.enabled !== false,
      tags,
    };

    if (this.targetForm.tls) {
      payload.tls = true;
      if (this.targetForm.tls_insecure_skip_verify) {
        payload.tls_insecure_skip_verify = true;
      }
    }
    if (proto === 'db_driver' && this.targetForm.driver_id?.trim()) {
      payload.driver_id = this.targetForm.driver_id.trim();
    }
    if (proto === 'ebcdic_echo') {
      if (this.targetForm.echo_request?.trim()) {
        payload.echo_request = this.targetForm.echo_request.trim();
      }
      if (this.targetForm.echo_expected?.trim()) {
        payload.echo_expected = this.targetForm.echo_expected.trim();
      }
    }

    this.isSavingTarget = true;
    this.apiService.IBSRulesAddTarget(this.modalTargetArchivo, { target: payload }).subscribe({
      next: (res) => {
        this.isSavingTarget = false;
        this.modalService.dismissAll();
        this.ruleReadCache.delete(this.modalTargetArchivo);
        this.registrarEvento('INFO', payload.name, `Target guardado en ${this.modalTargetArchivo}`, 'RULES');
        this.utilservice.AlertMini('top-end', 'success', res?.message || `Target ${payload.name} guardado`, 2500);
        this.cargarListaReglas(false, true);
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
            this.ruleReadCache.delete(this.selectedRuleFile);
            this.registrarEvento('INFO', targetName, `Canal eliminado de ${this.selectedRuleFile}`, 'RULES');
            this.utilservice.AlertMini('top-end', 'success', res?.message || `Canal ${targetName} eliminado`, 2500);
            this.cargarListaReglas(false, true);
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
    this.recomputeNetworkIntelligence();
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

  // =========================================================================
  // MOTOR DE GRÁFICA ÚNICA SINCRONIZADA DE LATIDOS (ESCALA DE GRISES)
  // =========================================================================

  public ecgPaused: boolean = false;
  public ecgScopeMode: 'domains' | 'services' = 'domains';
  public ecgFocusChannel: string | null = null;
  public ecgHiddenChannels = new Set<string>();
  public ecgHoverIndex: number | null = null;

  private _ecgClockTimer: any = null;
  private _ecgTickSeq: number = 0;
  public readonly ECG_MAX_TICKS = 30;
  public ecgCycleSec: number = 1;
  public ecgCycleProgressPct: number = 0;
  private readonly ECG_COLOR_PALETTE = [
    '#10b981', // Esmeralda
    '#6366f1', // Índigo
    '#0ea5e9', // Cielo
    '#f59e0b', // Ámbar
    '#f43f5e', // Rosa/Carmín
    '#8b5cf6', // Violeta
    '#14b8a6', // Turquesa
    '#f97316', // Naranja
    '#3b82f6', // Azul
    '#ec4899', // Magenta
    '#84cc16', // Lima
    '#06b6d4', // Cian
  ];
  private readonly ECG_DASH_PATTERNS = ['', '', '', '', '', '', '7 3', '4 3', '10 3 2 3', '', '', '5 3'];

  public ecgTimeline: Array<{
    ts: string;
    fleetAvgL7: number;
    fleetMaxL7: number;
    byDomain: Record<string, { avgL7: number; state: IBSSignalLevel; count: number }>;
    byService: Record<string, { l7: number; state: IBSSignalLevel; domain: string }>;
  }> = [];

  public ecgChartSeries: Array<{
    id: string;
    label: string;
    count: number;
    currentMs: number;
    maxMs: number;
    state: IBSSignalLevel;
    stroke: string;
    dash: string;
    path: string;
    lastX: number;
    lastY: number;
  }> = [];

  public ecgFleetAvgPath: string = '';
  public ecgFleetAreaPath: string = '';
  public ecgYMaxMs: number = 400;
  public ecgYAxisTicks: Array<{ label: string; y: number }> = [];
  public ecgXAxisTicks: Array<{ label: string; x: number }> = [];
  public ecgLastSyncClock: string = '--:--:--';

  private iniciarRelojEcgSincronizado(): void {
    this.detenerRelojEcgSincronizado();
    this._ecgClockTimer = setInterval(() => {
      if (this.activeTab === 'noc' && this.profile.nocView === 'heartbeat' && !this.ecgPaused && this.services.length > 0) {
        this.registrarMuestraEcg(this.services, true);
        this.cdr.detectChanges();
      }
    }, 1000);
  }

  private detenerRelojEcgSincronizado(): void {
    if (this._ecgClockTimer) {
      clearInterval(this._ecgClockTimer);
      this._ecgClockTimer = null;
    }
  }

  public toggleEcgPause(): void {
    this.ecgPaused = !this.ecgPaused;
    this.cdr.detectChanges();
  }

  public setEcgScopeMode(mode: 'domains' | 'services'): void {
    this.ecgScopeMode = mode;
    this.ecgFocusChannel = null;
    this.recalcularGraficaEcgUnificada();
  }

  public toggleEcgChannelVisibility(channelId: string): void {
    if (this.ecgHiddenChannels.has(channelId)) {
      this.ecgHiddenChannels.delete(channelId);
    } else {
      this.ecgHiddenChannels.add(channelId);
    }
    this.recalcularGraficaEcgUnificada();
  }

  public mostrarTodosCanalesEcg(): void {
    this.ecgHiddenChannels.clear();
    this.ecgFocusChannel = null;
    this.recalcularGraficaEcgUnificada();
  }

  public onEcgChartMouseMove(event: MouseEvent): void {
    const target = event.currentTarget as SVGSVGElement | null;
    if (!target || this.ecgTimeline.length < 2) return;
    const rect = target.getBoundingClientRect();
    const relX = (event.clientX - rect.left) / Math.max(1, rect.width);
    const padLeft = 46 / 900;
    const padRight = 18 / 900;
    const norm = Math.max(0, Math.min(1, (relX - padLeft) / (1 - padLeft - padRight)));
    this.ecgHoverIndex = Math.round(norm * (this.ecgTimeline.length - 1));
  }

  public onEcgChartMouseLeave(): void {
    this.ecgHoverIndex = null;
  }

  public get ecgHoverTick() {
    if (this.ecgHoverIndex === null || this.ecgHoverIndex < 0 || this.ecgHoverIndex >= this.ecgTimeline.length) {
      return null;
    }
    return this.ecgTimeline[this.ecgHoverIndex];
  }

  public get ecgHoverX(): number {
    if (this.ecgHoverIndex === null || this.ecgTimeline.length < 2) return 46;
    const plotW = 900 - 46 - 18;
    return 46 + (this.ecgHoverIndex / (this.ecgTimeline.length - 1)) * plotW;
  }

  public get ecgFleetBpm(): number {
    if (this.countTotal === 0) return 0;
    if (this.globalSignalLevel === 'RED' && this.countRed >= this.countTotal) return 0;
    if (this.globalSignalLevel === 'RED') return 142;
    if (this.globalSignalLevel === 'ORANGE') return 126;
    if (this.globalSignalLevel === 'YELLOW') return 102;
    return 68 + Math.min(18, Math.round(this.avgLatencyMs / 40));
  }

  public get ecgRhythmLabel(): string {
    if (this.countTotal === 0) return 'SIN SEÑAL';
    if (this.globalSignalLevel === 'RED' && this.countRed >= this.countTotal) return 'ASISTOLIA L4';
    if (this.globalSignalLevel === 'RED') return 'ALERTA CRÍTICA L4';
    if (this.globalSignalLevel === 'ORANGE') return 'ARRITMIA MSGW';
    if (this.globalSignalLevel === 'YELLOW') return 'TAQUICARDIA SLA';
    return 'RITMO SINUSAL';
  }

  public get ecgMaxFleetMs(): number {
    if (this.services.length === 0) return 0;
    let mx = 0;
    for (const s of this.services) {
      const l = this.getL7Latency(s);
      if (l > mx) mx = l;
    }
    return Math.round(mx);
  }

  private registrarMuestraEcg(list: IBSServiceHealth[], advanceClock: boolean = false): void {
    if (this.ecgPaused || !Array.isArray(list) || list.length === 0) return;

    const nowMs = Date.now();
    const formatClock = (ms: number) =>
      new Date(ms).toLocaleTimeString('es-ES', { hour12: false });
    const nowStr = formatClock(nowMs);
    const domAgg = new Map<string, { sumL7: number; count: number; worst: IBSSignalLevel }>();
    const byService: Record<string, { l7: number; state: IBSSignalLevel; domain: string }> = {};

    const prio = (l: IBSSignalLevel) => (l === 'RED' ? 4 : l === 'ORANGE' ? 3 : l === 'YELLOW' ? 2 : 1);
    let sumL7 = 0;
    let maxL7 = 0;

    list.forEach((svc) => {
      const name = this.getServiceName(svc);
      const dom = this.getServiceDomain(svc) || 'General';
      const l7 = this.getL7Latency(svc);
      const state = this.normalizeState(svc);

      sumL7 += l7;
      if (l7 > maxL7) maxL7 = l7;
      byService[name] = { l7: Math.round(l7), state, domain: dom };

      const cur = domAgg.get(dom) || { sumL7: 0, count: 0, worst: 'GREEN' as IBSSignalLevel };
      cur.sumL7 += l7;
      cur.count += 1;
      if (prio(state) > prio(cur.worst)) cur.worst = state;
      domAgg.set(dom, cur);
    });

    const byDomain: Record<string, { avgL7: number; state: IBSSignalLevel; count: number }> = {};
    domAgg.forEach((v, k) => {
      byDomain[k] = {
        avgL7: Math.round(v.sumL7 / Math.max(1, v.count)),
        state: v.worst,
        count: v.count,
      };
    });

    const tick = {
      ts: nowStr,
      fleetAvgL7: Math.round(sumL7 / Math.max(1, list.length)),
      fleetMaxL7: Math.round(maxL7),
      byDomain,
      byService,
    };

    // Inicializar ventana completa de 30s con marcas reales hacia atrás (T-29s .. AHORA)
    if (this.ecgTimeline.length === 0) {
      for (let i = this.ECG_MAX_TICKS - 1; i >= 0; i--) {
        this.ecgTimeline.push({
          ...tick,
          ts: formatClock(nowMs - i * 1000),
        });
      }
      this._ecgTickSeq = 0;
    } else if (advanceClock) {
      // Solo el reloj maestro 1s avanza la línea de tiempo para cumplir el ciclo completo 100%
      this.ecgTimeline.push(tick);
      if (this.ecgTimeline.length > this.ECG_MAX_TICKS) {
        this.ecgTimeline.shift();
      }
      this._ecgTickSeq++;
    } else {
      // Un snapshot intermedio actualiza los valores del instante actual sin romper el ciclo del reloj
      this.ecgTimeline[this.ecgTimeline.length - 1] = {
        ...tick,
        ts: this.ecgTimeline[this.ecgTimeline.length - 1].ts,
      };
    }

    this.ecgCycleSec = (this._ecgTickSeq % this.ECG_MAX_TICKS) + 1;
    this.ecgCycleProgressPct = Math.round((this.ecgCycleSec / this.ECG_MAX_TICKS) * 100);
    this.ecgLastSyncClock = this.ecgTimeline[this.ecgTimeline.length - 1]?.ts || nowStr;
    this.recalcularGraficaEcgUnificada();
  }

  private recalcularGraficaEcgUnificada(): void {
    const ticks = this.ecgTimeline;
    if (ticks.length === 0) {
      this.ecgChartSeries = [];
      this.ecgFleetAvgPath = '';
      return;
    }

    const W = 900;
    const H = 290;
    const padL = 46;
    const padR = 18;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const latest = ticks[ticks.length - 1];
    const channelKeys =
      this.ecgScopeMode === 'domains'
        ? Object.keys(latest.byDomain).sort((a, b) => a.localeCompare(b))
        : Object.keys(latest.byService).sort((a, b) => a.localeCompare(b));

    // Calcular escala Y sincronizada para todas las series visibles
    let maxVal = 120;
    ticks.forEach((t) => {
      if (t.fleetAvgL7 > maxVal) maxVal = t.fleetAvgL7;
      channelKeys.forEach((k) => {
        if (this.ecgHiddenChannels.has(k)) return;
        const val = this.ecgScopeMode === 'domains' ? (t.byDomain[k]?.avgL7 ?? 0) : (t.byService[k]?.l7 ?? 0);
        if (val > maxVal) maxVal = val;
      });
    });
    const yMax = Math.ceil((maxVal * 1.18) / 50) * 50;
    this.ecgYMaxMs = Math.max(100, yMax);

    const xOf = (idx: number) =>
      ticks.length <= 1 ? padL + plotW : padL + (idx / (ticks.length - 1)) * plotW;
    const yOf = (ms: number) => {
      const clamped = Math.max(0, Math.min(this.ecgYMaxMs, ms));
      return padT + plotH - (clamped / this.ecgYMaxMs) * plotH;
    };

    // Ticks eje Y
    this.ecgYAxisTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
      const val = Math.round(this.ecgYMaxMs * f);
      return { label: `${val}`, y: yOf(val) };
    });

    // Ticks eje X sincronizados
    const xCount = Math.min(6, ticks.length);
    this.ecgXAxisTicks = [];
    for (let i = 0; i < xCount; i++) {
      const idx = xCount <= 1 ? 0 : Math.round((i / (xCount - 1)) * (ticks.length - 1));
      this.ecgXAxisTicks.push({ label: ticks[idx].ts, x: xOf(idx) });
    }

    // Construir trazo con pulso cardíaco fluido sincronizado para una serie de valores
    const buildCardiacSeriesPath = (
      values: number[],
      state: IBSSignalLevel = 'GREEN',
      phaseOffset: number = 0,
    ): { path: string; lastX: number; lastY: number } => {
      if (values.length === 0) return { path: '', lastX: padL, lastY: yOf(0) };
      const pts: string[] = [];
      let lastX = xOf(0);
      let lastY = yOf(values[0]);
      pts.push(`M ${lastX.toFixed(1)} ${lastY.toFixed(1)}`);

      const isFlatline = state === 'RED';
      const isArrhythmia = state === 'ORANGE';
      const isTachy = state === 'YELLOW';

      for (let i = 1; i < values.length; i++) {
        const x0 = xOf(i - 1);
        const x1 = xOf(i);
        const y0 = yOf(values[i - 1]);
        const y1 = yOf(values[i]);
        const dx = x1 - x0;
        const midY = (y0 + y1) / 2;

        if (isFlatline || (values[i] <= 0 && values[i - 1] <= 0)) {
          pts.push(`L ${x1.toFixed(1)} ${y1.toFixed(1)}`);
        } else {
          // Pulso QRS dinámico sincronizado con la fase del reloj
          const beatPhase = (i + this._ecgTickSeq + phaseOffset) % (isTachy ? 2 : 3);
          const isMainBeat = beatPhase === 0 || isArrhythmia;
          const baseSpike = isArrhythmia ? 16 : isTachy ? 14 : isMainBeat ? 12 : 4;
          const spike = Math.min(22, baseSpike + Math.abs(y1 - y0) * 0.25);

          if (isArrhythmia) {
            pts.push(`L ${(x0 + dx * 0.25).toFixed(1)} ${Math.max(padT, midY - spike * 0.7).toFixed(1)}`);
            pts.push(`L ${(x0 + dx * 0.50).toFixed(1)} ${Math.min(padT + plotH, midY + spike * 0.45).toFixed(1)}`);
            pts.push(`L ${(x0 + dx * 0.75).toFixed(1)} ${Math.max(padT, midY - spike * 0.95).toFixed(1)}`);
            pts.push(`L ${x1.toFixed(1)} ${y1.toFixed(1)}`);
          } else if (isMainBeat) {
            pts.push(`L ${(x0 + dx * 0.22).toFixed(1)} ${midY.toFixed(1)}`);
            pts.push(`L ${(x0 + dx * 0.34).toFixed(1)} ${Math.min(padT + plotH, midY + spike * 0.32).toFixed(1)}`);
            pts.push(`L ${(x0 + dx * 0.48).toFixed(1)} ${Math.max(padT, midY - spike).toFixed(1)}`);
            pts.push(`L ${(x0 + dx * 0.62).toFixed(1)} ${Math.min(padT + plotH, midY + spike * 0.48).toFixed(1)}`);
            pts.push(`L ${(x0 + dx * 0.76).toFixed(1)} ${midY.toFixed(1)}`);
            pts.push(`L ${x1.toFixed(1)} ${y1.toFixed(1)}`);
          } else {
            pts.push(`L ${(x0 + dx * 0.5).toFixed(1)} ${Math.max(padT, midY - spike * 0.45).toFixed(1)}`);
            pts.push(`L ${x1.toFixed(1)} ${y1.toFixed(1)}`);
          }
        }
        lastX = x1;
        lastY = y1;
      }
      return { path: pts.join(' '), lastX, lastY };
    };

    // Trazo promedio global de la flota + área suave
    const fleetBuilt = buildCardiacSeriesPath(
      ticks.map((t) => t.fleetAvgL7),
      this.globalSignalLevel,
      0,
    );
    this.ecgFleetAvgPath = fleetBuilt.path;
    const baseBottom = (padT + plotH).toFixed(1);
    this.ecgFleetAreaPath = fleetBuilt.path
      ? `${fleetBuilt.path} L ${fleetBuilt.lastX.toFixed(1)} ${baseBottom} L ${xOf(0).toFixed(1)} ${baseBottom} Z`
      : '';

    // Series por dominio global o por todos los servicios con color distintivo
    this.ecgChartSeries = channelKeys.map((key, idx) => {
      const vals = ticks.map((t) =>
        this.ecgScopeMode === 'domains' ? (t.byDomain[key]?.avgL7 ?? 0) : (t.byService[key]?.l7 ?? 0),
      );
      const maxMs = Math.max(...vals, 0);
      const currentMs = vals[vals.length - 1] ?? 0;
      const meta = this.ecgScopeMode === 'domains' ? latest.byDomain[key] : latest.byService[key];
      const st = (meta?.state || 'GREEN') as IBSSignalLevel;
      const built = buildCardiacSeriesPath(vals, st, idx % 3);

      return {
        id: key,
        label: key,
        count: this.ecgScopeMode === 'domains' ? (latest.byDomain[key]?.count ?? 1) : 1,
        currentMs,
        maxMs,
        state: st,
        stroke: this.ECG_COLOR_PALETTE[idx % this.ECG_COLOR_PALETTE.length],
        dash: this.ECG_DASH_PATTERNS[idx % this.ECG_DASH_PATTERNS.length],
        path: built.path,
        lastX: built.lastX,
        lastY: built.lastY,
      };
    });
  }

  // =========================================================================
  // ASOCIACIÓN INTELIGENTE Y DINÁMICA DE ICONOS BANCARIOS (DOMINIOS / SERVICIOS)
  // =========================================================================

  private _iconCache = new Map<string, { url: string; tone: string; label: string }>();

  private readonly _bankingIconRules: Array<{
    file: string;
    tone: string;
    label: string;
    keywords: string[];
  }> = [
    {
      file: 'cards-pos.svg',
      tone: 'tone-indigo',
      label: 'Tarjetas / POS',
      keywords: ['tarjeta', 'card', 'tdc', 'tdd', 'visa', 'master', 'pos', 'tpv', 'punto', 'pinpad', 'debito', 'credito'],
    },
    {
      file: 'transfers-pagos.svg',
      tone: 'tone-teal',
      label: 'Pagos / Transferencias',
      keywords: ['pago', 'transf', 'p2p', 'p2c', 'c2p', 'ach', 'swift', 'camara', 'compens', 'remesa', 'movil', 'instant', 'pago_movil'],
    },
    {
      file: 'accounts-wallet.svg',
      tone: 'tone-emerald',
      label: 'Cuentas / Saldos',
      keywords: ['cuenta', 'saldo', 'movim', 'ahorro', 'corriente', 'deposito', 'cheque', 'balance', 'cta', 'wallet', 'billetera'],
    },
    {
      file: 'atm-cash.svg',
      tone: 'tone-mint',
      label: 'Cajeros / Efectivo',
      keywords: ['atm', 'cajero', 'efectivo', 'taquilla', 'retiro', 'boveda', 'cash', 'caja', 'agencia', 'sucursal'],
    },
    {
      file: 'loans-credit.svg',
      tone: 'tone-amber',
      label: 'Préstamos / Cartera',
      keywords: ['prestamo', 'loan', 'hipotec', 'cartera', 'financ', 'microcred', 'cuota', 'interes', 'amortiz'],
    },
    {
      file: 'fx-currency.svg',
      tone: 'tone-gold',
      label: 'Divisas / Tesorería',
      keywords: ['divisa', 'cambio', 'fx', 'dolar', 'usd', 'eur', 'euro', 'tesorer', 'mesa', 'bcv', 'moneda', 'interbanc'],
    },
    {
      file: 'clients-kyc.svg',
      tone: 'tone-sky',
      label: 'Clientes / KYC',
      keywords: ['cliente', 'kyc', 'persona', 'juridic', 'afiliac', 'onboard', 'cedula', 'rif', 'perfil', 'cif', 'usuario'],
    },
    {
      file: 'security-auth.svg',
      tone: 'tone-rose',
      label: 'Seguridad / Auth',
      keywords: ['segur', 'auth', 'token', 'otp', 'clave', 'biometr', 'fraude', 'waf', 'login', 'sesion', 'llave', 'cifra', 'riesgo'],
    },
    {
      file: 'mobile-digital.svg',
      tone: 'tone-violet',
      label: 'Banca Digital / App',
      keywords: ['app', 'digital', 'web', 'portal', 'online', 'linea', 'omnicanal', 'internet', 'canal', 'mobile'],
    },
    {
      file: 'payroll-corp.svg',
      tone: 'tone-slate',
      label: 'Empresas / Nómina',
      keywords: ['empresa', 'nomina', 'corp', 'comercio', 'proveedor', 'pyme', 'lote', 'masivo'],
    },
    {
      file: 'billing-tax.svg',
      tone: 'tone-orange',
      label: 'Recaudación / Impuestos',
      keywords: ['factur', 'recaud', 'impuesto', 'cobranz', 'servicio', 'tributo', 'seniat', 'recibo', 'cantv', 'corpoelec'],
    },
    {
      file: 'reports-audit.svg',
      tone: 'tone-blue',
      label: 'Reportes / Auditoría',
      keywords: ['report', 'audit', 'contab', 'concil', 'estadist', 'regulat', 'sudeban', 'balance', 'cierre'],
    },
    {
      file: 'alerts-msg.svg',
      tone: 'tone-cyan',
      label: 'Notificaciones / SMS',
      keywords: ['notif', 'sms', 'correo', 'mail', 'alert', 'mensaj', 'push', 'whatsapp', 'aviso'],
    },
    {
      file: 'invest-vault.svg',
      tone: 'tone-emerald',
      label: 'Inversiones / Valores',
      keywords: ['invers', 'plazo', 'fideicom', 'valor', 'custodia', 'patrimonio', 'bono', 'titulo'],
    },
    {
      file: 'database-ledger.svg',
      tone: 'tone-slate',
      label: 'Base de Datos / Ledger',
      keywords: ['db2', 'sql', 'mongo', 'postgres', 'mysql', 'base', 'datos', 'ledger', 'maestro', 'catalogo'],
    },
    {
      file: 'api-gateway.svg',
      tone: 'tone-indigo',
      label: 'API / Switch / Gateway',
      keywords: ['api', 'gateway', 'switch', 'conect', 'bus', 'integr', 'webhook', 'socket', 'bridge', 'iso8583', 'rest', 'grpc'],
    },
    {
      file: 'mainframe-as400.svg',
      tone: 'tone-slate',
      label: 'AS400 / Mainframe',
      keywords: ['as400', 'ibm', 'mainframe', 'host', 'subsistema', 'batch', 'cola', 'msgw', 'rpg', 'cobol'],
    },
  ];

  private resolveBankingIconByText(rawText: string): { url: string; tone: string; label: string } {
    const key = (rawText || 'core').trim().toLowerCase();
    const cached = this._iconCache.get(key);
    if (cached) return cached;

    const norm = key
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9_\s]/g, ' ');

    let matched = {
      url: 'assets/images/ibs-icons/bank-core.svg',
      tone: 'tone-lavender',
      label: 'Core Bancario',
    };

    for (const rule of this._bankingIconRules) {
      if (rule.keywords.some((kw) => norm.includes(kw))) {
        matched = {
          url: `assets/images/ibs-icons/${rule.file}`,
          tone: rule.tone,
          label: rule.label,
        };
        break;
      }
    }

    this._iconCache.set(key, matched);
    return matched;
  }

  public getDomainIconMeta(domain: string): { url: string; tone: string; label: string } {
    return this.resolveBankingIconByText(domain || 'core');
  }

  public getServiceIconMeta(svc: any): { url: string; tone: string; label: string } {
    const combined = [
      svc?.title || svc?.description || '',
      svc?.name || svc?.service || '',
      svc?.domain || '',
      Array.isArray(svc?.tags) ? svc.tags.join(' ') : '',
    ].join(' ');
    return this.resolveBankingIconByText(combined);
  }

  // =========================================================================
  // HISTORIAL SQLITE WAL (/v1/api/ibs/history/*)
  // =========================================================================
  public setHistoryMode(mode: 'pulses' | 'transitions' | 'hourly'): void {
    this.historyMode = mode;
    this.cargarHistorialIBS();
  }

  public cargarHistorialIBS(): void {
    this.historyLoading = true;
    this.historyError = '';
    this.historyDisabledHint = false;
    const target = (this.historyTarget || '').trim() || undefined;

    let req$;
    if (this.historyMode === 'pulses') {
      req$ = this.apiService.IBSHistoryPulses({
        target,
        hours: Number(this.historyHours) || 24,
        limit: Number(this.historyLimit) || 100,
      });
    } else if (this.historyMode === 'transitions') {
      req$ = this.apiService.IBSHistoryTransitions({
        target,
        days: Number(this.historyDays) || 7,
        limit: Number(this.historyLimit) || 100,
      });
    } else {
      req$ = this.apiService.IBSHistoryHourly({
        target,
        days: Number(this.historyDays) || 7,
      });
    }

    req$.subscribe({
      next: (res: any) => {
        this.historyLoading = false;
        this.historyItems = Array.isArray(res?.items) ? res.items : [];
        this.historyTotal = Number(res?.total ?? this.historyItems.length);
        this.buildHistoryAnalytics();
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.historyLoading = false;
        this.historyItems = [];
        this.historyTotal = 0;
        this.buildHistoryAnalytics();
        const msg = err?.error?.error || err?.message || 'Error consultando historial SQLite de IBS.';
        if (err?.status === 503 || String(msg).includes('ibs_persistence_enabled')) {
          this.historyDisabledHint = true;
        }
        this.historyError = msg;
        this.cdr.markForCheck();
      },
    });
  }

  private buildHistoryAnalytics(): void {
    const items = this.historyItems || [];
    let green = 0;
    let yellow = 0;
    let orange = 0;
    let red = 0;
    let sumL4 = 0;
    let cntL4 = 0;
    let sumL7 = 0;
    let cntL7 = 0;
    let maxL7 = 0;
    let sumPct = 0;
    let cntPct = 0;

    for (const it of items) {
      const st = String(it?.state || it?.raw_state || it?.to_state || it?.new_state || '').toUpperCase();
      if (st === 'GREEN') green++;
      else if (st === 'YELLOW') yellow++;
      else if (st === 'ORANGE') orange++;
      else if (st === 'RED') red++;

      const l4 = Number(it?.l4_latency_ms ?? it?.l4_ms ?? it?.avg_l4_ms);
      if (Number.isFinite(l4) && l4 >= 0) {
        sumL4 += l4;
        cntL4++;
      }
      const l7 = Number(it?.l7_latency_ms ?? it?.l7_ms ?? it?.avg_l7_ms);
      if (Number.isFinite(l7) && l7 >= 0) {
        sumL7 += l7;
        cntL7++;
        if (l7 > maxL7) maxL7 = l7;
      }
      const m7 = Number(it?.max_l7_ms);
      if (Number.isFinite(m7) && m7 > maxL7) maxL7 = m7;

      const pct = Number(it?.uptime_pct ?? it?.availability_pct);
      if (Number.isFinite(pct)) {
        sumPct += pct;
        cntPct++;
      }
    }

    const total = items.length;
    const okTotal = green + yellow;
    const stateTotal = green + yellow + orange + red;
    const availabilityPct =
      cntPct > 0
        ? Math.round((sumPct / cntPct) * 100) / 100
        : stateTotal > 0
          ? Math.round((okTotal / stateTotal) * 10000) / 100
          : 100;

    this.historyStats = {
      total: this.historyTotal || total,
      availabilityPct,
      avgL4Ms: cntL4 > 0 ? Math.round((sumL4 / cntL4) * 10) / 10 : 0,
      avgL7Ms: cntL7 > 0 ? Math.round((sumL7 / cntL7) * 10) / 10 : 0,
      maxL7Ms: Math.round(maxL7 * 10) / 10,
      criticalCount: orange + red,
      greenCount: green,
      yellowCount: yellow,
      orangeCount: orange,
      redCount: red,
    };

    const sample = [...items].slice(0, 40).reverse();
    const labels = sample.map((it) => {
      const raw = it?.hour_bucket || it?.hour || it?.bucket || it?.timestamp || it?.created_at || it?.ts;
      if (!raw) return '—';
      const d = new Date(raw);
      return Number.isNaN(d.getTime())
        ? String(raw).slice(0, 16)
        : d.toLocaleTimeString('es-419', { hour: '2-digit', minute: '2-digit' });
    });

    if (this.historyMode === 'hourly') {
      this.historyTrendChartData = {
        labels,
        datasets: [
          {
            label: 'Disponibilidad SLA (%)',
            data: sample.map((it) => Number(it?.uptime_pct ?? it?.availability_pct ?? 0)),
            borderColor: '#4d7a64',
            backgroundColor: 'rgba(77, 122, 100, 0.14)',
            fill: true,
            tension: 0.35,
            pointRadius: 3,
          },
          {
            label: 'L7 Promedio (ms)',
            data: sample.map((it) => Number(it?.avg_l7_ms ?? 0)),
            borderColor: '#6e5fa8',
            backgroundColor: 'rgba(110, 95, 168, 0.10)',
            fill: true,
            tension: 0.35,
            pointRadius: 3,
          },
        ],
      };
    } else {
      this.historyTrendChartData = {
        labels,
        datasets: [
          {
            label: 'Latencia L4 (ms)',
            data: sample.map((it) => Number(it?.l4_latency_ms ?? it?.l4_ms ?? 0)),
            borderColor: '#58728c',
            backgroundColor: 'rgba(88, 114, 140, 0.12)',
            fill: true,
            tension: 0.35,
            pointRadius: 2.5,
          },
          {
            label: 'Latencia L7 (ms)',
            data: sample.map((it) => Number(it?.l7_latency_ms ?? it?.l7_ms ?? 0)),
            borderColor: '#6e5fa8',
            backgroundColor: 'rgba(110, 95, 168, 0.16)',
            fill: true,
            tension: 0.35,
            pointRadius: 2.5,
          },
        ],
      };
    }

    this.historyDistChartData = {
      labels: ['GREEN', 'YELLOW', 'ORANGE', 'RED'],
      datasets: [
        {
          data: [green, yellow, orange, red],
          backgroundColor: ['#4d7a64', '#967a5c', '#d97706', '#8c4f58'],
          borderWidth: 2,
          borderColor: '#ffffff',
        },
      ],
    };
  }

  public abrirModalPurgaHistorial(): void {
    if (!this.modalHistoryPurgeTemplate) return;
    this.modalService.open(this.modalHistoryPurgeTemplate, this.getModalBaseOptions('md'));
  }

  public aplicarPresetPurga(raw: number, trans: number, hourly: number): void {
    this.historyPurgeForm = { raw_days: raw, transitions_days: trans, hourly_days: hourly };
  }

  public confirmarPurgaHistorial(modalRef: any): void {
    if (this.historyMaintenanceBusy) return;
    this.historyMaintenanceBusy = true;
    this.apiService.IBSHistoryPurge({ ...this.historyPurgeForm }).subscribe({
      next: (res: any) => {
        this.historyMaintenanceBusy = false;
        const p = res?.deleted_pulses ?? res?.DeletedPulses ?? 0;
        const t = res?.deleted_transitions ?? res?.DeletedTransitions ?? 0;
        const h = res?.deleted_hourly ?? res?.DeletedHourly ?? 0;
        modalRef?.close();
        this.utilservice.AlertMini('top-end', 'success', `Purga completada: pulsos=${p}, transiciones=${t}, horarios=${h}`, 4500);
        this.cargarHistorialIBS();
      },
      error: (err: any) => {
        this.historyMaintenanceBusy = false;
        const msg = err?.error?.error || 'Error ejecutando purga SQLite (requiere rol Administrador).';
        this.utilservice.AlertMini('top-end', 'error', msg, 4500);
        this.cdr.markForCheck();
      },
    });
  }

  public exportarHistorialCSV(): void {
    if (!this.historyItems.length) {
      this.utilservice.AlertMini('top-end', 'info', 'No hay registros históricos para exportar.', 2500);
      return;
    }
    const headers = Object.keys(this.historyItems[0]);
    const rows = this.historyItems.map((row) =>
      headers.map((h) => `"${String(row?.[h] ?? '').replace(/"/g, '""')}"`).join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `IBS_Historial_${this.historyMode}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  public async exportarHistorialPDF(): Promise<void> {
    if (!this.historyItems.length) {
      this.utilservice.AlertMini('top-end', 'info', 'No hay registros históricos para generar el reporte.', 2500);
      return;
    }
    const [{ jsPDF }, { default: autoTable }, QRCode] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
      import('qrcode'),
    ]);

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = doc.internal.pageSize.getWidth();
    const margin = 15;
    const now = new Date();
    const docId = `DOC-IBS-${now.toISOString().slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

    // Banda corporativa
    doc.setFillColor(110, 95, 168);
    doc.rect(0, 0, pageW, 24, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text('SANDRA CORE L7 • REPORTE ESTADÍSTICO IBS', margin, 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(`Historial SQLite WAL (${this.historyMode.toUpperCase()})  •  ${docId}`, margin, 18);

    // QR de integridad
    try {
      const qrUrl = await QRCode.toDataURL(
        JSON.stringify({ doc: docId, mode: this.historyMode, target: this.historyTarget || 'ALL', stats: this.historyStats }),
        { width: 160, margin: 1 }
      );
      doc.addImage(qrUrl, 'PNG', pageW - margin - 20, 2, 20, 20);
    } catch {}

    // Resumen KPIs
    doc.setTextColor(44, 46, 62);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`Total: ${this.historyStats.total}   |   SLA: ${this.historyStats.availabilityPct}%   |   L4 Prom: ${this.historyStats.avgL4Ms} ms   |   L7 Prom/Máx: ${this.historyStats.avgL7Ms} / ${this.historyStats.maxL7Ms} ms`, margin, 33);

    const head =
      this.historyMode === 'pulses'
        ? [['Fecha', 'Canal', 'Estado', 'L4 (ms)', 'L7 (ms)', 'Detalle']]
        : this.historyMode === 'transitions'
          ? [['Fecha', 'Canal', 'Anterior', 'Nuevo', 'Motivo']]
          : [['Hora', 'Canal', 'Muestras', 'SLA %', 'L4 Prom', 'L7 Prom/Máx']];

    const body = this.historyItems.slice(0, 150).map((it) => {
      if (this.historyMode === 'pulses') {
        return [
          String(it.timestamp || it.created_at || it.ts || '—').slice(0, 19),
          it.target || it.service || '—',
          it.state || it.raw_state || '—',
          it.l4_latency_ms ?? it.l4_ms ?? '—',
          it.l7_latency_ms ?? it.l7_ms ?? '—',
          it.classification || it.error || 'OK',
        ];
      }
      if (this.historyMode === 'transitions') {
        return [
          String(it.timestamp || it.created_at || it.ts || '—').slice(0, 19),
          it.target || it.service || '—',
          it.from_state || it.prev_state || '—',
          it.to_state || it.new_state || it.state || '—',
          it.reason || it.classification || it.error || '—',
        ];
      }
      return [
        it.hour_bucket || it.hour || it.bucket || '—',
        it.target || it.service || '—',
        it.samples ?? it.total_pulses ?? 0,
        `${it.uptime_pct ?? it.availability_pct ?? '—'}%`,
        it.avg_l4_ms ?? '—',
        `${it.avg_l7_ms ?? '—'} / ${it.max_l7_ms ?? '—'}`,
      ];
    });

    autoTable(doc, {
      startY: 38,
      margin: { left: margin, right: margin },
      head,
      body,
      theme: 'grid',
      headStyles: { fillColor: [110, 95, 168], textColor: 255, fontSize: 8 },
      styles: { fontSize: 7.5, cellPadding: 2 },
    });

    doc.save(`Reporte_IBS_Historial_${this.historyMode}_${now.toISOString().slice(0, 10)}.pdf`);
  }

  public async ejecutarBackupHistorialIBS(): Promise<void> {
    if (this.historyMaintenanceBusy) return;
    this.historyMaintenanceBusy = true;
    this.apiService.IBSHistoryBackup().subscribe({
      next: (res: any) => {
        this.historyMaintenanceBusy = false;
        const path = res?.path || res?.Path || 'backup/ibs';
        const bytes = Number(res?.size_bytes ?? res?.SizeBytes ?? 0);
        const kb = bytes > 0 ? `${(bytes / 1024).toFixed(1)} KB` : '';
        this.utilservice.AlertMini('top-end', 'success', `Respaldo SQLite generado: ${path} ${kb}`, 4000);
        this.cdr.markForCheck();
      },
      error: (err: any) => {
        this.historyMaintenanceBusy = false;
        const msg = err?.error?.error || 'No se pudo generar el respaldo SQLite (requiere rol Administrador).';
        this.utilservice.AlertMini('top-end', 'error', msg, 4500);
        this.cdr.markForCheck();
      },
    });
  }

  public async ejecutarPurgaHistorialIBS(): Promise<void> {
    this.abrirModalPurgaHistorial();
  }
}
