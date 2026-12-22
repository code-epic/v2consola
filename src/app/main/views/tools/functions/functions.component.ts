import { ChangeDetectorRef, Component, OnDestroy, OnInit, ViewChild, ViewEncapsulation, signal } from "@angular/core"
import { Subject, timer } from "rxjs"
import { takeUntil } from "rxjs/operators"
import {
  ColumnMode,
  DatatableComponent,
  SelectionType,
} from "@swimlane/ngx-datatable"

import {
  ApiService,
  IAPICore,
  ProcessID,
  RestoreAPI,
  SolicitudMongoExport,
  SolicitudMongoImport,
} from "@services/apicore/api.service"
import { FileService } from "@services/apicore/file.service"
import { MensajeService } from "@services/util/mensaje.service"
import {
  SandraMongoPipeComponent,
  SandraMongoPipeState,
} from "../shared/sandra-mongo-pipe/sandra-mongo-pipe.component"
import { WsocketsService } from "@services/websockets/wsockets.service"
import {
  NgbModal,
  NgbModalConfig,
} from "@ng-bootstrap/ng-bootstrap"
import {
  FormControl,
  UntypedFormBuilder,
  UntypedFormGroup,
  Validators,
} from "@angular/forms"
import { UtilService } from "@services/util/util.service"
import { DominioService } from "@services/seguridad/dominio.service"
import { IFunciones } from "@services/tools/functions.service"
import Swal from "sweetalert2"
import { environment } from "environments/environment"
import { TaskService } from "@services/apicore/task.service"

import { CommonModule } from "@angular/common"
import { FormsModule, ReactiveFormsModule } from "@angular/forms"
import { RouterModule } from "@angular/router"
import { CoreDirectivesModule } from "@core/directives/directives"
import { CorePipesModule } from "@core/pipes/pipes.module"
import { NgbModule } from "@ng-bootstrap/ng-bootstrap"
import { NgxDatatableModule } from "@swimlane/ngx-datatable"
import { NgSelectModule } from "@ng-select/ng-select"
import { CodemirrorModule } from "@ctrl/ngx-codemirror"
import 'app/shared/codemirror-setup';
import { ContentHeaderComponent } from "app/layout/components/content-header/content-header.component"

@Component({
    selector: "app-functions",
    templateUrl: "./functions.component.html",
    styleUrls: ["./functions.component.scss"],
    encapsulation: ViewEncapsulation.None,
    providers: [NgbModalConfig, NgbModal],
    standalone: true,
    imports: [
        CommonModule,
        FormsModule,
        ReactiveFormsModule,
        RouterModule,
        CoreDirectivesModule,
        CorePipesModule,
        NgbModule,
        NgxDatatableModule,
        NgSelectModule,
        CodemirrorModule,
        ContentHeaderComponent,
        SandraMongoPipeComponent,
    ]
})
export class FunctionsComponent implements OnInit, OnDestroy {
  private _unsubscribeAll = new Subject<void>();
  private _pipeTimer: any = null;

  public exportFormatCtrl = new FormControl<'json' | 'csv'>('json');
  public exportFileNameCtrl = new FormControl<string>('sys-function');
  public importModeCtrl = new FormControl<'merge' | 'upsert' | 'insert' | 'delete'>('merge');
  public importDropCtrl = new FormControl<boolean>(false);

  // Historial de exports generados (GET /v1/api/db/mongo/exports?coleccion=sys-function)
  public mongoExportsList: any[] = [];
  public isLoadingExports: boolean = false;
  public exportHistoryFormatFilter: '' | 'json' | 'csv' = '';

  public mongoPipeState: SandraMongoPipeState = {
    active: false,
    mode: 'export',
    phase: 'idle',
    coleccion: 'sys-function',
    fileName: '',
    statusLabel: '',
    bytesText: '',
    speedText: '',
    progress: null,
    elapsedSeconds: 0,
    error: '',
  };
  @ViewChild(DatatableComponent) table: DatatableComponent

  public codeMirrorOptions: any = {
    theme: "idea",
    mode: "text/x-sh",
    lineNumbers: true,
    lineWrapping: true,
    foldGutter: true,
    gutters: [
      "CodeMirror-linenumbers",
      "CodeMirror-foldgutter",
      "CodeMirror-lint-markers",
    ],
    autoCloseBrackets: true,
    matchBrackets: true,
    lint: true,
    indentUnit: 2,
    tabSize: 2,
    indentWithTabs: true,
  };

  public xAPI: IAPICore = {
    funcion: "",
    parametros: "",
    relacional: false,
    concurrencia: false,
    protocolo: "",
    ruta: "",
    retorna: false,
    migrar: false,
    modulo: "",
    valores: {},
    coleccion: "",
    http: 0,
    https: 0,
    consumidores: 0,
    puertohttp: 0,
    puertohttps: 0,
    driver: "",
    query: "",
    metodo: "",
    tipo: "",
    prioridad: "",
    entorno: "",
    logs: false,
  };

  public existe: boolean = false
  public fecha = new Date().toISOString()
  public Fnx: IFunciones = {
    id: "",
    tipo: "S",
    nombre: "",
    version: "0.0.1",
    lenguaje: "S",
    categoria: "S",
    retorno: "S",
    codigo: "",
    descripcion: "",
    parametros: "",
    fecha: this.fecha,
    tiempo: "",
    estatus: 0,
  }
  public FnxAux: IFunciones = {
    id: "",
    tipo: "S",
    nombre: "",
    version: "0.0.1",
    lenguaje: "S",
    categoria: "S",
    retorno: "S",
    codigo: "",
    descripcion: "",
    parametros: "",
    fecha: this.fecha,
    tiempo: "",
    estatus: 0,
  }

  public divTiempo: boolean = false

  // Private
  public lbd = "Base de Datos"
  public count
  public isReload = false

  public showBaseDatos = false
  public showPuente = false

  searchValueCtrl = new FormControl('')
  basicSelectedOptionCtrl = new FormControl(10)
  xrsCtrl = new FormControl({value: '', disabled: true})
  btnCategoriaCtrl = new FormControl('')
  exportUsuarioCtrl = new FormControl('')
  exportClaveCtrl = new FormControl('')
  prefijoCtrl = new FormControl('')

  public ListaFunciones = []
  public tempData = []
  public rowData = []
  private _isLoading = signal<boolean>(false);
  get isLoading() { return this._isLoading(); }

  public selectedStatusFilter: string = 'all'; // 'all' | 'activas' | 'inactivas' | 'programadas'
  public selectedLenguajeFilter: string = undefined;
  public selectedTipoFilter: string = undefined;
  public viewMode: 'grid' | 'list' = 'grid';
  public sortByCtrl = new FormControl<'activas' | 'nombre' | 'lenguaje'>('activas');
  public page: number = 1;
  public pageSize: number = 8;

