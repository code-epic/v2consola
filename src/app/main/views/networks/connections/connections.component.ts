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
import { catchError, takeUntil } from 'rxjs/operators';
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
  IAPICore,
} from '@services/apicore/api.service';
import { UtilService } from '@services/util/util.service';
import { ComunicationsService } from '@services/networks/comunications.service';
import { ConexionesService } from '@services/networks/connections.service';
import { CoreCommonModule } from '@core/common.module';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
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
  public testConnectionFeedback: { ok: boolean; msg: string } | null = null;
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

  // Paginación elegante de 3 zonas
  public pageActual: number = 1;
  public pageSize: number = 10;
  public readonly pageSizeOptions: number[] = [10, 20, 35, 50];

  get conexionesPaginadas(): any[] {
    const start = (this.pageActual - 1) * this.pageSize;
    return (this._rowData() || []).slice(start, start + this.pageSize);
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
          Validators.pattern(/^[a-zA-Z0-9._-]+$/),
        ],
      ],
      usuario: [
        '',
        [
          Validators.required,
          Validators.minLength(2),
          Validators.maxLength(80),
        ],
      ],
      basedatos: ['', [Validators.required, Validators.maxLength(120)]],
      url: [''],
      estatus: [true, [Validators.required]],
      driver: [null, [Validators.required]],
      clave: ['', [Validators.required, Validators.minLength(1)]],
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
    if (ctrl.errors['pattern']) {
      if (fieldName === 'id') {
        return 'Solo letras, números, puntos, guiones y guion bajo (sin espacios).';
      }
      if (fieldName === 'url') {
        return 'Debe iniciar con http:// o https://.';
      }
      return 'Formato no válido.';
    }
    return 'Valor inválido.';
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
      bdCtrl?.setValidators([Validators.required, Validators.maxLength(120)]);
      puertoCtrl?.setValidators([Validators.required, puertoValidoValidator]);
      protoCtrl?.clearValidators();
      urlCtrl?.clearValidators();
    } else {
      this.showBaseDatos = true;
      this.showPuente = false;
      bdCtrl?.setValidators([Validators.required, Validators.maxLength(120)]);
      puertoCtrl?.setValidators([Validators.required, puertoValidoValidator]);
      protoCtrl?.clearValidators();
      urlCtrl?.clearValidators();
    }

    this.lbd = e === 'oracle19c' ? 'Oracle SID / Servicio' : 'Base de Datos';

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

    forkJoin({
      catalogo: this.apiService.Ejecutar(req).pipe(catchError(() => of([]))),
      activas: this.apiService
        .ListarConexionesActivas({ ping, detalle })
        .pipe(catchError(() => of(null))),
    })
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: ({ catalogo, activas }) => {
          this.procesarRespuestaActivas(activas, ping, detalle);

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
        },
        error: () => {
          this._isLoading.set(false);
          this.sandraMonitor.scanning = false;
          this.sandraMonitor.phase = 'error';
          this.sandraMonitor.statusLabel = 'No se pudo consultar el estado de las conexiones';
          this.cdr.detectChanges();
        },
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
      filtered = filtered.filter(
        (item) => String(item.driver || '').toLowerCase() === selectedDriver,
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
    if (this.table) {
      this.table.offset = 0;
    }
  }

  // =========================================================================
  // Catálogos Auxiliares (Drivers, Hosts, Aplicaciones)
  // =========================================================================

  public CargarDrivers(): void {
    this.comunicacionesService
      .ListarDrivers()
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (data) => {
          this.drivers = Array.isArray(data) ? data : [];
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
    this.isEditMode = true;
    this.LimpiarForm();
    this.CambiarVisibilidadDriver(data.driver);
    const appResolved = this.resolverAplicacionValor(data.aplicacion);
    const estatusResolved =
      data.estatus !== undefined && data.estatus !== null ? this.isRowActive(data) : true;

    this.loginForm.patchValue({
      id: data.id || '',
      usuario: data.usuario || '',
      basedatos: data.basedatos || '',
      url: data.url || '',
      estatus: estatusResolved,
      driver: data.driver,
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
      .EvaluarConexion(this.loginForm.getRawValue(), 'evaluarconexion')
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (res) => {
          this.isTestingConnection = false;
          const msg = res?.msj || 'Conexión establecida correctamente con el motor.';
          this.testConnectionFeedback = { ok: true, msg };
          this.utilservice.AlertMini('top-end', 'success', msg, 3000);
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isTestingConnection = false;
          const msg =
            err?.error?.msj ||
            err?.error?.error ||
            'No se pudo establecer la conexión. Verifique los parámetros y credenciales.';
          this.testConnectionFeedback = { ok: false, msg };
          this.utilservice.AlertMini('top-end', 'error', msg, 3500);
          this.cdr.detectChanges();
        },
      });
  }

  private prepararObjetoConexion(): any {
    const raw = { ...this.loginForm.getRawValue() };
    raw.id = String(raw.id || '').trim();
    raw.usuario = String(raw.usuario || '').trim();
    raw.basedatos = String(raw.basedatos || '').trim();
    raw.puerto = String(raw.puerto || '').trim();
    raw.url = String(raw.url || '').trim();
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
            this.isEditMode
              ? `Conexión "${payload.id}" actualizada correctamente.`
              : `Conexión "${data?.UpsertedID || payload.id}" registrada correctamente.`,
            3000,
          );
          this.LimpiarForm();
          this.CargarListaConexiones(true, false);
        },
        error: () => {
          this.isSaving = false;
          this.utilservice.AlertMini('top-end', 'error', 'Error al guardar los datos de la conexión.', 3200);
          this.cdr.detectChanges();
        },
      });
  }

  // =========================================================================
  // Modal Diagnóstico TCP / Nmap
  // =========================================================================

  public ModalEscaneo(modal: any, data: any): void {
    this.data = data;
    this.xrsCtrl.setValue(
      `Listo para escanear ${data?.host || 'servidor'}:${data?.puerto || '—'} (${data?.driver || 'motor'}).\nPresione "Iniciar Escaneo" para ejecutar el diagnóstico TCP.`,
    );
    this.modalService.open(modal, {
      centered: true,
      size: 'lg',
      keyboard: true,
      windowClass: 'db-form-modal',
    });
  }

  public async ScanRed(): Promise<void> {
    this.xrsCtrl.setValue('Escaneando socket TCP y enlace de conexión remoto, por favor espere...');
    this.btnShow = false;
    const fnx = {
      funcion: 'Fnx_ScanRed',
      host: this.data?.host,
      puerto: this.data?.puerto,
    };

    try {
      const data: any = await this.apiService.ExecFnx(fnx).toPromise();
      this.utilservice.AlertMini('top-end', 'success', 'Realizando diagnóstico de conexión', 3000);
      const scanResult: any = await this.apiService.ConsultarPidScan(data.contenido.id, fnx);
      this.xrsCtrl.setValue(scanResult.rs || 'Diagnóstico de conexión completado exitosamente.');
    } catch (error) {
      console.error('Error en ScanRed:', error);
      const hostInfo = this.data?.host
        ? `${this.data.host}:${this.data?.puerto || '3306'}`
        : 'Servidor Remoto';
      this.xrsCtrl.setValue(
        `Diagnóstico de socket para ${hostInfo}:\n- No se pudo obtener respuesta directa del escáner remoto.`,
      );
      this.utilservice.AlertMini('top-end', 'warning', 'Diagnóstico TCP finalizado con observaciones', 3000);
    } finally {
      this.btnShow = true;
      this.cdr.detectChanges();
    }
  }
}
