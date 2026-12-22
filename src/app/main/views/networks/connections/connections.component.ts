import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subject, forkJoin, of } from 'rxjs';
import { catchError, finalize, takeUntil, timeout } from 'rxjs/operators';
import {
  ColumnMode,
  DatatableComponent,
  NgxDatatableModule,
  SelectionType,
} from '@swimlane/ngx-datatable';
import {
  NgbModal,
  NgbModalConfig,
  NgbModule,
} from '@ng-bootstrap/ng-bootstrap';
import { NgSelectModule } from '@ng-select/ng-select';
import {
  AbstractControl,
  FormControl,
  ReactiveFormsModule,
  UntypedFormBuilder,
  UntypedFormGroup,
  ValidationErrors,
  Validators,
} from '@angular/forms';

import {
  ApiService,
  ConexionActivaInfo,
  ConexionesActivasResponse,
  DiagnosticoHostScanResultado,
  DiagnosticoURLCheckResultado,
  IAPICore,
} from '@services/apicore/api.service';
import { UtilService } from '@services/util/util.service';
import { ComunicationsService } from '@services/networks/comunications.service';
import { ConexionesService } from '@services/networks/connections.service';
import { CoreCommonModule } from '@core/common.module';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
import { SandraHelpDotComponent } from 'app/layout/components/sandra-help-dot/sandra-help-dot.component';
import { environment } from 'environments/environment';

export interface SandraMonitorState {
  scanning: boolean;
  mode: 'pool' | 'ping' | 'detalle';
  phase: 'idle' | 'scanning' | 'healthy' | 'warning' | 'error';
  statusLabel: string;
  targetLabel: string;
  lastUpdated: Date | null;
  totalPool: number;
  activasPool: number;
  avgLatencyMs: number | null;
  maxSaturationPct: number;
  errorCount: number;
}

function puertoValidoValidator(control: AbstractControl): ValidationErrors | null {
  const raw = String(control.value ?? '').trim();
  if (!raw) return null;
  if (!/^\d{1,5}$/.test(raw)) {
    return { puertoInvalido: true };
  }
  const num = Number(raw);
  if (num < 1 || num > 65535) {
    return { puertoRango: true };
  }
  return null;
}

function sinCaracteresPeligrososValidator(control: AbstractControl): ValidationErrors | null {
  const raw = String(control.value ?? '');
  if (!raw) return null;
  if (/[\r\n\x00]/.test(raw)) {
    return { controlChars: true };
  }
  if (/<\/?script\b|javascript:/i.test(raw)) {
    return { xssPattern: true };
  }
  return null;
}

function nombreDbSeguroValidator(control: AbstractControl): ValidationErrors | null {
  const raw = String(control.value ?? '').trim();
  if (!raw) return null;
  if (!/^[a-zA-Z0-9._:/-]{1,120}$/.test(raw)) {
    return { dbNombreInvalido: true };
  }
  return null;
}