  get pagedFunciones(): any[] {
    const start = (this.page - 1) * this.pageSize;
    return (this.rowData || []).slice(start, start + this.pageSize);
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil((this.rowData?.length || 0) / this.pageSize));
  }

  get pageRangeStart(): number {
    if (!this.rowData || this.rowData.length === 0) return 0;
    return (this.page - 1) * this.pageSize + 1;
  }

  get pageRangeEnd(): number {
    return Math.min(this.page * this.pageSize, this.rowData?.length || 0);
  }

  setViewMode(mode: 'grid' | 'list'): void {
    this.viewMode = mode;
    this.cdr.detectChanges();
  }

  setPageSize(size: number): void {
    this.pageSize = size;
    this.page = 1;
    this.cdr.detectChanges();
  }

  hasActiveFilters(): boolean {
    return Boolean(
      (this.searchValueCtrl.value || '').trim() ||
      this.selectedLenguajeFilter ||
      this.selectedTipoFilter ||
      this.selectedStatusFilter !== 'all'
    );
  }

  copiarNombreFuncion(event: Event, nombre: string): void {
    event.preventDefault();
    event.stopPropagation();
    if (!nombre) return;
    navigator.clipboard.writeText(nombre).then(() => {
      this.utilservice.AlertMini('top-end', 'success', `Copiado: ${nombre}`, 1600);
    });
  }

  getLangMatteClass(lang?: string): string {
    const l = String(lang || '').toUpperCase().trim();
    if (l === 'GO') return 'lang-matte-go';
    if (l === 'PYTHON') return 'lang-matte-python';
    if (l === 'PHP') return 'lang-matte-php';
    if (l === 'RUST') return 'lang-matte-rust';
    if (l === 'BASH' || l === 'SHELL') return 'lang-matte-shell';
    if (l === 'NJS') return 'lang-matte-node';
    return 'lang-matte-default';
  }

  /**
   * Determina si una función está activa
   */
  isRowActive(row: any): boolean {
    if (!row) return false;
    const est = row.estatus;
    return est == 1 || est === true || est === '1' || est === 'ACTIVO' || est === 'activo';
  }

  /**
   * Aplica clases a la fila: borde verde esmeralda si activa, tono mate vino y borde vino si inactiva
   */
  getRowClass = (row: any) => {
    const active = this.isRowActive(row);
    return {
      'row-active': active,
      'row-inactive-wine': !active
    };
  };

  public totalPluginsActivos: number = 0;
  public totalPluginsDisponibles: number = 0;

  get totalFunciones(): number {
    return this.tempData ? this.tempData.length : 0;
  }

  get totalActivas(): number {
    return this.tempData ? this.tempData.filter(f => this.isRowActive(f)).length : 0;
  }

  get totalInactivas(): number {
    return this.tempData ? this.tempData.filter(f => !this.isRowActive(f)).length : 0;
  }

  get totalProgramadas(): number {
    return this.tempData ? this.tempData.filter(f => f.categoria == 'PROGRAM' || (f.tiempo && f.tiempo !== '')).length : 0;
  }

  public driver = undefined
  public drivers = []
  public hosts = []

  public tipo = [
    { id: 1, name: "LOGICA" },
    { id: 2, name: "MATEMATICAS" },
    { id: 3, name: "BASEDATOS" },
  ]
  public estatus = [
    { id: 0, name: "INACTIVO", disabled: false },
    { id: 1, name: "ACTIVO", disabled: false },
    { id: 2, name: "EJECUTANDOSE", disabled: true },
    { id: 3, name: "FINALIZADO", disabled: true },
    { id: 4, name: "ZOMBIE", disabled: true },
  ]
  public lenguaje = [
    { id: 1, name: "PHP", descripcion: "PHP +7", short: "PHP", color: "#6e5fa8", bg: "#f4f2fb", cmMode: "text/x-php" },
    { id: 2, name: "PYTHON", descripcion: "PYTHON", short: "PY", color: "#3b5998", bg: "#edf2fb", cmMode: "text/x-python" },
    { id: 3, name: "RUST", descripcion: "RUST", short: "RS", color: "#8c4627", bg: "#f8eee9", cmMode: "text/x-rustsrc" },
    { id: 4, name: "BASH", descripcion: "SCRIPT BASH", short: "$_", color: "#2e694d", bg: "#e8f5ed", cmMode: "text/x-sh" },
    { id: 5, name: "SHELL", descripcion: "SHELL COMMANDS", short: "SH", color: "#2e694d", bg: "#e8f5ed", cmMode: "text/x-sh" },
    { id: 6, name: "NJS", descripcion: "NODE JS", short: "JS", color: "#2f6b36", bg: "#eef7ec", cmMode: "text/javascript" },
    { id: 7, name: "GO", descripcion: "GOLANG", short: "GO", color: "#0369a1", bg: "#e8f5fa", cmMode: "text/x-go" },
    { id: 8, name: "C++", descripcion: "C++", short: "C++", color: "#46556b", bg: "#edf1f6", cmMode: "text/x-c++src" },
    { id: 9, name: "RDN", descripcion: "REGLAS DE NEGOCIOS", short: "RDN", color: "#7c5828", bg: "#fef6ea", cmMode: "text/x-idn" },
  ]

  // Validación de existencia y versionamiento SemVer (estilo register-api)
  public funcionValidationState: 'idle' | 'ok' | 'duplicate' | 'invalid' = 'idle';
  public funcionValidationMsg: string = '';
  public isEditModalMode: boolean = false;
  public categoria = [
    { id: 1, name: "EXEC", descripcion: "EJECUCION" },
    { id: 2, name: "PROGRAM", descripcion: "TAREA PROGRAMADA" },
    { id: 3, name: "ESCALAR", descripcion: "ESCALABILIDAD" },
  ]
  public retorno = [
    { id: 1, name: "BOOL", descripcion: "LOGICO" },
    { id: 2, name: "STRING", descripcion: "CADENA" },
    { id: 3, name: "ARRAY", descripcion: "ARREGLO" },
    { id: 4, name: "OBJECT", descripcion: "OBJETO" },
    { id: 5, name: "FILE", descripcion: "ARCHIVO" },
    { id: 6, name: "NULL", descripcion: "NULL" },
  ]

  public obj

  // public
  public mac
  public data: any
  public host = ""
  public submitted = false
  public loginForm: UntypedFormGroup
  public contentHeader: object
  public selected = []
  public kitchenSinkRows: any
  public ColumnMode = ColumnMode
  public SelectionType = SelectionType

  public xRestore: RestoreAPI = {
    nombre: "",
    ruta: "",
    pass: "",
    basedatos: "",
    coleccion: "",
    funcion: "",
    user: "",
    file_name: "",
  }
  public ListaAplicaciones
  public fnx
  public driversAPP

  public pID: ProcessID = {
    id: "",
    estatus: false,
    mensaje: "",
    segundos: "",
    contenido: "",
  }

  public llave: string
  public hashcontrol: string
  public archivos = []

  // Carga y Subida de Archivos Masivos (Unificado con API)
  public passwordTextType: boolean = false
  public selectedUploadFile: File | null = null
  public uploadFileSize: string = ''
  public isDragOver: boolean = false

  constructor(
    private apiService: ApiService,
    private fileService: FileService,
    private mensajeService: MensajeService,
    private modalService: NgbModal,
    private _formBuilder: UntypedFormBuilder,
    private utilservice: UtilService,
    private msjService: WsocketsService,
    private taskService: TaskService,
    private dominioService: DominioService,
    private cdr: ChangeDetectorRef,
  ) { }

  // convenience getter for easy access to form fields
  get f() {
    return this.loginForm.controls
  }

  async ngOnInit() {
    this.llave = this.utilservice.GenerarUnicId()
    this.hashcontrol = btoa("XING" + this.llave)

    await this.CargarListaFunciones()
    this.CargarListaAplicaciones()
    this.cargarPluginsResumen()
    this.suscribirCanalMongoPipe()

    timer(0, 1000)
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe(() => {
        this.nowMs = Date.now();
        this.cdr.markForCheck();
      });

    this.loginForm = this._formBuilder.group({
      id: [this.utilservice.GenerarUnicId(), [Validators.required]],
      tipo: [undefined, [Validators.required]],
      nombre: [""],
      version: [this.Fnx.version, [Validators.required]],
      estatus: [undefined, [Validators.required]],
      lenguaje: [undefined, [Validators.required]],
      categoria: [undefined, [Validators.required]],
      retorno: [undefined, [Validators.required]],
      descripcion: ["", [Validators.required]],
      codigo: ["", [Validators.required]],
      aplicacion: [null],
      tiempo: [""],
      fecha: [this.Fnx.fecha],
    })

    this.loginForm.get('categoria')!.valueChanges.subscribe(() =>
      this.SeleccionarPrograma()
    )
    this.loginForm.get('lenguaje')!.valueChanges.subscribe(() =>
      this.cambiarModo()
    )

    this.sortByCtrl.valueChanges.subscribe(() => {
      this.page = 1;
      this.applyCombinedFilters();
    });

    this.contentHeader = {
      headerTitle: "Gestión de Funciones",
      actionButton: true,
      breadcrumb: {
        type: "",
        links: [
          {
            name: "Principal",
            isLink: true,
            link: "/home",
          },
          {
            name: "Herramientas",
            isLink: false,
          },
          {
            name: "Funciones",
            isLink: false,
          },
        ],
      },
    }
  }

  validarVersion(): string {
    const _fnx = this.loginForm ? this.loginForm.getRawValue() : this.Fnx;
    const _aux = this.FnxAux || ({} as any);

    const str = (v: any): string => (v == null ? "" : String(v).trim());

    const baseVersion = str(_aux.version || _fnx.version || "0.0.1");
    const parts = baseVersion.split(".");
    let mayor = parseInt(parts[0], 10);
    let menor = parseInt(parts[1], 10);
    let revision = parseInt(parts[2], 10);

    if (isNaN(mayor)) mayor = 0;
    if (isNaN(menor)) menor = 0;
    if (isNaN(revision)) revision = 1;

    // Regla SemVer X.Y.Z (igual a register-api)
    const cambioMayor =
      str(_fnx.retorno) !== str(_aux.retorno) ||
      str(_fnx.lenguaje) !== str(_aux.lenguaje) ||
      str(_fnx.nombre) !== str(_aux.nombre);

    const cambioMenor =
      str(_fnx.tipo) !== str(_aux.tipo) ||
      str(_fnx.categoria) !== str(_aux.categoria) ||
      str(_fnx.estatus) !== str(_aux.estatus) ||
      str(_fnx.tiempo) !== str(_aux.tiempo);

    const cambioRevision =
      str(_fnx.descripcion) !== str(_aux.descripcion) ||
      str(_fnx.codigo) !== str(_aux.codigo);

    if (cambioMayor) {
      mayor = mayor + 1;
      menor = 0;
      revision = 0;
    } else if (cambioMenor) {
      menor = menor + 1;
      revision = 0;
    } else if (cambioRevision) {
      revision = revision + 1;
    }

    return `${mayor}.${menor}.${revision}`;
  }

  get versionChangeInfo(): { current: string; next: string; level: 'none' | 'revision' | 'menor' | 'mayor'; label: string } {
    const current = String(this.FnxAux?.version || this.loginForm?.getRawValue()?.version || '0.0.1');
    if (!this.isEditModalMode || !this.existe) {
      return { current, next: current, level: 'none', label: 'Inicial' };
    }
    const next = this.validarVersion();
    if (next === current) {
      return { current, next, level: 'none', label: 'Sin cambios' };
    }
    const [cMaj, cMin] = current.split('.').map((n) => parseInt(n, 10) || 0);
    const [nMaj, nMin] = next.split('.').map((n) => parseInt(n, 10) || 0);
    if (nMaj > cMaj) return { current, next, level: 'mayor', label: 'Cambio Mayor' };
    if (nMin > cMin) return { current, next, level: 'menor', label: 'Cambio Menor' };
    return { current, next, level: 'revision', label: 'Revisión' };
  }

  get codigoCharCount(): number {
    return String(this.loginForm?.get('codigo')?.value || '').length;
  }

  get codigoLineCount(): number {
    const code = String(this.loginForm?.get('codigo')?.value || '');
    if (!code) return 0;
    return code.split(/\r?\n/).length;
  }

  get descripcionCharCount(): number {
    return String(this.loginForm?.get('descripcion')?.value || '').length;
  }

  getLanguageMeta(langName?: string): { name: string; descripcion: string; short: string; color: string; bg: string; cmMode: string } {
    const target = String(langName || '').toUpperCase().trim();
    const hit = this.lenguaje.find((l) => l.name === target);
    return (
      hit || {
        name: target || 'SCRIPT',
        descripcion: target || 'SCRIPT',
        short: (target || 'FN').slice(0, 3),
        color: '#6e5fa8',
        bg: '#f4f2fb',
        cmMode: 'text/x-sh',
      }
    );
  }

  validarExistenciaFuncion(): boolean {
    const rawName = String(this.loginForm?.get('nombre')?.value || '').trim();
    const currentId = String(this.loginForm?.getRawValue()?.id || '').trim().toLowerCase();

    if (!rawName || rawName.length < 2) {
      this.funcionValidationState = 'invalid';
      this.funcionValidationMsg = 'Ingrese un nombre válido (mínimo 2 caracteres).';
      return false;
    }

    const duplicate = (this.tempData || []).find((item: any) => {
      const itemName = String(item?.nombre || '').trim().toLowerCase();
      const itemId = String(item?.id || '').trim().toLowerCase();
      if (itemName !== rawName.toLowerCase()) return false;
      if (this.isEditModalMode && currentId && itemId === currentId) return false;
      return true;
    });

    if (duplicate) {
      this.funcionValidationState = 'duplicate';
      this.funcionValidationMsg = `La función "${rawName}" ya existe registrada en el sistema.`;
      return false;
    }

    this.funcionValidationState = 'ok';
    this.funcionValidationMsg = this.isEditModalMode
      ? 'Nombre validado correctamente.'
      : 'Nombre disponible para registrar.';
    return true;
  }

  copiarCodigoFuente(): void {
    const code = String(this.loginForm?.get('codigo')?.value || '');
    if (!code.trim()) {
      this.utilservice.AlertMini('top-end', 'warning', 'No hay código fuente para copiar.', 2000);
      return;
    }
    navigator.clipboard.writeText(code).then(() => {
      this.utilservice.AlertMini('top-end', 'success', `Código copiado (${code.length} caracteres).`, 2000);
    });
  }

  seleccionarTodoCodigo(cmHost?: HTMLElement): void {
    const cmEl: any = cmHost?.querySelector('.CodeMirror');
    if (cmEl && cmEl.CodeMirror) {
      cmEl.CodeMirror.focus();
      cmEl.CodeMirror.execCommand('selectAll');
      this.utilservice.AlertMini('top-end', 'info', 'Todo el código fuente ha sido seleccionado.', 1500);
      return;
    }
    this.copiarCodigoFuente();
  }

  limpiarCaracteresInvisiblesCodigo(cmHost?: HTMLElement): void {
    const ctrl = this.loginForm?.get('codigo');
    const raw = String(ctrl?.value || '');
    if (!raw) {
      this.utilservice.AlertMini('top-end', 'info', 'No hay código fuente para limpiar.', 1600);
      return;
    }
    const cleaned = raw
      .replace(/\r\n/g, '\n')
      .replace(/^\uFEFF/, '')
      .replace(/\u00A0/g, ' ')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n');

    if (cleaned !== raw) {
      ctrl?.setValue(cleaned);
      const cmEl: any = cmHost?.querySelector('.CodeMirror');
      if (cmEl && cmEl.CodeMirror) {
        cmEl.CodeMirror.setValue(cleaned);
      }
      this.utilservice.AlertMini('top-end', 'success', 'Código limpiado (espacios e invisibles removidos).', 2000);
    } else {
      this.utilservice.AlertMini('top-end', 'info', 'El código fuente ya está limpio.', 1600);
    }
  }

  private suscribirCambiosFormularioFuncion(): void {
    this.loginForm.get('categoria')?.valueChanges.subscribe((val) => {
      this.divTiempo = val === 'PROGRAM';
    });
    this.loginForm.get('lenguaje')?.valueChanges.subscribe((lang) => {
      this.cambiarModo(lang);
    });
    this.loginForm.get('nombre')?.valueChanges.subscribe(() => {
      this.validarExistenciaFuncion();
    });
  }

  clickRefresh(_event?: any) {
    const meta = this.getLanguageMeta(this.loginForm?.get('lenguaje')?.value);
    this.codeMirrorOptions = {
      ...this.codeMirrorOptions,
      mode: meta.cmMode,
    };
  }

  cambiarModo(langOverride?: string): string {
    const lang = langOverride ?? this.loginForm?.get('lenguaje')?.value;
    const meta = this.getLanguageMeta(lang);
    this.codeMirrorOptions = {
      ...this.codeMirrorOptions,
      mode: meta.cmMode,
    };
    return meta.cmMode;
  }

  applyCombinedFilters() {
    const searchVal = (this.searchValueCtrl.value || '').toLowerCase().trim();
    const lenguajeVal = this.selectedLenguajeFilter;
    const tipoVal = this.selectedTipoFilter;
    const statusVal = this.selectedStatusFilter;

    this.rowData = this.tempData.filter(d => {
      if (!this.canAccessFuncion(d)) {
        return false;
      }

      let matchSearch = true;
      if (searchVal) {
        const cadena = `${d.nombre || ''} ${d.descripcion || ''} ${d.aplicacion || ''} ${d.lenguaje || ''} ${d.categoria || ''} ${d.tipo || ''} ${d.id || ''}`.toLowerCase();
        matchSearch = cadena.includes(searchVal);
      }

      let matchLenguaje = true;
      if (lenguajeVal) {
        matchLenguaje = d.lenguaje === lenguajeVal;
      }

      let matchTipo = true;
      if (tipoVal) {
        matchTipo = d.tipo === tipoVal;
      }

      let matchStatus = true;
      if (statusVal === 'activas') {
        matchStatus = this.isRowActive(d);
      } else if (statusVal === 'inactivas') {
        matchStatus = !this.isRowActive(d);
      } else if (statusVal === 'programadas') {
        matchStatus = d.categoria === 'PROGRAM' || (d.tiempo && d.tiempo !== '');
      }

      return matchSearch && matchLenguaje && matchTipo && matchStatus;
    });

    const sortMode = this.sortByCtrl.value || 'activas';
    this.rowData.sort((a, b) => {
      if (sortMode === 'activas') {
        const aAct = this.isRowActive(a) ? 1 : 0;
        const bAct = this.isRowActive(b) ? 1 : 0;
        if (bAct !== aAct) return bAct - aAct;
        return String(a?.nombre || '').localeCompare(String(b?.nombre || ''), 'es');
      }
      if (sortMode === 'lenguaje') {
        const cmp = String(a?.lenguaje || '').localeCompare(String(b?.lenguaje || ''), 'es');
        if (cmp !== 0) return cmp;
        return String(a?.nombre || '').localeCompare(String(b?.nombre || ''), 'es');
      }
      return String(a?.nombre || '').localeCompare(String(b?.nombre || ''), 'es');
    });

    this.count = this.rowData.length;
    if (this.page > this.totalPages) {
      this.page = 1;
    }
    if (this.table) {
      this.table.offset = 0;
    }
    this.cdr.detectChanges();
  }

  setStatusFilter(status: string) {
    this.selectedStatusFilter = status;
    this.applyCombinedFilters();
  }

  filterLenguaje(event: any) {
    this.selectedLenguajeFilter = event ? (event.name || event) : undefined;
    this.applyCombinedFilters();
  }

  filterTipo(event: any) {
    this.selectedTipoFilter = event ? (event.name || event) : undefined;
    this.applyCombinedFilters();
  }

  clearSearch() {
    this.searchValueCtrl.setValue('');
    this.applyCombinedFilters();
  }

  verTodos() {
    this.searchValueCtrl.setValue('');
    this.selectedLenguajeFilter = undefined;
    this.selectedTipoFilter = undefined;
    this.selectedStatusFilter = 'all';
    this.page = 1;
    this.applyCombinedFilters();
    this.utilservice.AlertMini('top-end', 'info', 'Mostrando todas las funciones', 1500);
  }

  recargar() {
    this.CargarListaFunciones();
    this.cargarPluginsResumen();
    this.utilservice.AlertMini('top-end', 'info', 'Actualizando lista de funciones...', 1500);
  }

  cargarPluginsResumen() {
    this.apiService.GetRecognitionTools().subscribe({
      next: (res: any) => {
        const payload = res?.contenido ?? res?.Contenido ?? res;
        const list = Array.isArray(payload?.herramientas) ? payload.herramientas : [];
        const ejecutables = list.filter((h: any) => h.ejecutable);
        this.totalPluginsDisponibles = ejecutables.length || list.length;
        this.totalPluginsActivos = list.filter((h: any) => h.activo).length;
        this.cdr.markForCheck();
      },
      error: () => {
        this.totalPluginsActivos = 0;
        this.totalPluginsDisponibles = 0;
      }
    });
  }

  filterUpdate(event: any) {
    this.applyCombinedFilters();
  }

  filterStatus(event: any) {
    this.selectedStatusFilter = event && event.id !== undefined ? (event.id === 1 ? 'activas' : 'inactivas') : 'all';
    this.applyCombinedFilters();
  }

  LimpiarForm() {
    this.submitted = false;
    this.divTiempo = false;
    this.existe = false;
    this.isEditModalMode = false;
    this.funcionValidationState = 'idle';
    this.funcionValidationMsg = '';
    if (this.prefijoCtrl) {
      this.prefijoCtrl.reset();
    }
    this.loginForm = this._formBuilder.group({
      id: [{ value: this.utilservice.GenerarUnicId().toUpperCase(), disabled: true }, [Validators.required]],
      tipo: [undefined, [Validators.required]],
      nombre: ["", [Validators.required, Validators.minLength(2)]],
      version: [{ value: "0.0.1", disabled: true }, [Validators.required]],
      estatus: [1, [Validators.required]],
      lenguaje: [undefined, [Validators.required]],
      categoria: [undefined, [Validators.required]],
      retorno: [undefined, [Validators.required]],
      descripcion: ["", [Validators.required]],
      codigo: ["", [Validators.required]],
      aplicacion: [null],
      tiempo: [""],
      fecha: [this.Fnx?.fecha || this.utilservice.FechaActual(0)],
    });
    this.suscribirCambiosFormularioFuncion();
  }

  async CargarListaFunciones() {
    this.xAPI.funcion = environment.functions.LISTAR_FUNCIONES
    this.xAPI.parametros = ""
    this.xAPI.valores = ""
    this.ListaFunciones = []
    this.count = 0
    this._isLoading.set(true);
    await this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        data.map((e) => {
          this.ListaFunciones.push(e)
        })
        this.rowData = this.ListaFunciones
        this.tempData = [...this.rowData]
        this.count = this.rowData.length
        this.applyCombinedFilters()
        this._isLoading.set(false);
      },
      (error) => {
        console.log(error)
        this._isLoading.set(false);
      }
    )
  }

  public previewFunction: any = null;

  ModalPreview(modal: any, data: any): void {
    this.previewFunction = data;
    this.modalService.open(modal, {
      centered: true,
      size: 'lg',
      keyboard: true,
      windowClass: 'fondo-modal modal-pastel-card modal-fnx-preview',
    });
  }

  copiarCodigoPreview(): void {
    const code = this.previewFunction?.codigo || '';
    if (!code) {
      this.utilservice.AlertMini('top-end', 'warning', 'Esta función no tiene código fuente registrado', 2200);
      return;
    }
    navigator.clipboard.writeText(code).then(() => {
      this.utilservice.AlertMini('top-end', 'success', 'Código copiado al portapapeles', 2000);
    });
  }

  canAccessFuncion(row: any): boolean {
    if (!this.dominioService.hasDominio()) return true;
    const appRef = row?.aplicacion || row?.app || '';
    if (!appRef) {
      return this.dominioService.hasAnyContext('GESTION_FUNCIONES');
    }
    return this.dominioService.canAccessApp(appRef, 'GESTION_FUNCIONES');
  }

  canWriteFuncion(row?: any): boolean {
    if (!this.dominioService.hasDominio()) return true;
    if (!row) {
      return this.dominioService.canWriteAny('GESTION_FUNCIONES');
    }
    const appRef = row?.aplicacion || row?.app || '';
    if (!appRef) {
      return this.dominioService.canWriteAny('GESTION_FUNCIONES');
    }
    return this.dominioService.canWriteApp(appRef, 'GESTION_FUNCIONES');
  }

  ModalEdit(modal, data) {
    if (!this.canWriteFuncion(data)) {
      this.utilservice.AlertMini('top-end', 'warning', 'Tu dominio es de solo lectura para esta función.', 2500);
      return;
    }
    this.existe = true;
    this.isEditModalMode = true;
    this.submitted = false;
    this.divTiempo = data.categoria === 'PROGRAM' || Boolean(data.tiempo);
    this.FnxAux = {
      id: data.id || '',
      tipo: data.tipo || '',
      nombre: data.nombre || '',
      version: data.version || '0.0.1',
      lenguaje: data.lenguaje || '',
      categoria: data.categoria || '',
      retorno: data.retorno || '',
      codigo: data.codigo || '',
      descripcion: data.descripcion || '',
      parametros: data.parametros || '',
      fecha: data.fecha || this.utilservice.FechaActual(0),
      tiempo: data.tiempo || '',
      estatus: data.estatus ?? 0,
    };

    this.loginForm = this._formBuilder.group({
      id: [{ value: data.id, disabled: true }, [Validators.required]],
      tipo: [data.tipo, [Validators.required]],
      nombre: [data.nombre, [Validators.required, Validators.minLength(2)]],
      version: [{ value: data.version || '0.0.1', disabled: true }, [Validators.required]],
      estatus: [data.estatus, [Validators.required]],
      lenguaje: [data.lenguaje, [Validators.required]],
      categoria: [data.categoria, [Validators.required]],
      retorno: [data.retorno, [Validators.required]],
      descripcion: [data.descripcion, [Validators.required]],
      codigo: [data.codigo, [Validators.required]],
      aplicacion: [data.aplicacion || data.app || null],
      tiempo: [data.tiempo || ''],
      fecha: [data.fecha || this.utilservice.FechaActual(0)],
    });

    this.suscribirCambiosFormularioFuncion();
    this.cambiarModo(data.lenguaje);
    this.validarExistenciaFuncion();

    const modalRef = this.modalService.open(modal, {
      centered: true,
      size: "xl",
      backdrop: false,
      keyboard: true,
      windowClass: "fondo-modal modal-pastel-card modal-formal-enhanced",
    });
    modalRef.result.then(
      () => this.LimpiarForm(),
      () => this.LimpiarForm()
    );
  }

  ModalAdd(modal) {
    if (!this.canWriteFuncion()) {
      this.utilservice.AlertMini('top-end', 'warning', 'No tienes alcance de escritura en GESTION_FUNCIONES.', 2500);
      return;
    }
    this.LimpiarForm()
    const modalRef = this.modalService.open(modal, {
      centered: true,
      size: "xl",
      backdrop: false,
      keyboard: true,
      windowClass: "fondo-modal modal-pastel-card modal-formal-enhanced",
    })
    modalRef.result.then(
      () => this.LimpiarForm(),
      () => this.LimpiarForm()
    )
  }

  getAppBadgeMeta(app: any): { bg: string; color: string; short: string } {
    const palette = [
      { bg: '#ede9fe', color: '#63549c' },
      { bg: '#e0f2fe', color: '#0369a1' },
      { bg: '#dcfce7', color: '#15803d' },
      { bg: '#fef3c7', color: '#b45309' },
      { bg: '#fce7f3', color: '#be185d' },
    ];
    const name = String(app?.nombre || app?.name || app?.id || 'AP').trim();
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = (hash * 31 + name.charCodeAt(i)) | 0;
    }
    const tone = palette[Math.abs(hash) % palette.length];
    const words = name.split(/[\s._-]+/).filter(Boolean);
    const short = words.length >= 2
      ? (words[0][0] + words[1][0]).toUpperCase()
      : name.slice(0, 2).toUpperCase();
    return { ...tone, short };
  }

  async CargarListaAplicaciones() {
     this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.LISTAR_APLICACIONES
    this.xAPI.parametros = ""
    await this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        const cuerpo = Array.isArray(data?.Cuerpo) ? data.Cuerpo : [];
        const mapeadas = cuerpo.map((e: any) => {
          const id = e.id || e.identificador || e._id || e.nombre || '';
          const nombre = e.nombre || e.name || id;
          const ver = e.VERSION || e.version || '';
          return {
            ...e,
            id,
            nombre,
            name: ver ? `${nombre} : ${ver}` : nombre,
          };
        });
        this.ListaAplicaciones = this.dominioService.hasDominio()
          ? mapeadas.filter((e: any) => this.dominioService.canWriteApp(e, 'GESTION_FUNCIONES'))
          : mapeadas;
        this.cdr.markForCheck();
      },
      (error) => {
        console.log(error)
      }
    )
  }

  GuardarFuncion() {
    this.submitted = true;
    const isUnique = this.validarExistenciaFuncion();
    if (this.loginForm.invalid || !isUnique) {
      this.utilservice.AlertMini(
        "top-end",
        "warning",
        !isUnique ? this.funcionValidationMsg : "Hay campos obligatorios pendientes",
        3000
      );
      return;
    }

    const payload = this.loginForm.getRawValue();
    payload.version = this.existe ? this.validarVersion() : (payload.version || "0.0.1");
    payload.aplicacion = payload.aplicacion || "";

    const obj = {
      coleccion: "sys-function",
      objeto: payload,
      donde: JSON.stringify({ id: payload.id }),
      driver: "MGDBA",
      upsert: true,
    };

    this.apiService.ExecColeccion(obj).subscribe(
      (data) => {
        if (payload.categoria === 'PROGRAM') {
          this.ejecutarCrontab();
        }
        this.ListaFunciones = [];
        this.CargarListaFunciones();
        this.modalService.dismissAll("Close");
        this.utilservice.AlertMini(
          "top-end",
          "success",
          `Función "${payload.nombre}" registrada (v${payload.version}) · Código: ${data?.UpsertedID || payload.id}`,
          3200
        );
        this.LimpiarForm();
      },
      () => {
        this.utilservice.AlertMini(
          "top-end",
          "error",
          "Error al guardar los datos de la función",
          3000
        );
      }
    );
  }

  SeleccionarPrograma() {
    this.divTiempo = false
    switch (this.btnCategoriaCtrl.value) {
      case "PROGRAM":
        this.divTiempo = true
        break

      default:
        break
    }
  }

  public nowMs: number = Date.now();

  public readonly cronPresets = [
    { label: 'Cada 1 min', expr: '* * * * *' },
    { label: 'Cada 5 min', expr: '*/5 * * * *' },
    { label: 'Cada 15 min', expr: '*/15 * * * *' },
    { label: 'Cada hora', expr: '0 * * * *' },
    { label: 'Diario 02:00', expr: '0 2 * * *' },
    { label: 'Lun–Vie 08:00', expr: '0 8 * * 1-5' },
  ];

  public readonly cronWeekDays = [
    { id: '1', label: 'Lun' },
    { id: '2', label: 'Mar' },
    { id: '3', label: 'Mié' },
    { id: '4', label: 'Jue' },
    { id: '5', label: 'Vie' },
    { id: '6', label: 'Sáb' },
    { id: '0', label: 'Dom' },
  ];

  public cronBuilder = {
    min: '*/5',
    hour: '*',
    dom: '*',
    month: '*',
    dow: '*',
  };

  get cronBuilderExpression(): string {
    const m = (this.cronBuilder.min || '*').trim() || '*';
    const h = (this.cronBuilder.hour || '*').trim() || '*';
    const d = (this.cronBuilder.dom || '*').trim() || '*';
    const mo = (this.cronBuilder.month || '*').trim() || '*';
    const dw = (this.cronBuilder.dow || '*').trim() || '*';
    return `${m} ${h} ${d} ${mo} ${dw}`;
  }

  openHelp(modal: any) {
    const current = String(this.loginForm?.get('tiempo')?.value || '').trim();
    const parts = current ? current.split(/\s+/) : [];
    this.cronBuilder = {
      min: parts[0] || '*/5',
      hour: parts[1] || '*',
      dom: parts[2] || '*',
      month: parts[3] || '*',
      dow: parts[4] || '*',
    };
    this.modalService.open(modal, {
      centered: true,
      size: "lg",
      backdrop: false,
      keyboard: true,
      windowClass: "fondo-modal modal-pastel-card modal-formal-enhanced",
    });
  }

  applyCronPreset(expr: string): void {
    const parts = expr.trim().split(/\s+/);
    this.cronBuilder = {
      min: parts[0] || '*',
      hour: parts[1] || '*',
      dom: parts[2] || '*',
      month: parts[3] || '*',
      dow: parts[4] || '*',
    };
  }

  isCronDaySelected(dayId: string): boolean {
    const raw = (this.cronBuilder.dow || '*').trim();
    if (raw === '*') return false;
    const parsed = this.parseCronField(raw, 0, 7);
    if (!parsed) return false;
    const num = Number(dayId);
    return parsed.has(num) || (num === 0 && parsed.has(7));
  }

  toggleCronDay(dayId: string): void {
    const selected = new Set<string>();
    const raw = (this.cronBuilder.dow || '*').trim();
    if (raw !== '*') {
      const parsed = this.parseCronField(raw, 0, 7);
      if (parsed) {
        this.cronWeekDays.forEach((d) => {
          const n = Number(d.id);
          if (parsed.has(n) || (n === 0 && parsed.has(7))) {
            selected.add(d.id);
          }
        });
      }
    }
    if (selected.has(dayId)) {
      selected.delete(dayId);
    } else {
      selected.add(dayId);
    }
    if (selected.size === 0 || selected.size === 7) {
      this.cronBuilder.dow = '*';
    } else {
      this.cronBuilder.dow = Array.from(selected).sort((a, b) => Number(a) - Number(b)).join(',');
    }
  }

  applyCronBuilder(modalRef: any): void {
    const expr = this.cronBuilderExpression;
    this.loginForm?.get('tiempo')?.setValue(expr);
    modalRef.close('Applied');
  }

  private parseCronField(field: string, min: number, max: number): Set<number> | null {
    const clean = String(field || '').trim();
    if (!clean) return null;
    const out = new Set<number>();
    const parts = clean.split(',');

    for (const part of parts) {
      const token = part.trim();
      if (!token) return null;
      const [rangePart, stepPart] = token.split('/');
      const step = stepPart !== undefined ? Number(stepPart) : 1;
      if (!Number.isInteger(step) || step <= 0) return null;

      let start = min;
      let end = max;
      if (rangePart !== '*') {
        if (rangePart.includes('-')) {
          const [aStr, bStr] = rangePart.split('-');
          start = Number(aStr);
          end = Number(bStr);
        } else {
          start = Number(rangePart);
          end = stepPart !== undefined ? max : start;
        }
      }
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < min || end > max || start > end) {
        return null;
      }
      for (let v = start; v <= end; v += step) {
        out.add(v === 7 && max === 7 ? 0 : v);
      }
    }
    return out.size > 0 ? out : null;
  }

  getNextCronDates(cronExpr?: string, count: number = 3, fromMs: number = this.nowMs): Date[] {
    const expr = String(cronExpr || '').trim();
    if (!expr) return [];
    const parts = expr.split(/\s+/);
    if (parts.length !== 5) return [];

    const mins = this.parseCronField(parts[0], 0, 59);
    const hours = this.parseCronField(parts[1], 0, 23);
    const doms = this.parseCronField(parts[2], 1, 31);
    const months = this.parseCronField(parts[3], 1, 12);
    const dows = this.parseCronField(parts[4], 0, 7);
    if (!mins || !hours || !doms || !months || !dows) return [];

    const results: Date[] = [];
    const cursor = new Date(fromMs);
    cursor.setSeconds(0, 0);
    cursor.setMinutes(cursor.getMinutes() + 1);

    const domWildcard = parts[2].trim() === '*';
    const dowWildcard = parts[4].trim() === '*';

    // Máximo 45 días (~64,800 minutos)
    for (let i = 0; i < 64800 && results.length < count; i++) {
      const m = cursor.getMinutes();
      const h = cursor.getHours();
      const dom = cursor.getDate();
      const mon = cursor.getMonth() + 1;
      const dow = cursor.getDay();

      const domOk = doms.has(dom);
      const dowOk = dows.has(dow);
      const dayMatch = (!domWildcard && !dowWildcard) ? (domOk || dowOk) : (domOk && dowOk);

      if (months.has(mon) && dayMatch && hours.has(h) && mins.has(m)) {
        results.push(new Date(cursor.getTime()));
      }
      cursor.setMinutes(cursor.getMinutes() + 1);
    }
    return results;
  }

  getCronCountdownLabel(cronExpr?: string, row?: any): string {
    const expr = String(cronExpr || '').trim();
    if (!expr) return 'Sin horario';
    const nextList = this.getNextCronDates(expr, 1, this.nowMs);
    if (nextList.length === 0) return 'Expresión inválida';

    const diffSec = Math.max(0, Math.floor((nextList[0].getTime() - this.nowMs) / 1000));
    const days = Math.floor(diffSec / 86400);
    const hrs = Math.floor((diffSec % 86400) / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    const secs = diffSec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');

    let label = '';
    if (days > 0) {
      label = `En ${days}d ${pad(hrs)}h`;
    } else if (hrs > 0) {
      label = `En ${pad(hrs)}h ${pad(mins)}m`;
    } else {
      label = `En ${pad(mins)}m ${pad(secs)}s`;
    }

    if (row && !this.isRowActive(row)) {
      return `Pausada · ${label}`;
    }
    return label;
  }

  describeCronHuman(cronExpr?: string): string {
    const expr = String(cronExpr || '').trim();
    if (!expr) return 'Sin expresión cron definida';
    const parts = expr.split(/\s+/);
    if (parts.length !== 5) return 'Formato esperado: 5 campos (min hora día mes semana)';
    const [m, h, dom, mo, dow] = parts;

    let freq = '';
    if (m === '*' && h === '*') {
      freq = 'Cada minuto';
    } else if (m.startsWith('*/') && h === '*') {
      freq = `Cada ${m.slice(2)} minutos`;
    } else if (h.startsWith('*/') && m === '0') {
      freq = `Cada ${h.slice(2)} horas`;
    } else if (h !== '*' && m !== '*') {
      freq = `A las ${h}:${m.padStart(2, '0')}`;
    } else {
      freq = `Minuto (${m}), Hora (${h})`;
    }

    const dayPart = dow === '*'
      ? (dom === '*' ? 'todos los días' : `el día ${dom} del mes`)
      : `días de semana (${dow})`;
    const monthPart = mo === '*' ? '' : ` en mes (${mo})`;

    return `${freq}, ${dayPart}${monthPart}`;
  }

  ModalExePlay(modal: any, data: any) {
    this.modalService.open(modal, {
      centered: true,
      size: "lg",
      backdrop: false,
      keyboard: true,
      windowClass: "fondo-modal modal-pastel-card modal-formal-enhanced",
    })
  }

  ModalConfig(modal: any, data: any) {
    this.loginForm = this._formBuilder.group({
      id: [data.id, [Validators.required]],
      tipo: [data.tipo, [Validators.required]],
      nombre: [data.nombre],
      version: [data.version, [Validators.required]],
      estatus: [data.estatus, [Validators.required]],
      lenguaje: [data.lenguaje, [Validators.required]],
      categoria: [data.categoria, [Validators.required]],
      retorno: [data.retorno, [Validators.required]],
      descripcion: [data.descripcion, [Validators.required]],
      codigo: [data.codigo, [Validators.required]],
      tiempo: [data.tiempo],
      fecha: [this.loginForm?.value?.fecha || this.utilservice.FechaActual(0)],
    })
    this.modalService.open(modal, {
      centered: true,
      size: "lg",
      backdrop: false,
      keyboard: true,
      windowClass: "fondo-modal modal-pastel-card modal-formal-enhanced",
    })
  }

  Editarfuncion() {
    this.submitted = true;
    const isUnique = this.validarExistenciaFuncion();
    if (this.loginForm.invalid || !isUnique) {
      this.utilservice.AlertMini(
        "top-end",
        "warning",
        !isUnique ? this.funcionValidationMsg : "Complete los campos obligatorios para actualizar",
        3000
      );
      return;
    }

    const payload = this.loginForm.getRawValue();
    const nuevaVersion = this.existe ? this.validarVersion() : (payload.version || '0.0.1');
    payload.version = nuevaVersion;
    payload.aplicacion = payload.aplicacion || "";

    const obj = {
      coleccion: "sys-function",
      objeto: payload,
      donde: JSON.stringify({ id: payload.id }),
      driver: "MGDBA",
      upsert: true,
    };

    this.apiService.ExecColeccion(obj).subscribe(
      () => {
        if (payload.categoria === 'PROGRAM') {
          this.ejecutarCrontab();
        }
        this.ListaFunciones = [];
        this.CargarListaFunciones();
        this.modalService.dismissAll("Close");
        this.utilservice.AlertMini(
          "top-end",
          "success",
          `Función "${payload.nombre}" actualizada a la versión v${nuevaVersion}`,
          3200
        );
        this.LimpiarForm();
      },
      () => {
        this.utilservice.AlertMini(
          "top-end",
          "error",
          "Error al actualizar los datos de la función",
          3000
        );
      }
    );
  }

  ModalExportarArchivo(modal) {
    if (this.mongoPipeState.phase === 'error' || this.mongoPipeState.phase === 'completed') {
      this.cerrarMongoPipe();
    }
    this.cargarHistorialExports();
    this.modalService.open(modal, {
      centered: true,
      size: "lg",
      backdrop: false,
      keyboard: true,
      windowClass: "fondo-modal modal-pastel-card modal-formal-enhanced",
    });
  }

  public cargarHistorialExports(formato?: '' | 'json' | 'csv'): void {
    if (formato !== undefined) {
      this.exportHistoryFormatFilter = formato;
    }
    this.isLoadingExports = true;
    this.apiService
      .ExecPipeMongoExportsList({
        coleccion: 'sys-function',
        formato: this.exportHistoryFormatFilter || undefined,
        tipo: 'export',
        limite: 15,
      })
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (res) => {
          this.isLoadingExports = false;
          this.mongoExportsList = Array.isArray(res?.descargas) ? res.descargas : [];
          this.cdr.detectChanges();
        },
        error: () => {
          this.isLoadingExports = false;
          this.mongoExportsList = [];
          this.cdr.detectChanges();
        },
      });
  }

  public descargarExport(nombre: string): void {
    if (!nombre) return;
    this.apiService.DwsCdn(`bck-export/${nombre}`, 'application/zip', nombre);
  }

  public reimportarDesdeBackup(nombre: string): void {
    if (!nombre) return;
    Swal.fire({
      title: 'Re-importar desde Respaldo',
      text: `¿Desea importar "${nombre}" directamente sobre la colección sys-function en modo merge?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, importar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
    }).then((result) => {
      if (!result.isConfirmed) return;
      this.modalService.dismissAll('Reimportando');
      const formato: 'json' | 'csv' = nombre.toLowerCase().includes('.csv') ? 'csv' : 'json';
      this.iniciarPipeTelemetry('import', nombre, `Importando "${nombre}" desde respaldos en sys-function...`);
      const payload: SolicitudMongoImport = {
        id: this.obtenerWsUuid(),
        driver: environment.driver.PRINCIPAL || 'MGDBA',
        coleccion: 'sys-function',
        file: nombre,
        origen: 'backup',
        mode: 'merge',
        formato,
        json_lines: true,
        drop: false,
      };
      this.apiService.ExecPipeMongoImport(payload).subscribe({
        next: (res) => {
          this.mongoPipeState.phase = 'processing';
          this.mongoPipeState.statusLabel = res?.message || 'Importando documentos en sys-function...';
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.detenerPipeTimer();
          const errMsg = err?.error?.error || err?.error?.message || (typeof err?.error === 'string' ? err.error : '') || 'Error al re-importar el respaldo.';
          this.mongoPipeState.phase = 'error';
          this.mongoPipeState.progress = null;
          this.mongoPipeState.bytesText = '';
          this.mongoPipeState.speedText = '';
          this.mongoPipeState.error = errMsg;
          this.mongoPipeState.statusLabel = 'Error en la importación';
          this.utilservice.AlertMini('top-end', 'error', errMsg, 4500);
          this.cdr.detectChanges();
        },
      });
    });
  }

  public eliminarExport(nombre: string): void {
    if (!nombre) return;
    Swal.fire({
      title: 'Eliminar Exportación',
      text: `¿Está seguro de eliminar "${nombre}" del servidor?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
    }).then((result) => {
      if (!result.isConfirmed) return;
      this.apiService.DeleteDbBackup(nombre).subscribe({
        next: () => {
          this.utilservice.AlertMini('top-end', 'success', `Archivo "${nombre}" eliminado`, 2200);
          this.cargarHistorialExports();
        },
        error: () => {
          this.utilservice.AlertMini('top-end', 'error', 'No se pudo eliminar el archivo', 3000);
        },
      });
    });
  }

  ModalSubirArchivo(modal) {
    if (this.mongoPipeState.phase === 'error' || this.mongoPipeState.phase === 'completed') {
      this.cerrarMongoPipe();
    }
    this.selectedUploadFile = null;
    this.uploadFileSize = '';
    this.archivos = [];
    this.isDragOver = false;
    this.modalService.open(modal, {
      centered: true,
      size: "lg",
      backdrop: false,
      keyboard: true,
      windowClass: "fondo-modal modal-pastel-card modal-formal-enhanced",
    });
  }

  togglePasswordTextType(): void {
    this.passwordTextType = !this.passwordTextType;
  }

  triggerFileInput(fileInput: HTMLInputElement): void {
    if (!this.selectedUploadFile && fileInput) {
      fileInput.click();
    }
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = true;
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;
  }

  onDrop(event: DragEvent, fileInput?: HTMLInputElement): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;
    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      this.handleUploadFile(files[0], fileInput);
    }
  }

  ngOnDestroy(): void {
    this.detenerPipeTimer();
    this._unsubscribeAll.next();
    this._unsubscribeAll.complete();
  }

  private obtenerWsUuid(): string {
    return localStorage.getItem('userId') || this.utilservice.uuidv4();
  }

  private iniciarPipeTelemetry(mode: 'export' | 'import', fileName: string, statusLabel: string): void {
    this.detenerPipeTimer();
    this.mongoPipeState = {
      active: true,
      mode,
      phase: 'uploading',
      coleccion: 'sys-function',
      fileName,
      statusLabel,
      bytesText: mode === 'export' ? 'Iniciando exportación...' : '0%',
      speedText: 'Conectando Sandra',
      progress: mode === 'import' ? 0 : null,
      elapsedSeconds: 0,
      error: '',
    };
    this._pipeTimer = setInterval(() => {
      this.mongoPipeState.elapsedSeconds++;
      this.cdr.detectChanges();
    }, 1000);
    this.cdr.detectChanges();
  }

  private detenerPipeTimer(): void {
    if (this._pipeTimer) {
      clearInterval(this._pipeTimer);
      this._pipeTimer = null;
    }
  }

  public cerrarMongoPipe(): void {
    this.detenerPipeTimer();
    this.mongoPipeState = {
      ...this.mongoPipeState,
      active: false,
      phase: 'idle',
    };
    this.cdr.detectChanges();
  }

  private suscribirCanalMongoPipe(): void {
    this.mensajeService.progreso$
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe((prog: any) => {
        if (!prog || prog.from !== 'exec-pipe' || !this.mongoPipeState.active) return;
        const msg = prog.message || {};

        if (prog.type === 'progress' && this.mongoPipeState.mode === 'export') {
          this.mongoPipeState.phase = 'processing';
          const bytes = Number(msg.bytes || 0);
          const speed = Number(msg.speed || 0);
          this.mongoPipeState.bytesText = this.formatBytes(bytes);
          this.mongoPipeState.speedText = speed > 0 ? `${this.formatBytes(speed)}/s` : 'Exportando...';
          this.mongoPipeState.statusLabel = `Exportando colección sys-function (${this.mongoPipeState.bytesText})...`;
          this.cdr.detectChanges();
        } else if (prog.type === 'restore' && this.mongoPipeState.mode === 'import') {
          this.mongoPipeState.phase = 'processing';
          const pct = Math.min(100, Math.max(0, Number(msg.percentage ?? 0)));
          this.mongoPipeState.progress = pct;
          this.mongoPipeState.speedText = `${pct.toFixed(0)}% inyectado`;
          this.mongoPipeState.statusLabel = `Importando documentos en sys-function (${pct.toFixed(0)}%)...`;
          this.cdr.detectChanges();
        } else if (prog.type === 'dump_finished' && this.mongoPipeState.mode === 'export') {
          this.detenerPipeTimer();
          const ok = msg.status !== 'error' && !msg.error;
          this.mongoPipeState.phase = ok ? 'completed' : 'error';
          this.mongoPipeState.progress = ok ? 100 : this.mongoPipeState.progress;
          this.mongoPipeState.fileName = msg.file || this.mongoPipeState.fileName;
          this.mongoPipeState.bytesText = msg.tamano || this.mongoPipeState.bytesText;
          this.mongoPipeState.error = msg.error || '';
          this.mongoPipeState.statusLabel = ok
            ? `Exportación completada: ${msg.file || this.mongoPipeState.fileName}`
            : msg.error || 'Error durante la exportación MongoDB';
          this.cdr.detectChanges();
          if (ok) {
            this.utilservice.AlertMini('top-end', 'success', 'Colección de funciones exportada y lista para descarga', 3500);
            setTimeout(() => this.cerrarMongoPipe(), 4000);
          } else {
            this.utilservice.AlertMini('top-end', 'error', this.mongoPipeState.statusLabel, 4500);
          }
        } else if (prog.type === 'restore_finished' && this.mongoPipeState.mode === 'import') {
          this.detenerPipeTimer();
          const ok = msg.status !== 'error' && !msg.error;
          this.mongoPipeState.phase = ok ? 'completed' : 'error';
          this.mongoPipeState.progress = ok ? 100 : this.mongoPipeState.progress;
          this.mongoPipeState.error = msg.error || '';
          this.mongoPipeState.statusLabel = ok
            ? `Importación finalizada correctamente en sys-function`
            : msg.error || 'Error durante la importación MongoDB';
          this.cdr.detectChanges();
          if (ok) {
            this.utilservice.AlertMini('top-end', 'success', 'Funciones importadas correctamente', 3500);
            this.CargarListaFunciones();
            setTimeout(() => this.cerrarMongoPipe(), 3800);
          } else {
            this.utilservice.AlertMini('top-end', 'error', this.mongoPipeState.statusLabel, 4500);
          }
        }
      });
  }

  handleUploadFile(file: File, fileInput?: HTMLInputElement): void {
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.zip') && !lowerName.endsWith('.json') && !lowerName.endsWith('.csv')) {
      this.utilservice.AlertMini('top-end', 'error', 'Formato no permitido. Use archivos .zip, .json o .csv', 4000);
      if (fileInput) fileInput.value = '';
      return;
    }
    const maxSizeInBytes = 100 * 1024 * 1024; // 100 MB
    if (file.size > maxSizeInBytes) {
      this.utilservice.AlertMini('top-end', 'error', 'El archivo no puede superar los 100 MB.', 4000);
      if (fileInput) fileInput.value = '';
      return;
    }

    this.selectedUploadFile = file;
    this.uploadFileSize = this.formatBytes(file.size);
    this.archivos = [file];
    this.cdr.detectChanges();
  }

  removeUploadFile(event: MouseEvent, fileInput?: HTMLInputElement): void {
    event.stopPropagation();
    this.selectedUploadFile = null;
    this.uploadFileSize = '';
    this.archivos = [];
    if (fileInput) {
      fileInput.value = '';
    }
    this.cdr.detectChanges();
  }

  formatBytes(bytes: number, decimals = 2): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }

  async ExportFunciones() {
    const formato = this.exportFormatCtrl.value || 'json';
    const fixedFileName = 'sys-function';

    const result = await Swal.fire({
      title: "Exportar Colección de Funciones",
      text: `Se exportará la colección "sys-function" en formato ${formato.toUpperCase()} (${fixedFileName}.${formato}.zip) con telemetría Sandra en tiempo real.`,
      icon: "question",
      showCancelButton: true,
      confirmButtonText: "Sí, exportar ahora",
      cancelButtonText: "Cancelar",
      reverseButtons: true,
    });

    if (!result.isConfirmed) return;

    this.modalService.dismissAll('Exportando');
    const payload: SolicitudMongoExport = {
      id: this.obtenerWsUuid(),
      driver: environment.driver.PRINCIPAL || 'MGDBA',
      coleccion: 'sys-function',
      formato,
      json_lines: true,
      file_name: fixedFileName,
    };

    this.iniciarPipeTelemetry(
      'export',
      `${fixedFileName}.${formato}.zip`,
      'Solicitando exportación de sys-function al núcleo Sandra...'
    );

    this.apiService.ExecPipeMongoExport(payload).subscribe({
      next: (res) => {
        this.mongoPipeState.phase = 'processing';
        if (res?.file) this.mongoPipeState.fileName = res.file;
        this.mongoPipeState.statusLabel = res?.message || 'Exportando documentos de sys-function...';
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.detenerPipeTimer();
        const errMsg = err?.error?.error || err?.error?.message || (typeof err?.error === 'string' ? err.error : '') || 'No se pudo iniciar la exportación.';
        this.mongoPipeState.phase = 'error';
        this.mongoPipeState.progress = null;
        this.mongoPipeState.bytesText = '';
        this.mongoPipeState.speedText = '';
        this.mongoPipeState.error = errMsg;
        this.mongoPipeState.statusLabel = 'Error al exportar sys-function';
        this.utilservice.AlertMini('top-end', 'error', errMsg, 4500);
        this.cdr.detectChanges();
      }
    });
  }

  fileSelected(e: any, fileInput?: HTMLInputElement) {
    const file = e.target?.files?.[0];
    if (file) {
      this.handleUploadFile(file, fileInput);
    }
  }

  SubirArchivo(): void {
    const fileToUpload = this.selectedUploadFile || this.archivos[0];
    if (!fileToUpload) {
      this.utilservice.AlertMini('top-end', 'warning', 'Debe seleccionar un archivo .zip, .json o .csv primero', 3500);
      return;
    }

    const mode = this.importModeCtrl.value || 'merge';
    const drop = Boolean(this.importDropCtrl.value);
    const formato: 'json' | 'csv' = fileToUpload.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json';
    const identificador = btoa(`sys-function|${Date.now()}`);

    const frm = new FormData();
    frm.append('archivos', fileToUpload, fileToUpload.name);
    frm.append('identificador', identificador);
    frm.append('return', 'true');

    this.modalService.dismissAll('Importando');
    this.iniciarPipeTelemetry(
      'import',
      fileToUpload.name,
      `Transfiriendo "${fileToUpload.name}" al núcleo Sandra...`
    );

    this.fileService.EnviarArchivosProgress(frm).subscribe({
      next: (event) => {
        if (event.state === 'LOADING') {
          const pct = Math.min(100, Math.max(0, Number(event.progress || 0)));
          this.mongoPipeState.phase = 'uploading';
          this.mongoPipeState.progress = pct;
          this.mongoPipeState.bytesText = `${this.formatBytes(event.loaded)} / ${this.formatBytes(event.total)}`;
          this.mongoPipeState.speedText = `${pct.toFixed(0)}% transferido`;
          this.mongoPipeState.statusLabel = pct < 99
            ? `Subiendo archivo "${fileToUpload.name}" (${pct.toFixed(0)}%)...`
            : 'Verificando integridad del paquete en el servidor...';
          this.cdr.detectChanges();

          this.mensajeService.progreso$.emit({
            from: 'file-upload',
            type: 'progress',
            loaded: event.loaded,
            total: event.total,
            progress: event.progress,
          });
        } else if (event.state === 'DONE') {
          this.mensajeService.progreso$.emit({ from: 'file-upload', type: 'finished' });
          const body: any = event.body;
          const msjParts = typeof body?.msj === 'string' ? body.msj.split('|') : [];
          const entry = Array.isArray(body?.contenido) && body.contenido.length > 0
            ? String(body.contenido[0])
            : '';
          const fileParts = entry.split('|');
          const hash = (msjParts[1] || identificador || '').trim();
          const archivo = (fileParts[1] || fileParts[0] || fileToUpload.name).trim();

          this.mongoPipeState.phase = 'processing';
          this.mongoPipeState.progress = 10;
          this.mongoPipeState.speedText = `Modo: ${mode}`;
          this.mongoPipeState.statusLabel = `Inyectando "${fileToUpload.name}" en colección sys-function...`;
          this.cdr.detectChanges();

          const payload: SolicitudMongoImport = {
            id: this.obtenerWsUuid(),
            driver: environment.driver.PRINCIPAL || 'MGDBA',
            coleccion: 'sys-function',
            hash,
            ruta: hash,
            file: archivo,
            origen: 'tmp',
            mode,
            formato,
            json_lines: true,
            drop,
          };

          this.apiService.ExecPipeMongoImport(payload).subscribe({
            next: (res) => {
              this.mongoPipeState.phase = 'syncing';
              this.mongoPipeState.statusLabel = res?.message || 'Procesando importación en MongoDB...';
              this.cdr.detectChanges();
            },
            error: (err) => {
              this.detenerPipeTimer();
              const errMsg = err?.error?.error || err?.error?.message || (typeof err?.error === 'string' ? err.error : '') || 'Error al ejecutar la importación MongoDB.';
              this.mongoPipeState.phase = 'error';
              this.mongoPipeState.progress = null;
              this.mongoPipeState.bytesText = '';
              this.mongoPipeState.speedText = '';
              this.mongoPipeState.error = errMsg;
              this.mongoPipeState.statusLabel = 'No se pudo completar la importación';
              this.utilservice.AlertMini('top-end', 'error', errMsg, 4500);
              this.cdr.detectChanges();
            },
          });
        }
      },
      error: (err) => {
        this.detenerPipeTimer();
        const errMsg = err?.error?.message || 'Error al transferir el archivo al servidor.';
        this.mongoPipeState.phase = 'error';
        this.mongoPipeState.progress = null;
        this.mongoPipeState.bytesText = '';
        this.mongoPipeState.speedText = '';
        this.mongoPipeState.error = errMsg;
        this.mongoPipeState.statusLabel = 'Error en la subida del archivo';
        this.utilservice.AlertMini('top-end', 'error', errMsg, 4500);
        this.cdr.detectChanges();
      },
    });
  }

  ValoresMasivos() {
    const fileName = this.selectedUploadFile ? this.selectedUploadFile.name : (this.archivos[0]?.name || '');
    let cargaMasiva = {
      codigo: this.llave,
      ruta: this.hashcontrol,
      nombre: fileName,
      funcion: "SetPath",
      inicio: this.utilservice.FechaActual(0),
      fin: this.utilservice.FechaActual(0),
      tipo: 'ZIP',
      sistema: 'CORE',
      contenido: 'Importar Funciones',
      cantidad: 0,
      estatus: 0,
      usuario: environment.publicAppId,
    };

    this.xAPI = {} as IAPICore;  
    this.xAPI.funcion = environment.functions.INSERT_FILE_PATH;
    this.xAPI.parametros = "";
    this.xAPI.valores = JSON.stringify(cargaMasiva);

    this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        if (data.tipo == 1) {
          this.ObtenerNombreArchivo()
          document.forms.namedItem("forma").reset();
          this.modalService.dismissAll('Close')
          this.utilservice.AlertMini('top-end', 'success', 'Archivo Subido Exitosamente', 3000)
        } else {
          this.utilservice.AlertMini('top-end', 'error', 'El archivo no pudo ser subido, por favor verifica e intente de nuevo', 3000)
        }
      },
      (errot) => {
        console.log(errot);
        this.utilservice.AlertMini('top-end', 'error', 'Error al Guardadar los Datos', 3000)
      }
    );
  }

  ObtenerNombreArchivo() {
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.OBTENER_NOMBRE_ARCHIVO;
    this.xAPI.parametros = this.llave;
    this.xAPI.valores = "";
    this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        if (data.Cuerpo.length > 0) {
          this.xRestore.nombre = data.Cuerpo[0].nomb
          this.xRestore.ruta = data.Cuerpo[0].ruta
          this.xRestore.pass = this.exportClaveCtrl.value
          this.xRestore.user = this.exportUsuarioCtrl.value
          this.xRestore.file_name = environment.colecciones.SYS_FNX_NAME
          this.xRestore.basedatos = environment.driver.DATA_BASE
          this.xRestore.coleccion = environment.colecciones.SYS_FNX_NAME
          this.ejecutarFuncion()
        }
      },
      (errot) => {
        console.log(errot);
        this.utilservice.AlertMini('top-end', 'error', 'Error al Guardadar los Datos', 3000)
      }
    )
  }

  ejecutarFuncion() {
    let nameFnx = 'Restaurar Funciones'
    this.xRestore.funcion = environment.functions.RESTAURAR_FUNCIONES
    this.apiService.ExecFnx(this.xRestore).subscribe(
      (data) => {
        // console.log(data);
        this.pID.id = data.contenido.id;
        this.pID.estatus = true;
        this.msjService.lstpid$.emit(this.pID);
        this.modalService.dismissAll()
        this.taskService
          .set(data.contenido.id, nameFnx, 'Restaurando funciones')
          .then((e) => {
            this.apiService.ConsultarPidRecursivo(
              data.contenido.id,
              'Restaurando funciones'
            );
          })
          .catch((e) => console.log(e));

      },
      (error) => {
        console.log(error);
      }
    );
  }

  ejecutarCrontab() {
    console.log('Ejecutando Crontab...')
    let fnx = JSON.stringify(this.loginForm.value)

    this.apiService.ExecCrontab(fnx).subscribe(
      (data) => {
        console.log(data);

      },
      (error) => {
        console.log(error);
      }
    );
  }

  getBadgeClass(lenguaje: string): Record<string, boolean> {
    const map: Record<string, string> = {
      'PHP': 'badge-success',
      'PYTHON': 'badge-warning',
      'RUST': 'badge-primary',
      'BASH': 'badge-secondary',
      'SHELL': 'badge-info',
      'NJS': 'badge-primary',
      'GO': 'badge-danger',
      'C++': 'badge-danger',
      'RDN': 'badge-warning'
    };
    return { [map[lenguaje] || 'badge-secondary']: true };
  }

}