function usuarioSeguroValidator(control: AbstractControl): ValidationErrors | null {
  const raw = String(control.value ?? '').trim();
  if (!raw) return null;
  if (/[\s'"`;\r\n\x00]/.test(raw)) {
    return { usuarioInvalido: true };
  }
  return null;
}

function surlSeguroValidator(control: AbstractControl): ValidationErrors | null {
  const raw = String(control.value ?? '').trim().replace(/^\?+/, '');
  if (!raw) return null;
  if (/[\r\n\x00'"`;<>]/.test(raw)) {
    return { surlInvalido: true };
  }
  const pairs = raw.split('&').filter(Boolean);
  const valid = pairs.every((p) => /^[a-zA-Z0-9._\-\s%]+=[a-zA-Z0-9._:/\-\s%+,]*$/.test(p));
  if (!valid) {
    return { surlFormato: true };
  }
  return null;
}

@Component({
  selector: 'app-connections',
  templateUrl: './connections.component.html',
  styleUrls: ['./connections.component.scss'],
  encapsulation: ViewEncapsulation.None,
  providers: [NgbModalConfig, NgbModal],
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    CoreCommonModule,
    RouterModule,
    NgbModule,
    ContentHeaderComponent,
    SandraHelpDotComponent,
    NgxDatatableModule,
    NgSelectModule,
  ],
})
export class ConnectionsComponent implements OnInit, OnDestroy {
  @ViewChild(DatatableComponent) table!: DatatableComponent;

  private _unsubscribeAll = new Subject<void>();
  private _autoRefreshTimer: any = null;

  public xAPI: IAPICore = {
    funcion: '',
    parametros: '',
    valores: {},
  };

  // Estado UI y filtros
  public lbd: string = 'Base de Datos';
  public showBaseDatos: boolean = false;
  public showPuente: boolean = false;
  public selectedStatusFilter: 'all' | 'activos' | 'inactivos' | 'en-pool' = 'all';
  public btnShow: boolean = true;
  public isEditMode: boolean = false;
  public isSaving: boolean = false;
  public isTestingConnection: boolean = false;
  public testConnectionFeedback: {
    ok: boolean;
    msg: string;
    latenciaMs?: number | null;
    origen?: string;
    tipoMotor?: string;
    reemplazada?: boolean;
    hotSwapped?: boolean;
  } | null = null;
  public isEstablishingConnection: boolean = false;
  public establishingRowId: string = '';

  // Modal elegante de credenciales para Establecer en Caliente desde la lista
  public hotConnRow: any = null;
  public hotConnUserCtrl = new FormControl('', [Validators.required]);
  public hotConnPassCtrl = new FormControl('', [Validators.required]);
  public hotConnSslModeCtrl = new FormControl('');
  public hotConnSslModeOptions: Array<{ id: string; label: string }> = [];
  public sslModeOptions: Array<{ id: string; label: string }> = [];
  public hotConnShowPass: boolean = false;
  public isHotConnecting: boolean = false;
  public hotConnFeedback: {
    ok: boolean;
    msg: string;
    latenciaMs?: number | null;
    tipoMotor?: string;
    reemplazada?: boolean;
  } | null = null;

  public readonly pureGoDriversCatalog: Array<{
    id: string;
    nombre: string;
    categoria: string;
    defaultPort: string;
    engineTag: string;
    dbLabel: string;
    dbPlaceholder: string;
    surlHint: string;
    supportsSurl: boolean;
  }> = [
    {
      id: 'postgres',
      nombre: 'PostgreSQL',
      categoria: 'SQL Relacional (Pure Go)',
      defaultPort: '5432',
      engineTag: 'lib/pq',
      dbLabel: 'Base de Datos',
      dbPlaceholder: 'Ej: sandra_prod',
      surlHint: 'Ej: connect_timeout=10&search_path=public',
      supportsSurl: true,
    },
    {
      id: 'mysql',
      nombre: 'MySQL / MariaDB',
      categoria: 'SQL Relacional (Pure Go)',
      defaultPort: '3306',
      engineTag: 'go-sql-driver',
      dbLabel: 'Base de Datos',
      dbPlaceholder: 'Ej: banca_core',
      surlHint: 'Ej: parseTime=true&charset=utf8mb4',
      supportsSurl: true,
    },
    {
      id: 'sqlserver',
      nombre: 'SQL Server',
      categoria: 'SQL Relacional (Pure Go)',
      defaultPort: '1433',
      engineTag: 'go-mssqldb',
      dbLabel: 'Base de Datos',
      dbPlaceholder: 'Ej: CoreFinanciero',
      surlHint: 'Ej: encrypt=true&trustServerCertificate=true',
      supportsSurl: true,
    },
    {
      id: 'oracle',
      nombre: 'Oracle (10g–23ai)',
      categoria: 'SQL Relacional (Pure Go)',
      defaultPort: '1521',
      engineTag: 'go-ora/v2',
      dbLabel: 'Service Name',
      dbPlaceholder: 'Ej: FREEPDB1 o ORCLPDB1',
      surlHint: 'Ej: SID=ORCL&ssl=enable (sin Instant Client)',
      supportsSurl: true,
    },
    {
      id: 'sybase',
      nombre: 'SAP Sybase ASE',
      categoria: 'SQL Relacional (Pure Go)',
      defaultPort: '5000',
      engineTag: 'TDS 5.0',
      dbLabel: 'Base de Datos ASE',
      dbPlaceholder: 'Ej: sybsystemprocs o banca_ase',
      surlHint: 'Ej: charset=utf8&readTimeout=15',
      supportsSurl: true,
    },
    {
      id: 'mongodb',
      nombre: 'MongoDB',
      categoria: 'NoSQL / Tiempo Real',
      defaultPort: '27017',
      engineTag: 'mongo-driver',
      dbLabel: 'Base Documental',
      dbPlaceholder: 'Ej: sandra_docs',
      surlHint: 'Ej: authSource=admin&retryWrites=true',
      supportsSurl: true,
    },
    {
      id: 'rethinkdb',
      nombre: 'RethinkDB',
      categoria: 'NoSQL / Tiempo Real',
      defaultPort: '28015',
      engineTag: 'gorethink',
      dbLabel: 'Base RethinkDB',
      dbPlaceholder: 'Ej: sandra_realtime',
      surlHint: 'Opcional · puerto 28015',
      supportsSurl: false,
    },
    {
      id: 'puenteurl',
      nombre: 'Puente HTTP / REST',
      categoria: 'Integración / Puente',
      defaultPort: '443',
      engineTag: 'HTTP/TLS',
      dbLabel: 'Base de Datos',
      dbPlaceholder: '',
      surlHint: '',
      supportsSurl: false,
    },
  ];

  public supportsHotPool(driverId: any): boolean {
    const k = String(driverId || '').trim().toLowerCase();
    if (!k || k === 'puenteurl') return false;
    return [
      'postgres', 'postgres13', 'postgres96', 'postgresql',
      'mysql', 'mysql8', 'mariadb',
      'sqlserver', 'sqlserver17', 'sqlserver19', 'sqlserver22', 'mssql',
      'oracle', 'oracle19c', 'oracle21c', 'oracle23ai',
      'sybase', 'sybase_ase', 'ase',
      'mongodb', 'mongo',
      'rethinkdb', 'rethink',
    ].includes(k);
  }

  public canonicalizeDriverId(driverId: any): string {
    const k = String(driverId || '').trim().toLowerCase();
    if (!k) return '';
    if (k.includes('postgres') || k.includes('pgsql')) return 'postgres';
    if (k.includes('mysql') || k.includes('mariadb')) return 'mysql';
    if (k.includes('mssql') || k.includes('sqlserver')) return 'sqlserver';
    if (k.includes('oracle')) return 'oracle';
    if (k.includes('sybase') || k === 'ase') return 'sybase';
    if (k.includes('mongo') || k.includes('mgdba')) return 'mongodb';
    if (k.includes('rethink')) return 'rethinkdb';
    if (k.includes('puente') || k.includes('url')) return 'puenteurl';
    return k;
  }

  public getDriverMeta(driverId: any) {
    const canonical = this.canonicalizeDriverId(driverId);
    return this.pureGoDriversCatalog.find((d) => d.id === canonical) || null;
  }

  public get activeDriverMeta() {
    return this.getDriverMeta(this.loginForm?.get('driver')?.value);
  }

  public getSslModeOptions(driverId: any): Array<{ id: string; label: string }> {
    const canonical = this.canonicalizeDriverId(driverId);
    switch (canonical) {
      case 'postgres':
        return [
          { id: '', label: 'Automático (require → fallback disable)' },
          { id: 'disable', label: 'disable · Sin SSL' },
          { id: 'require', label: 'require · SSL obligatorio' },
          { id: 'verify-ca', label: 'verify-ca · Verificar CA' },
          { id: 'verify-full', label: 'verify-full · Verificar CA + Host' },
        ];
      case 'sqlserver':
        return [
          { id: '', label: 'Por defecto (encrypt=disable)' },
          { id: 'disable', label: 'disable · Sin cifrado' },
          { id: 'require', label: 'require · encrypt=true (TrustServerCertificate)' },
          { id: 'verify-ca', label: 'verify-ca · encrypt=true (Verificar CA)' },
          { id: 'verify-full', label: 'verify-full · encrypt=true (Verificar CA)' },
        ];
      case 'mysql':
        return [
          { id: '', label: 'Por defecto del driver' },
          { id: 'disable', label: 'disable · tls=false' },
          { id: 'prefer', label: 'prefer · tls=preferred' },
          { id: 'require', label: 'require · tls=skip-verify' },
          { id: 'verify-ca', label: 'verify-ca · tls=skip-verify' },
          { id: 'verify-full', label: 'verify-full · tls=true' },
        ];
      case 'oracle':
        return [
          { id: '', label: 'Por defecto (sin parámetro SSL)' },
          { id: 'disable', label: 'disable · SSL=disable' },
          { id: 'require', label: 'require · SSL=enable (sin verificar)' },
          { id: 'verify-ca', label: 'verify-ca · SSL=enable (verificar)' },
          { id: 'verify-full', label: 'verify-full · SSL=enable (verificar)' },
        ];
      case 'rethinkdb':
        return [
          { id: '', label: 'Por defecto (Sin TLS)' },
          { id: 'require', label: 'require · TLSv1.2+ (InsecureSkipVerify)' },
          { id: 'verify-ca', label: 'verify-ca · TLSv1.2+ (Verificar CA)' },
          { id: 'verify-full', label: 'verify-full · TLSv1.2+ (Verificar CA)' },
        ];
      case 'mongodb':
        return [
          { id: '', label: 'Por defecto' },
          { id: 'disable', label: 'disable' },
          { id: 'require', label: 'require' },
          { id: 'verify-full', label: 'verify-full' },
        ];
      default:
        return [
          { id: '', label: 'Por defecto' },
          { id: 'disable', label: 'disable' },
          { id: 'require', label: 'require' },
        ];
    }
  }
  public passwordTextType: boolean = false;

  // Controles de barra de filtros
  public searchValueCtrl = new FormControl('');
  public basicSelectedOptionCtrl = new FormControl(10);
  public sDriverCtrl = new FormControl<string | null>(null);
  public xrsCtrl = new FormControl({ value: '', disabled: true });

  // Datos y catálogo
  private _count = signal<number>(0);
  get count() {
    return this._count();
  }
  private _tempData = signal<any[]>([]);
  get tempData() {
    return this._tempData();
  }
  private _rowData = signal<any[]>([]);
  get rowData() {
    return this._rowData();
  }
  private _isLoading = signal<boolean>(false);
  get isLoading() {
    return this._isLoading();
  }
  private _ListaAplicaciones = signal<any[]>([]);
  get ListaAplicaciones() {
    return this._ListaAplicaciones();
  }

  public drivers: any[] = [];
  public hosts: any[] = [];
  public data: any = null;
  public submitted: boolean = false;
  public loginForm!: UntypedFormGroup;
  public contentHeader: object = {};
  public ColumnMode = ColumnMode;
  public SelectionType = SelectionType;

  public status = [
    { id: true, name: 'ACTIVO' },
    { id: false, name: 'INACTIVO' },
  ];
  public protocolo = [
    { id: 1, name: 'HTTP' },
    { id: 2, name: 'HTTPS' },
  ];

  // Telemetría en vivo (GET /v1/api/conexiones/activas)
  public liveMap = new Map<string, ConexionActivaInfo>();
  public liveList: ConexionActivaInfo[] = [];
  public autoRefreshEnabled: boolean = false;
  public readonly autoRefreshIntervalSec: number = 10;
  public mostrarMonitorSandra: boolean = false;

  // Paginación elegante de 3 zonas (array estable para ngx-datatable v20)
  public pageActual: number = 1;
  public pageSize: number = 10;
  public readonly pageSizeOptions: number[] = [10, 20, 35, 50];
  public conexionesPaginadas: any[] = [];

  private recalcularPaginacion(): void {
    const all = this._rowData() || [];
    const maxPage = Math.max(1, Math.ceil(all.length / this.pageSize));
    if (this.pageActual > maxPage) {
      this.pageActual = maxPage;
    }
    const start = (this.pageActual - 1) * this.pageSize;
    this.conexionesPaginadas = all.slice(start, start + this.pageSize);
  }

  public onPageChange(page: number): void {
    this.pageActual = page;
    this.recalcularPaginacion();
    this.cdr.detectChanges();
  }

  get rangoInicio(): number {
    const len = this._rowData().length;
    if (len === 0) return 0;
    return (this.pageActual - 1) * this.pageSize + 1;
  }

  get rangoFin(): number {
    const len = this._rowData().length;
    if (len === 0) return 0;
    return Math.min(this.pageActual * this.pageSize, len);
  }

  cambiarPageSize(size: number): void {
    this.pageSize = size;
    this.basicSelectedOptionCtrl.setValue(size, { emitEvent: false });
    this.pageActual = 1;
    this.recalcularPaginacion();
    this.cdr.detectChanges();
  }

  ocultarMonitorSandra(): void {
    this.detenerAutoRefresh();
    this.mostrarMonitorSandra = false;
    this.cdr.detectChanges();
  }

  public sandraMonitor: SandraMonitorState = {
    scanning: false,
    mode: 'pool',
    phase: 'idle',
    statusLabel: 'Monitor en memoria listo (latencia 0 ms)',
    targetLabel: 'POOL DE BASES DE DATOS',
    lastUpdated: null,
    totalPool: 0,
    activasPool: 0,
    avgLatencyMs: null,
    maxSaturationPct: 0,
    errorCount: 0,
  };

  // Modal de Telemetría Profunda por conexión
  public selectedLiveRow: any = null;
  public selectedLiveDetail: ConexionActivaInfo | null = null;
  public isDetailLoading: boolean = false;
  public detailError: string = '';

  constructor(
    private comunicacionesService: ComunicationsService,
    private apiService: ApiService,
    private modalService: NgbModal,
    private conexionesService: ConexionesService,
    private _formBuilder: UntypedFormBuilder,
    private utilservice: UtilService,
    private cdr: ChangeDetectorRef,
  ) {}

  get f() {
    return this.loginForm.controls;
  }

  get totalConexiones(): number {
    return this._tempData().length;
  }

  get totalActivos(): number {
    return this._tempData().filter((c) => this.isRowActive(c)).length;
  }

  get totalInactivos(): number {
    return this._tempData().filter((c) => !this.isRowActive(c)).length;
  }

  get totalEnPool(): number {
    return this._tempData().filter((c) => Boolean(c?.liveInfo)).length;
  }

  ngOnInit(): void {
    this.inicializarFormulario();

    this.contentHeader = {
      headerTitle: 'Conexiones',
      actionButton: true,
      breadcrumb: {
        type: '',
        links: [
          { name: 'Principal', isLink: true, link: '/home' },
          { name: 'Redes', isLink: false },
          { name: 'Conexiones y Monitor DB', isLink: false },
        ],
      },
    };

    this.CargarDrivers();
    this.ListarHostname();
    this.CargarListaAplicaciones();
    this.CargarListaConexiones(false, false);
  }

  ngOnDestroy(): void {
    this.detenerAutoRefresh();
    this._unsubscribeAll.next();
    this._unsubscribeAll.complete();
  }

  // =========================================================================
  // Formulario Reactivo con Reglas de Validación Estrictas
  // =========================================================================

  private inicializarFormulario(): void {
    this.loginForm = this._formBuilder.group({
      id: [
        '',
        [
          Validators.required,
          Validators.minLength(2),
          Validators.maxLength(64),
          Validators.pattern(/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$/),
          sinCaracteresPeligrososValidator,
        ],
      ],
      usuario: [
        '',
        [
          Validators.required,
          Validators.minLength(2),
          Validators.maxLength(80),
          usuarioSeguroValidator,
        ],
      ],
      basedatos: [
        '',
        [
          Validators.required,
          Validators.maxLength(120),
          nombreDbSeguroValidator,
          sinCaracteresPeligrososValidator,
        ],
      ],
      url: ['', [sinCaracteresPeligrososValidator]],
      surl: ['', [Validators.maxLength(512), surlSeguroValidator]],
      sslmode: [''],
      estatus: [true, [Validators.required]],
      driver: [null, [Validators.required]],
      clave: [
        '',
        [
          Validators.required,
          Validators.minLength(1),
          Validators.maxLength(256),
          sinCaracteresPeligrososValidator,
        ],
      ],
      protocolo: [''],
      host: [null, [Validators.required]],
      aplicacion: [''],
      puerto: ['', [Validators.required, puertoValidoValidator]],
      descripcion: [
        '',
        [
          Validators.required,
          Validators.minLength(3),
          Validators.maxLength(200),
          sinCaracteresPeligrososValidator,
        ],
      ],
    });

    this.loginForm
      .get('driver')!
      .valueChanges.pipe(takeUntil(this._unsubscribeAll))
      .subscribe((val) => this.CambiarVisibilidadDriver(val));
  }

  public isFieldInvalid(fieldName: string): boolean {
    const ctrl = this.loginForm?.get(fieldName);
    return Boolean(ctrl && ctrl.invalid && (this.submitted || ctrl.touched));
  }

  public getFieldError(fieldName: string): string {
    const ctrl = this.loginForm?.get(fieldName);
    if (!ctrl || !ctrl.errors) return '';

    if (ctrl.errors['required']) {
      const labels: Record<string, string> = {
        id: 'El identificador es obligatorio.',
        host: 'Debe seleccionar un servidor (host).',
        driver: 'Debe seleccionar un motor o driver.',
        basedatos: `El campo ${this.lbd} es obligatorio.`,
        puerto: 'El puerto es obligatorio.',
        protocolo: 'Debe seleccionar un protocolo (HTTP/HTTPS).',
        url: 'La URL de destino es obligatoria.',
        usuario: 'El usuario es obligatorio.',
        clave: 'La clave de acceso es obligatoria.',
        estatus: 'Debe seleccionar un estatus.',
        descripcion: 'La descripción es obligatoria.',
      };
      return labels[fieldName] || 'Este campo es obligatorio.';
    }
    if (ctrl.errors['minlength']) {
      const req = ctrl.errors['minlength'].requiredLength;
      return `Debe contener al menos ${req} caracteres.`;
    }
    if (ctrl.errors['maxlength']) {
      const req = ctrl.errors['maxlength'].requiredLength;
      return `No debe superar ${req} caracteres.`;
    }
    if (ctrl.errors['puertoInvalido']) {
      return 'El puerto debe contener solo dígitos numéricos.';
    }
    if (ctrl.errors['puertoRango']) {
      return 'El puerto debe estar entre 1 y 65535.';
    }
    if (ctrl.errors['controlChars']) {
      return 'No se permiten saltos de línea ni caracteres de control.';
    }
    if (ctrl.errors['xssPattern']) {
      return 'Se detectaron caracteres o etiquetas no permitidas.';
    }
    if (ctrl.errors['dbNombreInvalido']) {
      return 'Solo letras, números, punto, guión, barra o dos puntos (sin espacios ni comillas).';
    }
    if (ctrl.errors['usuarioInvalido']) {
      return 'El usuario no puede contener espacios, comillas ni punto y coma.';
    }
    if (ctrl.errors['surlInvalido'] || ctrl.errors['surlFormato']) {
      return 'Formato DSN inválido. Use pares clave=valor separados por & (ej: SID=ORCL&ssl=enable).';
    }
    if (ctrl.errors['pattern']) {
      if (fieldName === 'id') {
        return 'Debe iniciar con letra o número y usar solo letras, números, punto, guión o guión bajo.';
      }
      if (fieldName === 'url') {
        return 'Debe iniciar con http:// o https:// sin espacios.';
      }
      return 'Formato no válido.';
    }
    return 'Valor inválido.';
  }

  public normalizarCampoId(): void {
    const ctrl = this.loginForm?.get('id');
    if (!ctrl || this.isEditMode) return;
    const clean = String(ctrl.value || '').trim().replace(/\s+/g, '_');
    ctrl.setValue(clean, { emitEvent: false });
  }

  public normalizarCampoPuerto(): void {
    const ctrl = this.loginForm?.get('puerto');
    if (!ctrl) return;
    const clean = String(ctrl.value || '').replace(/\D+/g, '').slice(0, 5);
    ctrl.setValue(clean, { emitEvent: false });
  }

  public normalizarCampoSurl(): void {
    const ctrl = this.loginForm?.get('surl');
    if (!ctrl) return;
    const clean = String(ctrl.value || '').trim().replace(/^\?+/, '').replace(/[\r\n\x00]/g, '');
    ctrl.setValue(clean, { emitEvent: false });
  }

  public CambiarVisibilidadDriver(e: any): void {
    const bdCtrl = this.loginForm?.get('basedatos');
    const puertoCtrl = this.loginForm?.get('puerto');
    const protoCtrl = this.loginForm?.get('protocolo');
    const urlCtrl = this.loginForm?.get('url');

    if (e === 'puenteurl') {
      this.showBaseDatos = false;
      this.showPuente = true;
      bdCtrl?.clearValidators();
      puertoCtrl?.clearValidators();
      protoCtrl?.setValidators([Validators.required]);
      urlCtrl?.setValidators([
        Validators.required,
        Validators.pattern(/^https?:\/\/.+/i),
      ]);
    } else if (!e) {
      this.showBaseDatos = false;
      this.showPuente = false;
      bdCtrl?.setValidators([Validators.required, Validators.maxLength(120), nombreDbSeguroValidator, sinCaracteresPeligrososValidator]);
      puertoCtrl?.setValidators([Validators.required, puertoValidoValidator]);
      protoCtrl?.clearValidators();
      urlCtrl?.clearValidators();
    } else {
      this.showBaseDatos = true;
      this.showPuente = false;
      bdCtrl?.setValidators([Validators.required, Validators.maxLength(120), nombreDbSeguroValidator, sinCaracteresPeligrososValidator]);
      puertoCtrl?.setValidators([Validators.required, puertoValidoValidator]);
      protoCtrl?.clearValidators();
      urlCtrl?.clearValidators();
    }

    const meta = this.getDriverMeta(e);
    this.sslModeOptions = this.getSslModeOptions(e);
    this.lbd = meta ? meta.dbLabel : e === 'oracle19c' ? 'Oracle SID / Servicio' : 'Base de Datos';

    // Autocompletar puerto por defecto del driver si está vacío o al crear nueva conexión
    if (meta && !this.showPuente && meta.defaultPort) {
      const currentPort = String(puertoCtrl?.value || '').trim();
      const knownDefaults = this.pureGoDriversCatalog.map((d) => d.defaultPort);
      if (!currentPort || (!this.isEditMode && knownDefaults.includes(currentPort))) {
        puertoCtrl?.setValue(meta.defaultPort, { emitEvent: false });
      }
    }

    bdCtrl?.updateValueAndValidity({ emitEvent: false });
    puertoCtrl?.updateValueAndValidity({ emitEvent: false });
    protoCtrl?.updateValueAndValidity({ emitEvent: false });
    urlCtrl?.updateValueAndValidity({ emitEvent: false });
  }

  public togglePasswordTextType(): void {
    this.passwordTextType = !this.passwordTextType;
  }

  // =========================================================================
  // Carga Combinada: Catálogo DB + Telemetría en Vivo (/v1/api/conexiones/activas)
  // =========================================================================

  public CargarListaConexiones(ping: boolean = false, detalle: boolean = false): void {
    this._isLoading.set(true);
    this.iniciarEstadoSandra(
      detalle ? 'detalle' : ping ? 'ping' : 'pool',
      detalle
        ? 'Ejecutando telemetría profunda de motores y sesiones...'
        : ping
          ? 'Midiendo latencia real (Ping paralelo) en motores activos...'
          : 'Sincronizando inventario y métricas del pool en memoria...',
      'MOTORES DE BASE DE DATOS',
    );

    const req: IAPICore = {
      funcion: environment.functions.LISTAR_DRIVERS,
      parametros: '',
      valores: {},
    };

    // 1. Cargar catálogo inmediatamente (sin quedar bloqueado si /conexiones/activas demora)
    this.apiService
      .Ejecutar(req)
      .pipe(
        timeout(12000),
        catchError(() => of([])),
        takeUntil(this._unsubscribeAll),
      )
      .subscribe((catalogo) => {
        const rawCatalog = Array.isArray(catalogo)
          ? catalogo
          : Array.isArray(catalogo?.Cuerpo)
            ? catalogo.Cuerpo
            : [];

        const enriched = rawCatalog.map((row: any) => {
          const key = String(row?.id || '').trim().toLowerCase();
          return {
            ...row,
            liveInfo: key ? this.liveMap.get(key) || null : null,
          };
        });

        this._tempData.set(enriched);
        this.applyCombinedFilters();
        this._isLoading.set(false);
        this.cdr.detectChanges();
      });

    // 2. Enriquecer telemetría en vivo en paralelo con timeout acotado
    this.apiService
      .ListarConexionesActivas({ ping, detalle })
      .pipe(
        timeout(9000),
        catchError(() => of(null)),
        takeUntil(this._unsubscribeAll),
      )
      .subscribe((activas) => {
        this.procesarRespuestaActivas(activas, ping, detalle);
        if (this._tempData().length > 0) {
          const refreshed = this._tempData().map((row: any) => {
            const key = String(row?.id || '').trim().toLowerCase();
            return {
              ...row,
              liveInfo: key ? this.liveMap.get(key) || null : null,
            };
          });
          this._tempData.set(refreshed);
          this.applyCombinedFilters();
        }
        this._isLoading.set(false);
        this.cdr.detectChanges();
      });
  }

  public ejecutarMonitoreoRapido(ping: boolean, detalle: boolean): void {
    if (this.sandraMonitor.scanning) return;
    this.mostrarMonitorSandra = true;

    this.iniciarEstadoSandra(
      detalle ? 'detalle' : ping ? 'ping' : 'pool',
      detalle
        ? 'Consultando sesiones, usuarios y saturación por motor...'
        : ping
          ? 'Verificando conectividad y latencia real en paralelo...'
          : 'Actualizando métricas instantáneas del pool...',
      detalle ? 'TELEMETRÍA PROFUNDA' : ping ? 'DIAGNÓSTICO DE LATENCIA' : 'POOL EN MEMORIA',
    );

    this.apiService
      .ListarConexionesActivas({ ping, detalle })
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (resp) => {
          this.procesarRespuestaActivas(resp, ping, detalle);
          const refreshed = this._tempData().map((row: any) => {
            const key = String(row?.id || '').trim().toLowerCase();
            return {
              ...row,
              liveInfo: key ? this.liveMap.get(key) || null : null,
            };
          });
          this._tempData.set(refreshed);
          this.applyCombinedFilters();
          this.cdr.detectChanges();
        },
        error: () => {
          this.sandraMonitor.scanning = false;
          this.sandraMonitor.phase = 'error';
          this.sandraMonitor.statusLabel = 'Error al consultar /conexiones/activas';
          this.cdr.detectChanges();
        },
      });
  }

  private iniciarEstadoSandra(
    mode: 'pool' | 'ping' | 'detalle',
    statusLabel: string,
    targetLabel: string,
  ): void {
    this.sandraMonitor = {
      ...this.sandraMonitor,
      scanning: true,
      mode,
      phase: 'scanning',
      statusLabel,
      targetLabel,
    };
    this.cdr.detectChanges();
  }

  private procesarRespuestaActivas(
    resp: ConexionesActivasResponse | null,
    ping: boolean,
    detalle: boolean,
  ): void {
    this.liveMap.clear();
    const lista = Array.isArray(resp?.conexiones) ? resp!.conexiones : [];
    this.liveList = lista;

    let latencySum = 0;
    let latencyCount = 0;
    let maxSat = 0;
    let errors = 0;

    for (const item of lista) {
      const key = String(item?.id || '').trim().toLowerCase();
      if (key) {
        this.liveMap.set(key, item);
      }
      if (!item.activa || item.error) {
        errors++;
      }
      if (typeof item.latencia_ms === 'number' && (ping || detalle || item.latencia_ms > 0)) {
        latencySum += item.latencia_ms;
        latencyCount++;
      }
      const sat = Number(item?.pool?.saturacion_pct || 0);
      if (sat > maxSat) {
        maxSat = sat;
      }
    }

    const totalPool = Number(resp?.total ?? lista.length);
    const activasPool = Number(resp?.activas ?? lista.filter((c) => c.activa).length);
    const avgLatencyMs = latencyCount > 0 ? Math.round(latencySum / latencyCount) : null;

    let phase: SandraMonitorState['phase'] = 'healthy';
    let statusLabel = `${activasPool} de ${totalPool} motores activos en memoria`;

    if (errors > 0) {
      phase = 'error';
      statusLabel = `Se detectaron ${errors} conexión(es) con alerta de conectividad`;
    } else if (maxSat >= 75) {
      phase = 'warning';
      statusLabel = `Atención: saturación máxima de pool en ${maxSat.toFixed(1)}%`;
    } else if (avgLatencyMs !== null) {
      statusLabel = `${activasPool} de ${totalPool} motores operativos · Latencia promedio ${avgLatencyMs} ms`;
    }

    this.sandraMonitor = {
      ...this.sandraMonitor,
      scanning: false,
      phase,
      statusLabel,
      lastUpdated: new Date(),
      totalPool,
      activasPool,
      avgLatencyMs,
      maxSaturationPct: maxSat,
      errorCount: errors,
    };
  }

  public toggleAutoRefresh(): void {
    this.autoRefreshEnabled = !this.autoRefreshEnabled;
    if (this.autoRefreshEnabled) {
      this.ejecutarMonitoreoRapido(true, false);
      this._autoRefreshTimer = setInterval(() => {
        this.ejecutarMonitoreoRapido(true, false);
      }, this.autoRefreshIntervalSec * 1000);
      this.utilservice.AlertMini(
        'top-end',
        'info',
        `Monitor automático activado cada ${this.autoRefreshIntervalSec}s`,
        2200,
      );
    } else {
      this.detenerAutoRefresh();
      this.utilservice.AlertMini('top-end', 'info', 'Monitor automático pausado', 1800);
    }
    this.cdr.detectChanges();
  }

  private detenerAutoRefresh(): void {
    if (this._autoRefreshTimer) {
      clearInterval(this._autoRefreshTimer);
      this._autoRefreshTimer = null;
    }
  }

  // =========================================================================
  // Modal de Telemetría Profunda por Conexión (?id=<ID>&ping=true&detalle=true)
  // =========================================================================

  public ModalLiveMonitor(modal: any, row: any): void {
    this.selectedLiveRow = row;
    this.selectedLiveDetail = row?.liveInfo || null;
    this.detailError = '';
    this.modalService.open(modal, {
      centered: true,
      size: 'xl',
      scrollable: true,
      keyboard: true,
      windowClass: 'db-live-modal',
    });
    this.consultarDetalleConexion(row?.id);
  }

  public consultarDetalleConexion(id?: string): void {
    const targetId = String(id || this.selectedLiveRow?.id || '').trim();
    if (!targetId) return;

    this.isDetailLoading = true;
    this.detailError = '';
    this.cdr.detectChanges();

    this.apiService
      .ListarConexionesActivas({ id: targetId, ping: true, detalle: true })
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (resp) => {
          this.isDetailLoading = false;
          const match = Array.isArray(resp?.conexiones) ? resp.conexiones[0] || null : null;
          this.selectedLiveDetail = match;
          if (!match) {
            this.detailError =
              'Esta conexión no se encuentra actualmente inicializada en el pool en memoria del servidor.';
          } else {
            const key = targetId.toLowerCase();
            this.liveMap.set(key, match);
            const updated = this._tempData().map((r: any) =>
              String(r?.id || '').trim().toLowerCase() === key ? { ...r, liveInfo: match } : r,
            );
            this._tempData.set(updated);
            this.applyCombinedFilters();
          }
          this.cdr.detectChanges();
        },
        error: () => {
          this.isDetailLoading = false;
          this.detailError = 'No se pudo obtener la telemetría profunda del motor.';
          this.cdr.detectChanges();
        },
      });
  }

  public formatearUptime(segundos?: number): string {
    const s = Number(segundos || 0);
    if (!s || s <= 0) return '—';
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return `${d}d ${h}h ${m}m`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m ${s % 60}s`;
  }

  public getSaturationTone(pct?: number): 'ok' | 'warn' | 'danger' {
    const val = Number(pct || 0);
    if (val >= 85) return 'danger';
    if (val >= 60) return 'warn';
    return 'ok';
  }

  public getLatencyTone(ms?: number): 'ok' | 'warn' | 'danger' {
    const val = Number(ms ?? 0);
    if (val >= 250) return 'danger';
    if (val >= 80) return 'warn';
    return 'ok';
  }

  // =========================================================================
  // Filtros y Utilidades de Tabla
  // =========================================================================

  public isRowActive(row: any): boolean {
    if (!row) return false;
    const est = row.estatus;
    return (
      est === true ||
      est === 1 ||
      est === '1' ||
      est === 'true' ||
      est === 'ACTIVO' ||
      est === 'activo'
    );
  }

  public getRowClass = (row: any) => {
    const active = this.isRowActive(row);
    const hasLiveError = Boolean(row?.liveInfo && (!row.liveInfo.activa || row.liveInfo.error));
    return {
      'row-active': active && !hasLiveError,
      'row-live-error': hasLiveError,
      'row-inactive-wine': !active,
    };
  };

  public setStatusFilter(filter: 'all' | 'activos' | 'inactivos' | 'en-pool'): void {
    this.selectedStatusFilter = filter;
    this.applyCombinedFilters();
  }

  public clearSearch(): void {
    this.searchValueCtrl.setValue('');
    this.applyCombinedFilters();
  }

  public filterUpdate(): void {
    this.applyCombinedFilters();
  }

  public filterDriver(event: any): void {
    this.sDriverCtrl.setValue(event ? event.id : null);
    this.applyCombinedFilters();
  }

  public applyCombinedFilters(): void {
    const searchVal = (this.searchValueCtrl.value || '').toLowerCase().trim();
    const selectedDriver = (this.sDriverCtrl.value || '').toLowerCase().trim();
    const statusFilter = this.selectedStatusFilter;

    let filtered = [...this._tempData()];

    if (statusFilter === 'activos') {
      filtered = filtered.filter((item) => this.isRowActive(item));
    } else if (statusFilter === 'inactivos') {
      filtered = filtered.filter((item) => !this.isRowActive(item));
    } else if (statusFilter === 'en-pool') {
      filtered = filtered.filter((item) => Boolean(item?.liveInfo));
    }

    if (selectedDriver) {
      const targetCanonical = this.canonicalizeDriverId(selectedDriver);
      filtered = filtered.filter(
        (item) => this.canonicalizeDriverId(item.driver) === targetCanonical,
      );
    }

    if (searchVal) {
      filtered = filtered.filter((item) => {
        const id = String(item.id || '').toLowerCase();
        const driver = String(item.driver || '').toLowerCase();
        const basedatos = String(item.basedatos || '').toLowerCase();
        const descripcion = String(item.descripcion || '').toLowerCase();
        const host = String(item.host || '').toLowerCase();
        const usuario = String(item.usuario || '').toLowerCase();
        const puerto = String(item.puerto || '').toLowerCase();

        return (
          id.includes(searchVal) ||
          driver.includes(searchVal) ||
          basedatos.includes(searchVal) ||
          descripcion.includes(searchVal) ||
          host.includes(searchVal) ||
          usuario.includes(searchVal) ||
          puerto.includes(searchVal)
        );
      });
    }

    // Ordenar estrictamente por nivel de actividad real:
    // 1) En pool activas (mayor uso/sesiones/saturación, luego menor latencia)
    // 2) En pool con alerta/error
    // 3) Habilitadas sin pool
    // 4) Inactivas
    const puntajeActividad = (item: any): number => {
      const live = item?.liveInfo;
      if (live && live.activa && !live.error) return 4;
      if (live) return 3;
      if (this.isRowActive(item)) return 2;
      return 1;
    };

    const usoActividad = (item: any): number => {
      const pool = item?.liveInfo?.pool;
      if (!pool) return 0;
      return (
        (Number(pool.in_use) || 0) * 100 +
        (Number(pool.sessions_in_progress) || 0) * 100 +
        (Number(pool.saturacion_pct) || 0)
      );
    };

    filtered.sort((a, b) => {
      const diffScore = puntajeActividad(b) - puntajeActividad(a);
      if (diffScore !== 0) return diffScore;

      const diffUso = usoActividad(b) - usoActividad(a);
      if (diffUso !== 0) return diffUso;

      const aLat = a?.liveInfo?.latencia_ms ?? Number.MAX_SAFE_INTEGER;
      const bLat = b?.liveInfo?.latencia_ms ?? Number.MAX_SAFE_INTEGER;
      if (aLat !== bLat) return aLat - bLat;

      return String(a?.id || a?.driver || '').localeCompare(
        String(b?.id || b?.driver || ''),
        'es',
      );
    });

    this.pageActual = 1;

    this._rowData.set(filtered);
    this._count.set(filtered.length);
    this.recalcularPaginacion();
    if (this.table) {
      this.table.offset = 0;
    }
  }

  // =========================================================================
  // Catálogos Auxiliares (Drivers, Hosts, Aplicaciones)
  // =========================================================================

  public CargarDrivers(): void {
    // Catálogo único sin duplicados por versión (mismo motor Pure Go)
    this.drivers = [...this.pureGoDriversCatalog];
    this.comunicacionesService
      .ListarDrivers()
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (data) => {
          const remote = Array.isArray(data) ? data : [];
          const merged = new Map<string, any>();
          for (const d of this.pureGoDriversCatalog) {
            merged.set(d.id, { ...d });
          }
          for (const r of remote) {
            const rawId = String(r?.id || '').trim();
            if (!rawId) continue;
            const canonical = this.canonicalizeDriverId(rawId);
            // Si ya existe el motor canónico (ej. postgres13 -> postgres), no duplicar
            if (merged.has(canonical)) continue;
            merged.set(canonical, {
              id: rawId,
              nombre: r?.nombre || rawId,
              categoria: 'Otros Motores',
              defaultPort: '',
              engineTag: 'Driver',
            });
          }
          this.drivers = Array.from(merged.values());
          this.cdr.detectChanges();
        },
        error: (err) => console.error(err),
      });
  }

  public ListarHostname(): void {
    this.comunicacionesService
      .Listar()
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (data) => {
          this.hosts = Array.isArray(data)
            ? data
            : Array.isArray(data?.Cuerpo)
              ? data.Cuerpo
              : [];
        },
        error: (err) => console.error(err),
      });
  }

  public CargarListaAplicaciones(): void {
    const req: IAPICore = {
      funcion: environment.functions.LISTAR_APLICACIONES,
      parametros: '',
      valores: {},
    };
    this.apiService
      .Ejecutar(req)
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (data) => {
          const raw = Array.isArray(data?.Cuerpo)
            ? data.Cuerpo
            : Array.isArray(data)
              ? data
              : [];
          this._ListaAplicaciones.set(
            raw.map((e: any) => {
              const nombreApp = String(e.nombre || e.identificador || e.id || '').trim();
              const versionApp = String(e.VERSION || e.version || '').trim();
              return {
                ...e,
                id: e.id || e.identificador || nombreApp,
                identificador: e.identificador || e.id || nombreApp,
                nombre: nombreApp,
                name: versionApp ? `${nombreApp} : ${versionApp}` : nombreApp,
              };
            }),
          );
        },
        error: (err) => console.error(err),
      });
  }

  // =========================================================================
  // Modales CRUD (Agregar / Editar con Validación Estricta) & Prueba Conexión
  // =========================================================================

  public LimpiarForm(): void {
    this.submitted = false;
    this.isSaving = false;
    this.isTestingConnection = false;
    this.testConnectionFeedback = null;
    this.showBaseDatos = false;
    this.showPuente = false;
    this.lbd = 'Base de Datos';
    this.passwordTextType = false;
    if (this.loginForm) {
      this.loginForm.reset({
        id: '',
        usuario: '',
        basedatos: '',
        url: '',
        surl: '',
        sslmode: '',
        estatus: true,
        driver: null,
        clave: '',
        protocolo: '',
        host: null,
        aplicacion: '',
        puerto: '',
        descripcion: '',
      });
      this.loginForm.markAsPristine();
      this.loginForm.markAsUntouched();
    }
  }

  private resolverAplicacionValor(appValue: any): string {
    if (!appValue) return '';
    const target = (
      typeof appValue === 'object'
        ? appValue.nombre || appValue.identificador || appValue.id || ''
        : String(appValue)
    ).trim();
    if (!target) return '';

    const lista = this._ListaAplicaciones() || [];
    const match = lista.find((item: any) => {
      const t = target.toLowerCase();
      return (
        String(item.nombre || '').toLowerCase() === t ||
        String(item.identificador || '').toLowerCase() === t ||
        String(item.id || '').toLowerCase() === t
      );
    });

    if (match) return match.nombre;

    if (lista.length > 0) {
      this._ListaAplicaciones.set([
        ...lista,
        { id: target, identificador: target, nombre: target, name: target },
      ]);
    }
    return target;
  }

  public ModalAdd(modal: any): void {
    (document.activeElement as HTMLElement)?.blur();
    this.isEditMode = false;
    this.LimpiarForm();
    const modalRef = this.modalService.open(modal, {
      centered: true,
      size: 'lg',
      keyboard: true,
      windowClass: 'db-form-modal',
    });
    modalRef.result.then(
      () => this.LimpiarForm(),
      () => this.LimpiarForm(),
    );
  }

  public ModalEdit(modal: any, data: any): void {
    (document.activeElement as HTMLElement)?.blur();
    this.isEditMode = true;
    this.LimpiarForm();
    const canonicalDriver = this.canonicalizeDriverId(data.driver) || data.driver;
    this.CambiarVisibilidadDriver(canonicalDriver);
    const appResolved = this.resolverAplicacionValor(data.aplicacion);
    const estatusResolved =
      data.estatus !== undefined && data.estatus !== null ? this.isRowActive(data) : true;

    this.loginForm.patchValue({
      id: data.id || '',
      usuario: data.usuario || '',
      basedatos: data.basedatos || '',
      url: data.url || '',
      surl: canonicalDriver !== 'puenteurl' ? (data.surl || data.SUrl || data.url || '') : '',
      sslmode: data.sslmode || data.SSLMode || '',
      estatus: estatusResolved,
      driver: canonicalDriver,
      clave: data.clave || '',
      protocolo: data.protocolo || '',
      host: data.host,
      puerto: data.puerto ? String(data.puerto) : '',
      descripcion: data.descripcion || '',
      aplicacion: appResolved,
    });

    const modalRef = this.modalService.open(modal, {
      centered: true,
      size: 'lg',
      keyboard: true,
      windowClass: 'db-form-modal',
    });
    modalRef.result.then(
      () => this.LimpiarForm(),
      () => this.LimpiarForm(),
    );
  }

  public EvaluarConexion(): void {
    this.submitted = true;
    this.loginForm.markAllAsTouched();
    this.testConnectionFeedback = null;

    const driver = this.loginForm.get('driver')?.value;
    const requiredForTest =
      driver === 'puenteurl'
        ? ['host', 'driver', 'protocolo', 'url']
        : ['host', 'driver', 'basedatos', 'puerto', 'usuario', 'clave'];

    const missing = requiredForTest.some((field) => this.loginForm.get(field)?.invalid);
    if (missing) {
      this.utilservice.AlertMini(
        'top-end',
        'warning',
        'Complete los campos obligatorios antes de probar la conexión.',
        3000,
      );
      this.cdr.detectChanges();
      return;
    }

    this.isTestingConnection = true;
    this.cdr.detectChanges();

    this.conexionesService
      .EvaluarConexion(this.prepararObjetoConexion(), 'evaluarconexion')
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (res) => {
          this.isTestingConnection = false;
          const contenido = res?.contenido || res?.Contenido || {};
          const ok = res?.tipo !== 0 && res?.Tipo !== 0 && contenido?.activa !== false;
          const msg = res?.msj || res?.Msj || 'Evaluación exitosa con el motor.';
          const latenciaMs =
            contenido?.latencia_ms !== undefined && contenido?.latencia_ms !== null
              ? Number(contenido.latencia_ms)
              : null;
          const origen = contenido?.origen || '';
          this.testConnectionFeedback = { ok, msg, latenciaMs, origen };
          this.utilservice.AlertMini('top-end', ok ? 'success' : 'error', msg, 3200);
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isTestingConnection = false;
          const body = err?.error || {};
          const contenido = body?.contenido || body?.Contenido || {};
          const msg =
            body?.msj ||
            body?.Msj ||
            body?.error ||
            'No se pudo establecer la conexión. Verifique parámetros y credenciales.';
          const latenciaMs =
            contenido?.latencia_ms !== undefined && contenido?.latencia_ms !== null
              ? Number(contenido.latencia_ms)
              : null;
          const origen = contenido?.origen || '';
          this.testConnectionFeedback = { ok: false, msg, latenciaMs, origen };
          this.utilservice.AlertMini('top-end', 'error', msg, 3800);
          this.cdr.detectChanges();
        },
      });
  }

  public EstablecerConexionModal(): void {
    this.submitted = true;
    this.loginForm.markAllAsTouched();
    this.testConnectionFeedback = null;

    const drv = this.loginForm.get('driver')?.value;
    if (!this.supportsHotPool(drv)) {
      this.utilservice.AlertMini('top-end', 'info', 'Este tipo de driver no usa pool dinámico en caliente.', 2800);
      return;
    }

    if (this.loginForm.get('id')?.invalid || this.loginForm.get('driver')?.invalid || this.loginForm.get('host')?.invalid) {
      this.utilservice.AlertMini('top-end', 'warning', 'Complete Identificador, Host y Driver antes de establecer el pool.', 3000);
      this.cdr.detectChanges();
      return;
    }

    this.isEstablishingConnection = true;
    this.cdr.detectChanges();
    this.conexionesService
      .EvaluarConexion(this.prepararObjetoConexion(), 'establecerconexion')
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (res) => {
          this.isEstablishingConnection = false;
          const contenido = res?.contenido || res?.Contenido || {};
          const ok = res?.tipo !== 0 && res?.Tipo !== 0 && contenido?.activa !== false;
          const msg = res?.msj || res?.Msj || 'Pool dinámico establecido en caliente en Sandra.';
          const latenciaMs =
            contenido?.latencia_ms !== undefined && contenido?.latencia_ms !== null
              ? Number(contenido.latencia_ms)
              : null;
          const tipoMotor = contenido?.tipo_motor || '';
          const reemplazada = Boolean(contenido?.reemplazada);
          const hotSwapped = Boolean(contenido?.registrada_en_caliente);

          this.testConnectionFeedback = {
            ok,
            msg,
            latenciaMs,
            tipoMotor,
            reemplazada,
            hotSwapped,
          };
          this.utilservice.AlertMini(
            'top-end',
            ok ? 'success' : 'error',
            reemplazada ? `${msg} (pool reemplazado · ${latenciaMs ?? 0}ms)` : `${msg} (${latenciaMs ?? 0}ms)`,
            3400,
          );
          if (ok) this.CargarListaConexiones(false, false);
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isEstablishingConnection = false;
          const body = err?.error || {};
          const contenido = body?.contenido || body?.Contenido || {};
          const msg = body?.msj || body?.Msj || body?.error || 'No se logró establecer la conexión en caliente.';
          const latenciaMs =
            contenido?.latencia_ms !== undefined && contenido?.latencia_ms !== null
              ? Number(contenido.latencia_ms)
              : null;
          const tipoMotor = contenido?.tipo_motor || '';
          this.testConnectionFeedback = { ok: false, msg, latenciaMs, tipoMotor };
          this.utilservice.AlertMini('top-end', 'error', msg, 3800);
          this.cdr.detectChanges();
        },
      });
  }

  public abrirModalConectarCredenciales(modal: any, row: any): void {
    if (!row?.id || !this.supportsHotPool(row?.driver)) return;
    (document.activeElement as HTMLElement)?.blur();
    this.hotConnRow = row;
    this.hotConnSslModeOptions = this.getSslModeOptions(row?.driver);
    this.hotConnUserCtrl.setValue(String(row.usuario || '').trim());
    this.hotConnPassCtrl.setValue('');
    this.hotConnSslModeCtrl.setValue(String(row.sslmode || row.SSLMode || '').trim());
    this.hotConnUserCtrl.markAsUntouched();
    this.hotConnPassCtrl.markAsUntouched();
    this.hotConnShowPass = false;
    this.isHotConnecting = false;
    this.hotConnFeedback = null;

    this.modalService.open(modal, {
      centered: true,
      size: 'md',
      keyboard: true,
      windowClass: 'db-form-modal',
    });
  }

  public confirmarEstablecerConCredenciales(modal: any): void {
    this.hotConnUserCtrl.markAsTouched();
    this.hotConnPassCtrl.markAsTouched();
    if (!this.hotConnRow || this.hotConnUserCtrl.invalid || this.hotConnPassCtrl.invalid) {
      this.utilservice.AlertMini('top-end', 'warning', 'Indique usuario y clave para establecer la conexión en caliente.', 2800);
      return;
    }

    this.isHotConnecting = true;
    this.hotConnFeedback = null;
    this.cdr.detectChanges();

    const canonicalDriver = this.canonicalizeDriverId(this.hotConnRow.driver) || this.hotConnRow.driver;
    const surlVal = String(this.hotConnRow.surl || this.hotConnRow.SUrl || this.hotConnRow.url || '').trim();
    const payload = {
      ...this.hotConnRow,
      driver: canonicalDriver,
      usuario: String(this.hotConnUserCtrl.value || '').trim(),
      clave: String(this.hotConnPassCtrl.value || ''),
      sslmode: String(this.hotConnSslModeCtrl.value || '').trim(),
      url: canonicalDriver !== 'puenteurl' ? surlVal : String(this.hotConnRow.url || '').trim(),
      surl: surlVal,
    };

    this.conexionesService
      .EvaluarConexion(payload, 'establecerconexion')
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (res) => {
          this.isHotConnecting = false;
          const contenido = res?.contenido || res?.Contenido || {};
          const ok = res?.tipo !== 0 && res?.Tipo !== 0 && contenido?.activa !== false;
          const latenciaMs =
            contenido?.latencia_ms !== undefined && contenido?.latencia_ms !== null
              ? Number(contenido.latencia_ms)
              : null;
          const tipoMotor = contenido?.tipo_motor || '';
          const reemplazada = Boolean(contenido?.reemplazada);
          const msg = res?.msj || res?.Msj || `Conexión ${payload.id} establecida en caliente.`;

          this.hotConnFeedback = { ok, msg, latenciaMs, tipoMotor, reemplazada };
          this.utilservice.AlertMini(
            'top-end',
            ok ? 'success' : 'error',
            ok ? `${msg} (${reemplazada ? 'Swap atómico' : 'Pool nuevo'} · ${latenciaMs ?? 0}ms)` : msg,
            3500,
          );
          if (ok) {
            this.CargarListaConexiones(false, false);
            setTimeout(() => modal?.close('connected'), 900);
          }
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isHotConnecting = false;
          const body = err?.error || {};
          const contenido = body?.contenido || body?.Contenido || {};
          const msg = body?.msj || body?.Msj || body?.error || `No se logró establecer ${payload.id}.`;
          const latenciaMs =
            contenido?.latencia_ms !== undefined && contenido?.latencia_ms !== null
              ? Number(contenido.latencia_ms)
              : null;
          this.hotConnFeedback = { ok: false, msg, latenciaMs, tipoMotor: contenido?.tipo_motor || '' };
          this.utilservice.AlertMini('top-end', 'error', msg, 3800);
          this.cdr.detectChanges();
        },
      });
  }

  private prepararObjetoConexion(): any {
    const raw = { ...this.loginForm.getRawValue() };
    const canonicalDriver = this.canonicalizeDriverId(raw.driver) || String(raw.driver || '').trim();
    raw.id = String(raw.id || '').trim();
    raw.usuario = String(raw.usuario || '').trim();
    raw.basedatos = String(raw.basedatos || '').trim();
    raw.puerto = String(raw.puerto || '').trim();
    raw.surl = String(raw.surl || '').trim();
    raw.url = canonicalDriver === 'puenteurl' ? String(raw.url || '').trim() : raw.surl;
    raw.sslmode = String(raw.sslmode || '').trim();
    raw.descripcion = String(raw.descripcion || '').trim();
    raw.aplicacion = this.resolverAplicacionValor(raw.aplicacion);
    return raw;
  }

  public SubmitConexion(): void {
    this.submitted = true;
    this.loginForm.markAllAsTouched();

    if (this.loginForm.invalid) {
      this.utilservice.AlertMini(
        'top-end',
        'warning',
        this.isEditMode
          ? 'Revise los campos obligatorios antes de actualizar la conexión.'
          : 'Complete todos los campos obligatorios para registrar la conexión.',
        3200,
      );
      this.cdr.detectChanges();
      return;
    }

    const payload = this.prepararObjetoConexion();

    // Evitar duplicado de ID al registrar una conexión nueva
    if (!this.isEditMode) {
      const exists = this._tempData().some(
        (c) => String(c?.id || '').trim().toLowerCase() === payload.id.toLowerCase(),
      );
      if (exists) {
        this.utilservice.AlertMini(
          'top-end',
          'warning',
          `Ya existe una conexión registrada con el identificador "${payload.id}".`,
          3500,
        );
        return;
      }
    }

    this.isSaving = true;
    const obj = {
      coleccion: environment.colecciones.SYS_DRIVERS,
      objeto: payload,
      donde: JSON.stringify({ id: payload.id }),
      driver: environment.driver.PRINCIPAL,
      upsert: true,
    };

    const wasEdit = this.isEditMode;
    const isLiveActive = wasEdit && this.liveMap.has(payload.id.toLowerCase()) && this.supportsHotPool(payload.driver) && payload.estatus === true;

    this.apiService
      .ExecColeccion(obj)
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (data) => {
          this.isSaving = false;
          this.modalService.dismissAll('Guardado');
          this.utilservice.AlertMini(
            'top-end',
            'success',
            wasEdit
              ? `Conexión "${payload.id}" actualizada correctamente.`
              : `Conexión "${data?.UpsertedID || payload.id}" registrada correctamente.`,
            3000,
          );
          this.LimpiarForm();
          if (isLiveActive) {
            this.conexionesService
              .EvaluarConexion(payload, 'establecerconexion')
              .pipe(takeUntil(this._unsubscribeAll))
              .subscribe({
                next: () => {
                  this.utilservice.AlertMini('top-end', 'info', `Pool en caliente "${payload.id}" actualizado (swap atómico).`, 2800);
                  this.CargarListaConexiones(true, false);
                },
                error: () => {
                  this.CargarListaConexiones(true, false);
                },
              });
          } else {
            this.CargarListaConexiones(true, false);
          }
        },
        error: () => {
          this.isSaving = false;
          this.utilservice.AlertMini('top-end', 'error', 'Error al guardar los datos de la conexión.', 3200);
          this.cdr.detectChanges();
        },
      });
  }

  // =========================================================================
  // Modal Diagnóstico Seguro: Conexión TCP, TLS/HTTP, Superficie y Nmap
  // =========================================================================

  public diagTab: 'tcp' | 'seguridad' | 'nmap' = 'tcp';
  public diagPuertosCtrl = new FormControl('');
  public isScanningTcp: boolean = false;
  public isCheckingTls: boolean = false;
  public diagErrorMsg: string = '';
  public tcpScanResult: DiagnosticoHostScanResultado | null = null;
  public tcpScanDurationMs: number = 0;
  public tlsCheckResult: DiagnosticoURLCheckResultado | null = null;
  public securityScore: number = 100;
  public securityFindings: Array<{
    severity: 'ok' | 'warn' | 'critical';
    title: string;
    detail: string;
  }> = [];

  private resolverPuertoDriver(data: any): number {
    const explicit = Number(data?.puerto || 0);
    if (Number.isInteger(explicit) && explicit >= 1 && explicit <= 65535) {
      return explicit;
    }
    const drv = String(data?.driver || '').toLowerCase();
    if (drv.includes('mysql') || drv.includes('mariadb')) return 3306;
    if (drv.includes('postgres') || drv.includes('pgsql')) return 5432;
    if (drv.includes('mongo') || drv.includes('mgdba')) return 27017;
    if (drv.includes('sqlserver') || drv.includes('mssql')) return 1433;
    if (drv.includes('oracle')) return 1521;
    if (drv.includes('sybase') || drv.includes('tds')) return 5000;
    if (drv.includes('redis')) return 6379;
    if (drv.includes('couch')) return 5984;
    if (drv.includes('rethink')) return 28015;
    if (drv.includes('url')) {
      return String(data?.host || '').toLowerCase().startsWith('http://') ? 80 : 443;
    }
    return 3306;
  }

  public ModalEscaneo(modal: any, data: any): void {
    this.data = data;
    this.diagTab = 'tcp';
    this.diagErrorMsg = '';
    this.tcpScanResult = null;
    this.tlsCheckResult = null;
    this.securityFindings = [];
    this.securityScore = 100;

    // Seleccionar únicamente el puerto del driver configurado (ej. MySQL -> 3306)
    const driverPort = this.resolverPuertoDriver(data);
    this.diagPuertosCtrl.setValue(String(driverPort));

    this.xrsCtrl.setValue(
      `Objetivo: ${data?.host || 'servidor'}:${driverPort} (${data?.driver || 'motor'})\n` +
      `Presione "Ejecutar Nmap Profundo" para lanzar el reconocimiento Nmap remoto (Fnx_ScanRed).`,
    );

    this.modalService.open(modal, {
      centered: true,
      size: 'xl',
      keyboard: true,
      windowClass: 'db-form-modal diag-modal-xl',
    });

    // Ejecutar sonda TCP segura tras montar el modal en el DOM
    setTimeout(() => {
      this.ejecutarDiagnosticoTcpSeguro();
    }, 80);
  }

  public ejecutarDiagnosticoTcpSeguro(): void {
    const rawHost = String(this.data?.host || '').trim();
    if (!rawHost) {
      this.diagErrorMsg = 'La conexión no tiene un host configurado para diagnosticar.';
      this.utilservice.AlertMini('top-end', 'warning', this.diagErrorMsg, 2500);
      this.cdr.detectChanges();
      return;
    }

    // Limpiar posible protocolo y puerto embebido en host (ej. http://host:8080/ruta o 10.0.0.1:3306)
    let cleanHost = rawHost;
    try {
      if (/^https?:\/\//i.test(rawHost)) {
        cleanHost = new URL(rawHost).hostname;
      } else if (rawHost.includes(':') && !rawHost.includes(']')) {
        cleanHost = rawHost.split(':')[0].trim();
      }
    } catch {}

    const driverPort = this.resolverPuertoDriver(this.data);
    const parsedPorts = String(this.diagPuertosCtrl.value || '')
      .split(/[\s,;]+/)
      .map((p) => Number(p.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 65535);
    const puertosFinal = parsedPorts.length > 0 ? parsedPorts : [driverPort];

    this.isScanningTcp = true;
    this.diagErrorMsg = '';
    this.tcpScanResult = null;
    this.cdr.detectChanges();

    this.apiService
      .DiagnosticoEscanearRed({
        ips: [cleanHost],
        puertos: puertosFinal,
        timeout_ms: 1500,
        concurrencia: 8,
        resolver_dns: false,
      })
      .pipe(
        timeout(10000),
        takeUntil(this._unsubscribeAll),
        finalize(() => {
          this.isScanningTcp = false;
          this.cdr.detectChanges();
        }),
      )
      .subscribe({
        next: (resp) => {
          this.tcpScanDurationMs = resp?.duracion_ms || 0;
          const first = resp?.resultados?.[0] || null;
          if (first) {
            this.tcpScanResult = {
              ...first,
              puertos_abiertos: Array.isArray(first.puertos_abiertos) ? first.puertos_abiertos : [],
            };
          } else {
            this.tcpScanResult = {
              ip: cleanHost,
              estado: 'inactivo',
              latencia_ms: 0,
              puertos_abiertos: [],
              puertos_probados: puertosFinal.length,
            };
          }
          this.evaluarAnalisisSeguro();

          const abiertos = (this.tcpScanResult.puertos_abiertos || []).map((p) => p.puerto);
          const isWeb =
            String(this.data?.driver || '').toLowerCase().includes('url') ||
            abiertos.includes(443) ||
            abiertos.includes(8443) ||
            abiertos.includes(80);
          if (isWeb && !this.tlsCheckResult) {
            this.ejecutarVerificacionTlsHttp(cleanHost, abiertos);
          }

          this.cdr.detectChanges();
        },
        error: (err) => {
          this.diagErrorMsg =
            err?.name === 'TimeoutError'
              ? `Tiempo de espera agotado sondeando ${cleanHost}:${puertosFinal.join(',')}.`
              : err?.error?.error || err?.message || 'Error ejecutando sonda TCP segura.';
          this.utilservice.AlertMini('top-end', 'error', this.diagErrorMsg, 3200);
          this.cdr.detectChanges();
        },
      });
  }

  public ejecutarVerificacionTlsHttp(hostOverride?: string, openPorts?: number[]): void {
    const rawHost = hostOverride || String(this.data?.host || '').trim();
    if (!rawHost) return;

    let urlObjetivo = rawHost;
    if (!/^https?:\/\//i.test(urlObjetivo)) {
      const ports = openPorts || (this.tcpScanResult?.puertos_abiertos || []).map((p) => p.puerto);
      const useHttps = ports.includes(443) || ports.includes(8443) || Number(this.data?.puerto) === 443;
      const customPort = ports.includes(8443) && !ports.includes(443) ? ':8443' : '';
      urlObjetivo = `${useHttps ? 'https' : 'http'}://${rawHost}${customPort}`;
    }

    this.isCheckingTls = true;
    this.cdr.detectChanges();

    this.apiService
      .DiagnosticoVerificarURL({
        url: urlObjetivo,
        metodo: 'HEAD',
        timeout_ms: 4000,
        seguir_redirecciones: true,
      })
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (resp) => {
          this.isCheckingTls = false;
          this.tlsCheckResult = resp?.resultado || (resp?.url ? resp : null);
          this.evaluarAnalisisSeguro();
          this.cdr.detectChanges();
        },
        error: () => {
          this.isCheckingTls = false;
          this.cdr.detectChanges();
        },
      });
  }

  private evaluarAnalisisSeguro(): void {
    const findings: Array<{ severity: 'ok' | 'warn' | 'critical'; title: string; detail: string }> = [];
    let score = 100;

    const targetPort = Number(this.data?.puerto || 0);
    const abiertos = this.tcpScanResult?.puertos_abiertos || [];
    const openNums = abiertos.map((p) => p.puerto);

    // 1. Disponibilidad del puerto principal del motor BD
    if (this.tcpScanResult) {
      if (targetPort > 0) {
        const match = abiertos.find((p) => p.puerto === targetPort);
        if (match) {
          findings.push({
            severity: 'ok',
            title: `Puerto objetivo :${targetPort} accesible`,
            detail: `Handshake TCP exitoso en ${match.latencia_ms ?? this.tcpScanResult.latencia_ms ?? 0} ms.`,
          });
        } else {
          score -= 35;
          findings.push({
            severity: 'critical',
            title: `Puerto objetivo :${targetPort} cerrado o filtrado`,
            detail: `El motor ${this.data?.driver || 'BD'} no responde en ${this.data?.host}:${targetPort}. Revise firewall o servicio.`,
          });
        }
      }

      // 2. Exposición de puertos administrativos / riesgosos
      const riskyMap: Record<number, string> = {
        21: 'FTP sin cifrado',
        23: 'Telnet en texto plano',
        445: 'SMB expuesto',
        3389: 'RDP expuesto',
        6379: 'Redis expuesto',
      };
      const riskyOpen = openNums.filter((p) => riskyMap[p]);
      if (riskyOpen.length > 0) {
        score -= 25;
        findings.push({
          severity: 'critical',
          title: `Puertos sensibles expuestos (${riskyOpen.join(', ')})`,
          detail: riskyOpen.map((p) => `:${p} ${riskyMap[p]}`).join(' · ') + '. Se recomienda restringir por firewall/VPN.',
        });
      }

      if (openNums.includes(22)) {
        score -= 5;
        findings.push({
          severity: 'warn',
          title: 'Administración SSH (:22) visible en el mismo host',
          detail: 'Verifique que el acceso SSH esté restringido a bastiones o llaves autorizadas.',
        });
      }

      // 3. Evaluación de latencia TCP
      const lat = Number(this.tcpScanResult.latencia_ms || 0);
      if (lat > 150) {
        score -= 10;
        findings.push({
          severity: 'warn',
          title: `Latencia TCP elevada (${lat} ms)`,
          detail: 'Supera el umbral recomendado (≤ 150 ms) para conexiones de base de datos en caliente.',
        });
      } else if (lat > 0) {
        findings.push({
          severity: 'ok',
          title: `Latencia de enlace óptima (${lat} ms)`,
          detail: 'Respuesta TCP saludable para pools concurrentes de Sandra.',
        });
      }
    }

    // 4. Análisis TLS / Certificado
    if (this.tlsCheckResult) {
      if (this.tlsCheckResult.tls_valido === false) {
        score -= 20;
        findings.push({
          severity: 'critical',
          title: 'Certificado TLS inválido o vencido',
          detail: this.tlsCheckResult.error || 'Se detectó un problema de validación TLS en el extremo remoto.',
        });
      } else if (this.tlsCheckResult.tls_valido === true) {
        findings.push({
          severity: 'ok',
          title: 'Transporte HTTPS / TLS verificado',
          detail: `Certificado válido${this.tlsCheckResult.tls_expira ? ' · Expira: ' + this.tlsCheckResult.tls_expira : ''} · TLS ${this.tlsCheckResult.tls_ms ?? 0} ms.`,
        });
      } else if (openNums.includes(80) && !openNums.includes(443)) {
        score -= 10;
        findings.push({
          severity: 'warn',
          title: 'Servicio HTTP (:80) sin HTTPS (:443)',
          detail: 'Se detectó puerto 80 abierto sin equivalente cifrado en puerto 443.',
        });
      }
    }

    this.securityScore = Math.max(0, Math.min(100, score));
    this.securityFindings = findings;
  }

  public esPuertoObjetivo(puerto: number): boolean {
    return Number(this.data?.puerto || 0) === puerto;
  }

  public copiarSalidaNmap(): void {
    const txt = String(this.xrsCtrl.value || '');
    if (!txt) return;
    navigator.clipboard.writeText(txt).then(() => {
      this.utilservice.AlertMini('top-end', 'success', 'Salida de consola copiada', 2000);
    });
  }

  public async ScanRed(): Promise<void> {
    this.diagTab = 'nmap';
    this.xrsCtrl.setValue('Ejecutando escaneo Nmap remoto (Fnx_ScanRed), por favor espere...');
    this.btnShow = false;
    const fnx = {
      funcion: 'Fnx_ScanRed',
      host: this.data?.host,
      puerto: this.data?.puerto,
    };

    try {
      const data: any = await this.apiService.ExecFnx(fnx).toPromise();
      this.utilservice.AlertMini('top-end', 'success', 'Ejecutando escaneo Nmap profundo', 3000);
      const scanResult: any = await this.apiService.ConsultarPidScan(data.contenido.id, fnx);
      this.xrsCtrl.setValue(scanResult.rs || 'Escaneo Nmap completado exitosamente.');
    } catch (error) {
      console.error('Error en ScanRed:', error);
      const hostInfo = this.data?.host
        ? `${this.data.host}:${this.data?.puerto || '3306'}`
        : 'Servidor Remoto';
      this.xrsCtrl.setValue(
        `Diagnóstico Nmap para ${hostInfo}:\n- No se pudo obtener respuesta directa de Fnx_ScanRed.\n- Utilice la pestaña "Sonda TCP Segura" para verificación concurrente nativa.`,
      );
      this.utilservice.AlertMini('top-end', 'warning', 'Escaneo Nmap finalizado con observaciones', 3000);
    } finally {
      this.btnShow = true;
      this.cdr.detectChanges();
    }
  }
}
