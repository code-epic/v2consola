import { Component, OnDestroy, OnInit, ViewChild, ViewEncapsulation, signal, ChangeDetectorRef } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { ColumnMode, DatatableComponent, SelectionType } from '@swimlane/ngx-datatable';
import {
  ApiService,
  IAPICore,
  ProcessID,
  RestoreAPI,
  SolicitudMongoExport,
  SolicitudMongoImport,
} from '@services/apicore/api.service';
import { FileService } from '@services/apicore/file.service';
import { MensajeService } from '@services/util/mensaje.service';
import { PdfService } from '@services/pdf/pdf.service';
import {
  SandraMongoPipeComponent,
  SandraMongoPipeState,
} from '../../shared/sandra-mongo-pipe/sandra-mongo-pipe.component';

import { NgbModal, NgbModalConfig } from '@ng-bootstrap/ng-bootstrap';
import { FormControl, FormsModule, ReactiveFormsModule, UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { UtilService } from '@services/util/util.service';
import { ActivatedRoute, Router } from '@angular/router';
import { DominioService } from '@services/seguridad/dominio.service';
import Swal from 'sweetalert2';
import { environment } from 'environments/environment';
import { WsocketsService } from '@services/websockets/wsockets.service';
import { TaskService } from '@services/apicore/task.service';
import { marked } from 'marked';

import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { CoreDirectivesModule } from '@core/directives/directives';
import { CorePipesModule } from '@core/pipes/pipes.module';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { NgxDatatableModule } from '@swimlane/ngx-datatable';
import { NgSelectModule } from '@ng-select/ng-select';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
import { SandraMarkdownPipe } from 'app/shared/pipes/sandra-markdown.pipe';

@Component({
    selector: 'app-api',
    templateUrl: './api.component.html',
    styleUrls: ['./api.component.scss'],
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
        ContentHeaderComponent,
        SandraMongoPipeComponent,
        SandraMarkdownPipe,
    ]
})

export class ApiComponent implements OnInit, OnDestroy {
  private _unsubscribeAll = new Subject<void>();
  private _pipeTimer: any = null;

  public exportFormatCtrl = new FormControl<'json' | 'csv'>('json');
  public exportFileNameCtrl = new FormControl<string>('');
  public exportOnlyDriverCtrl = new FormControl<boolean>(true);
  public importModeCtrl = new FormControl<'merge' | 'upsert' | 'insert' | 'delete'>('merge');
  public importDropCtrl = new FormControl<boolean>(false);

  // Historial de exports generados (GET /v1/api/db/mongo/exports?coleccion=apicore)
  public mongoExportsList: any[] = [];
  public isLoadingExports: boolean = false;
  public exportHistoryFormatFilter: '' | 'json' | 'csv' = '';

  public mongoPipeState: SandraMongoPipeState = {
    active: false,
    mode: 'export',
    phase: 'idle',
    coleccion: 'apicore',
    fileName: '',
    statusLabel: '',
    bytesText: '',
    speedText: '',
    progress: null,
    elapsedSeconds: 0,
    error: '',
  };

  @ViewChild(DatatableComponent) table: DatatableComponent;
  @ViewChild('tableRowDetails') tableRowDetails: any;


  public codeMirrorOptions: any = {
    theme: 'idea',
    mode: 'text/x-idn',
    lineNumbers: true,
    lineWrapping: true,
    foldGutter: true,
    gutters: ['CodeMirror-linenumbers', 'CodeMirror-foldgutter', 'CodeMirror-lint-markers'],
    autoCloseBrackets: true,
    matchBrackets: true,
    lint: true,
    indentUnit: 2,
    tabSize: 2,
    indentWithTabs: true
  };



  public fnx

  public xAPI: IAPICore = {
    funcion: '',
    parametros: '',
    relacional: false,
    concurrencia: false,
    protocolo: '',
    ruta: '',
    retorna: false,
    migrar: false,
    modulo: '',
    valores: {},
    coleccion: '',
    http: 0,
    https: 0,
    consumidores: 0,
    puertohttp: 0,
    puertohttps: 0,
    driver: '',
    query: '',
    metodo: '',
    tipo: '',
    prioridad: '',
    entorno: '',
    logs: false
  };

  public xRestore: RestoreAPI = {
    nombre: '',
    ruta: '',
    pass: '',
    basedatos: '',
    coleccion: '',
    funcion: '',
    user: '',
    file_name: ''
  }

  searchValueCtrl = new FormControl('')
  basicSelectedOptionCtrl = new FormControl(10)
  sDispositivoCtrl = new FormControl('')
  exportUsuarioCtrl = new FormControl('')
  exportClaveCtrl = new FormControl('')

  public searchValue = ''

  public developer
  public quality
  public production

  // Private
  public count

  public ListaApis = []
  public tempData = [];
  public rowData = []
  private _isLoading = signal<boolean>(false);
  get isLoading() { return this._isLoading(); }

  public selectedStatusFilter: string = 'all'; // 'all' | 'activas' | 'inactivas'
  public selectedEntornoFilter: string = undefined;

  public entornos = [
    { id: 'calidad', name: 'CALIDAD' },
    { id: 'desarrollo', name: 'DESARROLLO' },
    { id: 'produccion', name: 'PRODUCCIÓN' },
  ];

  public currentPage: number = 1;
  public pageSize: number = 10;
  public readonly pageSizeOptions: number[] = [10, 20, 35, 50];

  get pagedRows(): any[] {
    const list = this.rowData || [];
    const start = (this.currentPage - 1) * this.pageSize;
    return list.slice(start, start + this.pageSize);
  }

  get pageStart(): number {
    return this.rowData && this.rowData.length > 0 ? (this.currentPage - 1) * this.pageSize + 1 : 0;
  }

  get pageEnd(): number {
    return Math.min(this.currentPage * this.pageSize, this.rowData ? this.rowData.length : 0);
  }

  onPageChange(page: number): void {
    this.currentPage = page;
  }

  setPageSize(size: number): void {
    this.pageSize = size;
    this.basicSelectedOptionCtrl.setValue(size, { emitEvent: false });
    this.currentPage = 1;
  }

  isApiActive(row: any): boolean {
    return row?.estatus === true || row?.estatus == 1 || row?.estatus === '1';
  }

  getRowClass = (row: any): string => {
    return this.isApiActive(row) ? 'api-row-active' : 'api-row-inactive';
  };

  get totalApis(): number {
    return this.tempData ? this.tempData.length : 0;
  }

  get totalActivas(): number {
    return this.tempData ? this.tempData.filter(a => a.estatus === true || a.estatus == 1 || a.estatus === '1').length : 0;
  }

  get totalInactivas(): number {
    return this.tempData ? this.tempData.filter(a => a.estatus === false || a.estatus == 0 || a.estatus === '0').length : 0;
  }

  public sDispositivo

  public driver = []

  public status = [
    { id: true, name: 'ACTIVO' },
    { id: false, name: 'INACTIVO' },
  ]

  public passwordTextType: boolean = false;

  togglePasswordTextType() {
    this.passwordTextType = !this.passwordTextType;
  }

  public archivos = [];
  public selectedUploadFile: File | null = null;
  public uploadFileSize: string = '';
  public isDragOver: boolean = false;

  public rutaURL

  // public
  public mac
  public data: any
  public xrs = ''
  public host = ''
  public submitted = false;
  public loginForm: UntypedFormGroup;
  public contentHeader: object;
  public selected = [];
  public kitchenSinkRows: any;
  public basicSelectedOption: number = 10;
  public ColumnMode = ColumnMode;
  public SelectionType = SelectionType;

  public driversAPP
  public appName: string = ''


  public xentorno
  resultado: any;
  xresultado: any;
  xparametro: string = ''
  valores: string = ''

  public llave: string
  public hashcontrol: string

  public urlControl = ''

  public pID: ProcessID = {
    id: "",
    estatus: false,
    mensaje: "",
    segundos: "",
    contenido: "",
  };


  constructor(
    private rutaActiva: ActivatedRoute,
    private router: Router,
    private apiService: ApiService,
    private fileService: FileService,
    private mensajeService: MensajeService,
    private modalService: NgbModal,
    private _formBuilder: UntypedFormBuilder,
    private utilservice: UtilService,
    private pdf: PdfService,
    private taskService: TaskService,
    private msjService: WsocketsService,
    private cdr: ChangeDetectorRef,
    public dominioService: DominioService,
  ) {
  }

  get canWriteDominio(): boolean {
    return this.dominioService.canWriteApp(this.appName, 'GESTION_API');
  }

  // convenience getter for easy access to form fields
  get f() {
    return this.loginForm.controls;
  }


  async ngOnInit() {
    this.llave = this.utilservice.GenerarUnicId();
    this.hashcontrol = btoa("XING" + this.llave);
    this.urlControl = this.rutaActiva.snapshot.params.id
    let id = atob(this.urlControl).split('|')

    this.driversAPP = id[0]
    let url = id[1]
    this.appName = url || ''
    if (this.appName && !this.dominioService.canAccessApp(this.appName, 'GESTION_API')) {
      this.utilservice.AlertMini('top-end', 'warning', 'Tu dominio no autoriza acceso a la gestión de APIs de esta aplicación.', 3200);
      this.router.navigate(['/tools/applications']);
      return;
    }
    this.exportFileNameCtrl.setValue(`apicore_${this.driversAPP || 'coleccion'}`)
    await this.ListarApis(this.driversAPP)
    this.suscribirCanalMongoPipe()


    this.loginForm = this._formBuilder.group({
      host: ['', [Validators.required]],
      mac: ['', [Validators.required]],
      descripcion: ['', [Validators.required]],
      id: ['', [Validators.required]],
      tipo: [undefined],
      estatus: [undefined],
    });

    // content header
    this.contentHeader = {
      headerTitle: 'Directorio de APIs',
      actionButton: true,
      breadcrumb: {
        type: '',
        links: [
          {
            name: 'Home',
            isLink: true,
            link: '/home'
          },
          {
            name: 'Aplicaciones',
            isLink: true,
            link: '/tools/applications'
          },
          {
            name: 'Api',
            isLink: true,
            link: '/tools/applications/' + url
          },
          {
            name: 'Detalle',
            isLink: false
          },
        ]
      }
    };
  }

  async ListarApis(t: string) {

    if (t == "") return
    this.developer = []
    this.xAPI.funcion = '_SYS_R_ListarApis'
    this.xAPI.parametros = t
    this.xAPI.valores = ''
    this._isLoading.set(true);
    await this.apiService.Ejecutar(this.xAPI).subscribe(
      async data => {
        // console.log(data)
        if (data == null) {
          this._isLoading.set(false);
          return;
        }

        await data.map(e => {
          e.descripcion = e.descripcion == undefined ? '' : e.descripcion
          this.developer.push(e)
        })
        this.rowData = this.developer;
        this.count = this.rowData.length;
        this.tempData = this.rowData;
        this.applyCombinedFilters();
        this._isLoading.set(false);
      },
      (error) => {
        console.error(error)
        this._isLoading.set(false);
      }
    );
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
      coleccion: 'apicore',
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
          this.mongoPipeState.statusLabel = `Exportando colección apicore (${this.mongoPipeState.bytesText})...`;
          this.cdr.detectChanges();
        } else if (prog.type === 'restore' && this.mongoPipeState.mode === 'import') {
          this.mongoPipeState.phase = 'processing';
          const pct = Math.min(100, Math.max(0, Number(msg.percentage ?? 0)));
          this.mongoPipeState.progress = pct;
          this.mongoPipeState.speedText = `${pct.toFixed(0)}% inyectado`;
          this.mongoPipeState.statusLabel = `Importando endpoints en apicore (${pct.toFixed(0)}%)...`;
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
            this.utilservice.AlertMini('top-end', 'success', 'Colección de APIs exportada y lista para descarga', 3500);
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
            ? `Importación finalizada correctamente en apicore`
            : msg.error || 'Error durante la importación MongoDB';
          this.cdr.detectChanges();
          if (ok) {
            this.utilservice.AlertMini('top-end', 'success', 'Colección de APIs importada correctamente', 3500);
            this.ListarApis(this.driversAPP);
            setTimeout(() => this.cerrarMongoPipe(), 3800);
          } else {
            this.utilservice.AlertMini('top-end', 'error', this.mongoPipeState.statusLabel, 4500);
          }
        }
      });
  }

  public copiarNombreApi(nombre: string): void {
    if (!nombre) return;
    navigator.clipboard.writeText(nombre).then(() => {
      this.utilservice.AlertMini('top-end', 'success', `Copiado: ${nombre}`, 1600);
    });
  }

  public hasActiveFilters(): boolean {
    return Boolean(
      (this.searchValueCtrl.value || '').trim() ||
      this.selectedEntornoFilter ||
      this.selectedStatusFilter !== 'all'
    );
  }

  async ExportApi() {
    const formato = this.exportFormatCtrl.value || 'json';
    const fixedFileName = 'apicore';
    const soloDriver = Boolean(this.exportOnlyDriverCtrl.value);

    const result = await Swal.fire({
      title: 'Exportar Colección de APIs',
      text: `Se exportará la colección "apicore"${soloDriver && this.driversAPP ? ' filtrada por driver "' + this.driversAPP + '"' : ''} en formato ${formato.toUpperCase()} (${fixedFileName}.${formato}.zip) con telemetría Sandra.`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, exportar ahora',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
    });

    if (!result.isConfirmed) return;

    this.modalService.dismissAll('Exportando');
    const payload: SolicitudMongoExport = {
      id: this.obtenerWsUuid(),
      driver: environment.driver.PRINCIPAL || 'MGDBA',
      coleccion: 'apicore',
      filtro_driver: soloDriver && this.driversAPP ? this.driversAPP : undefined,
      formato,
      json_lines: true,
      file_name: fixedFileName,
    };

    this.iniciarPipeTelemetry(
      'export',
      `${fixedFileName}.${formato}.zip`,
      'Solicitando exportación de apicore al núcleo Sandra...'
    );

    this.apiService.ExecPipeMongoExport(payload).subscribe({
      next: (res) => {
        this.mongoPipeState.phase = 'processing';
        if (res?.file) this.mongoPipeState.fileName = res.file;
        this.mongoPipeState.statusLabel = res?.message || 'Exportando endpoints de apicore...';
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
        this.mongoPipeState.statusLabel = 'Error al exportar apicore';
        this.utilservice.AlertMini('top-end', 'error', errMsg, 4500);
        this.cdr.detectChanges();
      },
    });
  }

  ListadoApis() {
    this.exportarPDF();
  }

  public resumenDescripcionTabla(descripcion: any, observaciones?: any): string {
    const raw = String(descripcion || observaciones || '').trim();
    if (!raw) return 'SIN DESCRIPCIÓN';
    const md = this.extraerResumenMd(raw, 25);
    const prefix = md.titulos.length > 0 ? `[${md.titulos[0]}] ` : '';
    const full = `${prefix}${md.resumen}`.trim();
    return full.length > 85 ? `${full.slice(0, 82)}...` : full;
  }

  private limpiarTextoManual(raw: any): string {
    return String(raw || '')
      .replace(/\r\n?/g, ' ')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '[Imagen: $1]')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[#*_`>]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private extraerResumenMd(
    raw: any,
    maxWords: number = 200,
  ): {
    titulos: string[];
    resumen: string;
    tablas: Array<{ head: string[]; body: string[][] }>;
  } {
    const src = String(raw || '').replace(/\r\n?/g, '\n').trim();
    if (!src) {
      return { titulos: [], resumen: 'Sin descripción funcional registrada.', tablas: [] };
    }

    const titulos: string[] = [];
    const proseParts: string[] = [];
    const tablas: Array<{ head: string[]; body: string[][] }> = [];

    const tokens = marked.lexer(src) as any[];
    for (const tok of tokens) {
      if (tok.type === 'heading') {
        const cleanTitle = this.limpiarTextoManual(tok.text);
        if (cleanTitle && !titulos.includes(cleanTitle)) {
          titulos.push(cleanTitle);
        }
      } else if (tok.type === 'paragraph' || tok.type === 'text') {
        const clean = this.limpiarTextoManual(tok.text);
        if (clean) proseParts.push(clean);
      } else if (tok.type === 'blockquote') {
        const clean = this.limpiarTextoManual(tok.text);
        if (clean) proseParts.push(clean);
      } else if (tok.type === 'list') {
        const items = (tok.items || [])
          .map((it: any) => this.limpiarTextoManual(it.text || ''))
          .filter(Boolean);
        if (items.length > 0) {
          proseParts.push(items.map((x: string) => `• ${x}`).join(' '));
        }
      } else if (tok.type === 'table') {
        const head = (tok.header || []).map((h: any) => this.limpiarTextoManual(h.text || ''));
        const body = (tok.rows || []).map((row: any[]) =>
          row.map((cell: any) => this.limpiarTextoManual(cell.text || '')),
        );
        if (head.length > 0) {
          tablas.push({ head, body });
        }
      }
    }

    const joined = proseParts.join(' ').replace(/\s+/g, ' ').trim();
    const words = joined.split(/\s+/).filter(Boolean);
    const resumen =
      words.length > maxWords
        ? `${words.slice(0, maxWords).join(' ')}…`
        : words.join(' ');

    return {
      titulos: titulos.slice(0, 5),
      resumen: resumen || (titulos.length > 0 ? titulos.join(' · ') : 'Sin descripción funcional registrada.'),
      tablas,
    };
  }

  private evaluarEntradasApi(row: any): {
    tieneParametros: boolean;
    resumen: string;
    ejemploBody: string;
  } {
    const fn = String(row?.funcion || 'MI_FUNCION').trim();
    const paramsStr = String(row?.parametros || '').trim();
    let valoresObj: any = {};

    const rawEntradas = row?.entradas ?? row?.valores;
    if (rawEntradas && typeof rawEntradas === 'object' && !Array.isArray(rawEntradas)) {
      valoresObj = rawEntradas;
    } else if (typeof rawEntradas === 'string' && rawEntradas.trim().startsWith('{')) {
      try {
        valoresObj = JSON.parse(rawEntradas);
      } catch {
        valoresObj = {};
      }
    }

    const keys = Object.keys(valoresObj || {});
    const tieneParametros = Boolean(paramsStr) || keys.length > 0;

    const partes: string[] = [];
    if (paramsStr) partes.push(`parametros="${paramsStr}"`);
    if (keys.length > 0) partes.push(`campos JSON (${keys.slice(0, 6).join(', ')}${keys.length > 6 ? ', ...' : ''})`);

    const bodyObj: any = { funcion: fn };
    if (paramsStr) bodyObj.parametros = paramsStr;
    if (keys.length > 0) bodyObj.valores = valoresObj;

    return {
      tieneParametros,
      resumen: tieneParametros
        ? partes.join(' · ')
        : 'Sin parámetros de entrada obligatorios (invocación directa).',
      ejemploBody: JSON.stringify(bodyObj),
    };
  }

  async exportarPDF(): Promise<void> {
    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 18;
    const contentW = pageWidth - margin * 2;
    const baseApiUrl = (environment.apiUrl || 'https://localhost').replace(/\/+$/, '');
    const publicId = environment.publicAppId || 'ID_PUBLICO';

    const motoresUnicos = Array.from(
      new Set(
        this.rowData
          .map((r) => String(r?.driver || '').trim().toUpperCase())
          .filter(Boolean),
      ),
    );
    const coleccionesUnicas = Array.from(
      new Set(
        this.rowData
          .map((r) => String(r?.coleccion || '').trim())
          .filter(Boolean),
      ),
    );
    const motoresTexto = motoresUnicos.length > 0 ? motoresUnicos.join(', ') : (this.driversAPP || 'MGDBA');

    // ==========================================
    // PÁGINA 1: PORTADA DE DOCUMENTO TÉCNICO
    // ==========================================
    doc.setFillColor(110, 95, 168);
    doc.rect(0, 0, pageWidth, 42, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(19);
    doc.text('MANUAL TÉCNICO DE INTEGRACIÓN Y USO DE APIS', margin, 20);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(
      `Sandra Server L7 · Arquitectura Orientada a Servicios (${environment.version || 'Core'})`,
      margin,
      29,
    );

    // Bloque de Metadatos Técnicos
    doc.setDrawColor(218, 212, 240);
    doc.setFillColor(250, 249, 254);
    doc.roundedRect(margin, 50, contentW, 44, 2.5, 2.5, 'FD');

    doc.setFontSize(9.5);
    doc.setTextColor(75, 61, 133);
    doc.setFont('helvetica', 'bold');
    doc.text('FICHA TÉCNICA DEL CATÁLOGO', margin + 5, 58);

    doc.setFontSize(8.8);
    doc.setTextColor(51, 65, 85);
    doc.setFont('helvetica', 'normal');
    doc.text(`Aplicación / Entorno: ${this.appName || 'Consola Central'}`, margin + 5, 66);
    doc.text(`Driver / Infraestructura: ${this.driversAPP || 'SRE CORE'}`, margin + 5, 72);
    doc.text(`Bases de Datos / Motores: ${motoresTexto}`, margin + 5, 78);
    if (coleccionesUnicas.length > 0) {
      const colsPreview = coleccionesUnicas.slice(0, 4).join(', ') + (coleccionesUnicas.length > 4 ? '…' : '');
      doc.text(`Colecciones / Tablas citadas: ${colsPreview}`, margin + 5, 84);
    } else {
      doc.text(`Total de Endpoints Documentados: ${this.rowData.length}`, margin + 5, 84);
    }
    doc.text(`Identificador Público Base (id_public): ${publicId}`, margin + 5, 90);

    // Descripción General y Estándar de Conexión
    doc.setFontSize(10.5);
    doc.setTextColor(45, 55, 72);
    doc.setFont('helvetica', 'bold');
    doc.text('1. Descripción General y Arquitectura de Consumo', margin, 106);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const introText =
      `Este documento técnico describe el uso, los modelos de petición JSON, los parámetros de entrada ` +
      `y ejemplos de conexión mediante cURL para los endpoints publicados bajo el identificador base ` +
      `"/v1/api/crud:${publicId}" sobre los motores de base de datos ${motoresTexto}.`;
    doc.text(introText, margin, 113, { align: 'justify', maxWidth: contentW });

    // Caja: Modelo Base & Seguridad HMAC
    doc.setDrawColor(210, 224, 245);
    doc.setFillColor(246, 249, 253);
    doc.roundedRect(margin, 128, contentW, 66, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(37, 99, 235);
    doc.text('2. ENDPOINT BASE, MODELO xAPI Y FIRMA HMAC-SHA256', margin + 5, 136);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.3);
    doc.setTextColor(30, 41, 59);
    doc.text(`• Endpoint REST Base: POST ${baseApiUrl}/v1/api/crud:${publicId}`, margin + 5, 143);
    doc.text(`• Endpoint Stream Base: POST ${baseApiUrl}/v1/api/crudstream:${publicId}`, margin + 5, 149);
    doc.text('• Cabeceras obligatorias: Authorization (Bearer JWT), Web-Api-Key, X-Timestamp (ms), X-Signature', margin + 5, 155);
    doc.text('• Fórmula de Firma: X-Signature = HMAC_SHA256(rawBody + X-Timestamp, Web-Api-Key)', margin + 5, 161);

    doc.setFont('courier', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    const modelLines = [
      'Modelo JSON Base (xAPI):',
      '{ "funcion": "NOMBRE_FUNCION", "parametros": "VALORES_OPCIONALES", "valores": { "clave": "valor" } }',
    ];
    modelLines.forEach((l, idx) => doc.text(l, margin + 5, 170 + idx * 5));

    // Caja: Ejemplo cURL Base
    doc.setDrawColor(30, 41, 59);
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(margin, 200, contentW, 56, 2.5, 2.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    doc.text('3. EJEMPLO BASE DE CONEXIÓN cURL (v1/api/crud:id_public)', margin + 5, 208);

    const ejemploFn = this.rowData.length > 0 ? (this.rowData[0].funcion || 'MI_FUNCION') : 'MI_FUNCION';
    const curlBaseLines = [
      `PUBLIC_ID='${publicId}'`,
      `BODY='{"funcion":"${ejemploFn}"}'`,
      'TS="$(date +%s000)"',
      'SIG="$(printf \'%s\' "${BODY}${TS}" | openssl dgst -sha256 -hmac "${PUBLIC_ID}" | awk \'{print $NF}\')"',
      `curl -sS -X POST "${baseApiUrl}/v1/api/crud:\${PUBLIC_ID}" \\`,
      '  -H "Authorization: Bearer ${JWT}" -H "Content-Type: application/json" \\',
      '  -H "Web-Api-Key: ${PUBLIC_ID}" -H "X-Timestamp: ${TS}" -H "X-Signature: ${SIG}" \\',
      '  --data-raw "${BODY}"',
    ];
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.3);
    doc.setTextColor(30, 41, 59);
    curlBaseLines.forEach((l, idx) => doc.text(l, margin + 5, 215 + idx * 4.6));

    // Pie de página Portada
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text('ISO/IEC 27001 • ISO/IEC 25010 • USO TÉCNICO INTERNO SANDRA SERVER L7', pageWidth / 2, pageHeight - 14, { align: 'center' });
    doc.text(`Generado el: ${new Date().toLocaleString()}`, pageWidth / 2, pageHeight - 9, { align: 'center' });

    // ==========================================
    // PÁGINA 2: TABLA INVENTARIO MEJORADA
    // ==========================================
    doc.addPage();

    doc.setFontSize(13);
    doc.setTextColor(110, 95, 168);
    doc.setFont('helvetica', 'bold');
    doc.text('Inventario Detallado de Endpoints (API Collection)', margin, 18);

    const tableData = this.rowData.map((row) => {
      const md = this.extraerResumenMd(row.descripcion || row.observaciones, 30);
      const titlePrefix = md.titulos.length > 0 ? `[${md.titulos[0]}] ` : '';
      const desc = `${titlePrefix}${md.resumen}`;
      const dbInfo = [
        (row.driver || this.driversAPP || 'N/A').toUpperCase(),
        row.coleccion ? `(${row.coleccion})` : '',
      ]
        .filter(Boolean)
        .join(' ');
      return [
        String(row.funcion || '').toUpperCase(),
        desc.length > 90 ? desc.slice(0, 87) + '...' : desc,
        dbInfo,
        row.metodo || 'POST',
        row.version || '1.0.0',
        row.cache == 1 ? 'SI' : 'NO',
        row.estatus ? 1 : 0,
      ];
    });

    autoTable(doc, {
      startY: 23,
      margin: { left: margin, right: margin },
      head: [['FUNCIÓN / ENDPOINT', 'DESCRIPCIÓN / OBSERVACIONES', 'MOTOR / BD', 'MÉTODO', 'VER', 'CACHE', 'EST.']],
      body: tableData,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: 2.5,
        valign: 'middle',
        lineColor: [232, 232, 240],
        lineWidth: 0.1,
        textColor: [71, 85, 105],
      },
      headStyles: {
        fillColor: [110, 95, 168],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        halign: 'left',
      },
      columnStyles: {
        0: { fontStyle: 'bold', textColor: [30, 41, 59], cellWidth: 36 },
        1: { cellWidth: 58 },
        2: { cellWidth: 28 },
        3: { cellWidth: 16, halign: 'center' },
        4: { cellWidth: 13, halign: 'center' },
        5: { cellWidth: 13, halign: 'center' },
        6: { cellWidth: 10, halign: 'center' },
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          if (data.row.index % 2 === 0) {
            data.cell.styles.fillColor = [250, 249, 254];
          }
          if (data.column.index === 6) {
            data.cell.text = [];
          }
        }
      },
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index === 6) {
          const estatus = data.cell.raw as number;
          const dim = 3.5;
          const cx = data.cell.x + (data.cell.width / 2) - (dim / 2);
          const cy = data.cell.y + (data.cell.height / 2) - (dim / 2);

          if (estatus === 1) {
            doc.setFillColor(45, 157, 102);
            doc.setDrawColor(45, 157, 102);
            doc.roundedRect(cx, cy, dim, dim, 0.8, 0.8, 'FD');
            doc.setDrawColor(255, 255, 255);
            doc.setLineWidth(0.4);
            doc.line(cx + 0.8, cy + 1.8, cx + 1.5, cy + 2.5);
            doc.line(cx + 1.5, cy + 2.5, cx + 2.8, cy + 1);
          } else {
            doc.setDrawColor(217, 72, 95);
            doc.setFillColor(255, 241, 242);
            doc.roundedRect(cx, cy, dim, dim, 0.8, 0.8, 'FD');
          }
        }
      },
    });

    // ==========================================
    // PÁGINA 3+: FICHAS TÉCNICAS CON MD INTERPRETADO Y EJEMPLOS cURL
    // ==========================================
    if (this.rowData.length > 0) {
      doc.addPage();
      let y = 20;
      const ensureSpace = (needed: number) => {
        if (y + needed > pageHeight - 20) {
          doc.addPage();
          y = 20;
        }
      };

      doc.setFontSize(12.5);
      doc.setTextColor(110, 95, 168);
      doc.setFont('helvetica', 'bold');
      doc.text('Especificación, Documentación (.md), Parámetros y Ejemplos cURL', margin, y);
      y += 9;

      for (const row of this.rowData) {
        const fn = String(row.funcion || '').trim();
        const md = this.extraerResumenMd(row.descripcion, 200);
        const obs = this.limpiarTextoManual(row.observaciones || '');
        const evalEntradas = this.evaluarEntradasApi(row);
        const dbLabel = `${(row.driver || this.driversAPP || 'N/A').toUpperCase()}${row.coleccion ? ' · Colección/Tabla: ' + row.coleccion : ''}`;

        ensureSpace(28);

        // Barra de cabecera de la API (cita explícita + metadatos)
        doc.setFillColor(244, 242, 251);
        doc.setDrawColor(216, 208, 240);
        doc.roundedRect(margin, y, contentW, 13.5, 1.8, 1.8, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(75, 61, 133);
        doc.text(`API: ${fn}`, margin + 4, y + 5.5);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        doc.text(
          `${row.metodo || 'POST'}  |  v${row.version || '1.0.0'}  |  BD: ${dbLabel}  |  ${row.estatus ? 'ACTIVO' : 'INACTIVO'}`,
          margin + 4,
          y + 10.8,
        );
        y += 18;

        // Títulos extraídos del .md
        if (md.titulos.length > 0) {
          const titulosText = `Secciones (.md): ${md.titulos.join('  •  ')}`;
          const titulosLines = doc.splitTextToSize(titulosText, contentW);
          ensureSpace(titulosLines.length * 4.4 + 2);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.2);
          doc.setTextColor(91, 77, 148);
          doc.text(titulosLines, margin, y);
          y += titulosLines.length * 4.4 + 2;
        }

        // Resumen limpio justificado (máx. 200 palabras, tipografía editorial)
        const descLines = doc.splitTextToSize(md.resumen, contentW);
        ensureSpace(descLines.length * 4.5 + 3);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        doc.setTextColor(51, 65, 85);
        doc.text(md.resumen, margin, y, { align: 'justify', maxWidth: contentW });
        y += descLines.length * 4.5 + 3;

        // Observaciones (si existen)
        if (obs) {
          const obsText = `Observaciones: ${obs}`;
          const obsLines = doc.splitTextToSize(obsText, contentW);
          ensureSpace(obsLines.length * 4.4 + 2);
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(8.2);
          doc.setTextColor(100, 116, 139);
          doc.text(obsText, margin, y, { align: 'justify', maxWidth: contentW });
          y += obsLines.length * 4.4 + 2.5;
        }

        // Tablas Markdown interpretadas limpiamente con autoTable
        for (const tbl of md.tablas.slice(0, 2)) {
          ensureSpace(22);
          autoTable(doc, {
            startY: y,
            head: [tbl.head],
            body: tbl.body.slice(0, 15),
            margin: { left: margin, right: margin },
            styles: { font: 'helvetica', fontSize: 7.4, cellPadding: 2.2, textColor: [51, 65, 85], overflow: 'linebreak' },
            headStyles: { fillColor: [110, 95, 168], textColor: [255, 255, 255], fontStyle: 'bold' },
            alternateRowStyles: { fillColor: [250, 249, 254] },
          });
          y = ((doc as any).lastAutoTable?.finalY || y) + 4.5;
        }

        // Evaluación de parámetros de entrada
        const paramLines = doc.splitTextToSize(`Parámetros de Entrada: ${evalEntradas.resumen}`, contentW);
        ensureSpace(paramLines.length * 4.4 + 2);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(37, 99, 235);
        doc.text(paramLines, margin, y);
        y += paramLines.length * 4.4 + 2.5;

        // Bloque cURL formateado dentro del ancho de página
        const curlText = [
          `curl -sS -X POST "${baseApiUrl}/v1/api/crud:${publicId}" \\`,
          '  -H "Authorization: Bearer ${JWT}" -H "Content-Type: application/json" \\',
          `  -H "Web-Api-Key: ${publicId}" -H "X-Timestamp: \${TS}" -H "X-Signature: \${SIG}" \\`,
          `  --data-raw '${evalEntradas.ejemploBody}'`,
        ].join('\n');
        const curlLines = doc.splitTextToSize(curlText, contentW - 10);
        const curlBoxH = curlLines.length * 3.9 + 5.5;
        ensureSpace(curlBoxH + 6);
        doc.setFillColor(241, 245, 249);
        doc.setDrawColor(226, 232, 240);
        doc.roundedRect(margin, y - 2, contentW, curlBoxH, 1.5, 1.5, 'FD');
        doc.setFont('courier', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(30, 41, 59);
        doc.text(curlLines, margin + 5, y + 2);
        y += curlBoxH + 6;

        // Separador sutil entre APIs
        doc.setDrawColor(236, 232, 247);
        doc.setLineWidth(0.3);
        doc.line(margin, y - 2.5, pageWidth - margin, y - 2.5);
        y += 5;
      }
    }

    // Paginación
    const pageCount = doc.getNumberOfPages();
    for (let i = 2; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(`Sandra Server L7 • Manual Técnico de APIs (${this.driversAPP || 'SRE'})`, margin, pageHeight - 9);
      doc.text(`Página ${i} / ${pageCount}`, pageWidth - margin, pageHeight - 9, { align: 'right' });
    }

    const fileName = `Manual_API_${this.driversAPP || 'SRE'}.pdf`.replace(/ /g, '_');
    const pdfDataUri = doc.output('datauristring');

    if (window.parent && window !== window.parent) {
      window.parent.postMessage({
        type: 'OPEN_PDF',
        payload: {
          fileName: fileName,
          data: pdfDataUri
        }
      }, '*');
    } else {
      doc.save(fileName);
    }
  }

  // async ImportApi() {
  //   const { value: file } = await Swal.fire({
  //     title: 'Sube el documento',
  //     input: 'file',
  //     inputAttributes: {
  //       'accept': 'application/zip',
  //       'aria-label': 'Upload your profile picture'
  //     }
  //   })

  //   if (file) {
  //     const reader = new FileReader()
  //     reader.onload = (e) => {
  //       // Swal.fire({
  //       //   title: 'Your uploaded picture',
  //       //   imageUrl: e.target.result,
  //       //   imageAlt: 'The uploaded picture'
  //       // })
  //     }
  //     reader.readAsDataURL(file)
  //   }
  // }





  rowDetailsToggleExpand(row) {
    this.tableRowDetails.rowDetail.toggleExpandRow(row);
  }

  setStatusFilter(filter: string) {
    this.selectedStatusFilter = filter;
    this.applyCombinedFilters();
  }

  filterEntorno(event: any) {
    this.selectedEntornoFilter = event ? event.id : undefined;
    this.applyCombinedFilters();
  }

  clearSearch() {
    this.searchValueCtrl.setValue('');
    this.applyCombinedFilters();
  }

  verTodos() {
    this.searchValueCtrl.setValue('');
    this.selectedStatusFilter = 'all';
    this.selectedEntornoFilter = undefined;
    this.applyCombinedFilters();
  }

  recargar() {
    this.ListarApis(this.driversAPP);
  }

  filterUpdate(event: any) {
    this.applyCombinedFilters();
  }

  filterStatus(event: any) {
    if (event?.id === true) {
      this.selectedStatusFilter = 'activas';
    } else if (event?.id === false) {
      this.selectedStatusFilter = 'inactivas';
    } else {
      this.selectedStatusFilter = 'all';
    }
    this.applyCombinedFilters();
  }

  applyCombinedFilters() {
    const val = (this.searchValueCtrl.value || '').toLowerCase().trim();
    const statusFilter = this.selectedStatusFilter;
    const entornoFilter = this.selectedEntornoFilter;

    const filtered = (this.tempData || []).filter(d => {
      // 1. Live search filter
      if (val) {
        const funcion = (d.funcion || '').toLowerCase();
        const descripcion = (d.descripcion || '').toLowerCase();
        const entorno = (d.entorno || '').toLowerCase();
        const version = (d.version != null ? String(d.version) : '').toLowerCase();
        const matchesSearch =
          funcion.indexOf(val) !== -1 ||
          descripcion.indexOf(val) !== -1 ||
          entorno.indexOf(val) !== -1 ||
          version.indexOf(val) !== -1;
        if (!matchesSearch) return false;
      }

      // 2. Entorno filter
      if (entornoFilter) {
        const ent = (d.entorno || '').toLowerCase();
        if (ent !== entornoFilter.toLowerCase()) return false;
      }

      // 3. Status filter
      if (statusFilter === 'activas') {
        const isActive = d.estatus === true || d.estatus == 1 || d.estatus === '1';
        if (!isActive) return false;
      } else if (statusFilter === 'inactivas') {
        const isInactive = d.estatus === false || d.estatus == 0 || d.estatus === '0';
        if (!isInactive) return false;
      }

      return true;
    });

    this.rowData = filtered;
    this.count = this.rowData.length;
    this.currentPage = 1;
    if (this.table) {
      this.table.offset = 0;
    }
    if (this.tableRowDetails) {
      this.tableRowDetails.offset = 0;
    }
  }

  LimpiarForm() {
    this.loginForm = this._formBuilder.group({
      host: ['', [Validators.required]],
      mac: ['', [Validators.required]],
      descripcion: ['', [Validators.required]],
      id: ['', [Validators.required]],
      tipo: [undefined],
      estatus: [undefined],
    });
  }


  async CargarLista() {
    this.xAPI.funcion = environment.functions.LISTAR_COMUNICACIONES;
    this.xAPI.parametros = ''
    this.ListaApis = []
    this.count = 0
    await this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        this.ListaApis.push(data);
        this.rowData = data;
        this.count = this.rowData.length
        this.tempData = this.rowData;
      },
      (error) => {
        console.log(error)
      }
    )
  }

  ModalEditApi(modal, data) {
    this.modalService.open(modal, {
      centered: true,
      size: 'lg',
      backdrop: false,
      keyboard: true,
      windowClass: 'fondo-modal modal-pastel-card modal-formal-enhanced',
    });
  }

  ModalEscaneo(modal, data) {
    this.data = data
    this.modalService.open(modal, {
      centered: true,
      size: 'lg',
      backdrop: false,
      keyboard: true,
      windowClass: 'fondo-modal modal-pastel-card modal-formal-enhanced',
    });
  }


  fileSelected(e: any, fileInput?: HTMLInputElement) {
    const file: File = e?.target?.files?.[0];
    if (file) {
      this.handleUploadFile(file, fileInput);
    }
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

  SubirArchivo(): void {
    const fileToUpload = this.selectedUploadFile || this.archivos[0];
    if (!fileToUpload) {
      this.utilservice.AlertMini('top-end', 'warning', 'Debe seleccionar un archivo .zip, .json o .csv primero', 3500);
      return;
    }

    const mode = this.importModeCtrl.value || 'merge';
    const drop = Boolean(this.importDropCtrl.value);
    const formato: 'json' | 'csv' = fileToUpload.name.toLowerCase().endsWith('.csv') ? 'csv' : 'json';
    const identificador = btoa(`apicore|${this.driversAPP || 'all'}|${Date.now()}`);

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
          this.mongoPipeState.statusLabel = `Inyectando "${fileToUpload.name}" en colección apicore...`;
          this.cdr.detectChanges();

          const payload: SolicitudMongoImport = {
            id: this.obtenerWsUuid(),
            driver: environment.driver.PRINCIPAL || 'MGDBA',
            coleccion: 'apicore',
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
      contenido: 'Importar API',
      cantidad: 0,
      estatus: 0,
      usuario: environment.publicAppId,
    };

    this.xAPI.funcion = environment.functions.INSERT_FILE_PATH;
    this.xAPI.parametros = "";
    this.xAPI.valores = JSON.stringify(cargaMasiva);

    this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        if (data.tipo == 1) {
          this.ObtenerNombreArchivo();
          (document.forms.namedItem("forma") as HTMLFormElement)?.reset();
          this.selectedUploadFile = null;
          this.uploadFileSize = '';
          this.archivos = [];
          this.modalService.dismissAll('Close');
          this.utilservice.AlertMini('top-end', 'success', 'Archivo Subido Exitosamente', 3000);
        } else {
          this.utilservice.AlertMini('top-end', 'error', 'El archivo no pudo ser subido, por favor verifica e intente de nuevo', 3000);
        }
      },
      (errot) => {
        console.log(errot);
        this.utilservice.AlertMini('top-end', 'error', 'Error al Guardar los Datos', 3000);
      }
    );
  }

  ObtenerNombreArchivo() {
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
          this.xRestore.file_name = environment.colecciones.API_CORE_NAME
          this.xRestore.basedatos = environment.driver.DATA_BASE
          this.xRestore.coleccion = environment.colecciones.API_CORE_NAME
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
    let nameFnx = 'Restaurar API'
    this.xRestore.funcion = environment.functions.RESTAURAR_API
    this.apiService.ExecFnx(this.xRestore).subscribe(
      (data) => {
        // console.log(data);
        this.pID.id = data.contenido.id;
        this.pID.estatus = true;
        this.msjService.lstpid$.emit(this.pID);
        this.modalService.dismissAll()
        this.taskService
          .set(data.contenido.id, nameFnx, 'Restaurando api')
          .then((e) => {
            this.apiService.ConsultarPidRecursivo(
              data.contenido.id,
              'Restaurando api'
            );
          })
          .catch((e) => console.log(e));

      },
      (error) => {
        console.log(error);
      }
    );
    // this.apiService.ExecFnx(this.xRestore).subscribe(
    //   data => {

    //     this.ListarApis(this.driversAPP)
    //     this.utilservice.AlertMini('top-end', 'success', 'Se han importado las APIS de la Base de datos XXXXX y la Coleccion XXXX', 3000)
    //   },
    //   error => {
    //     console.log(error)
    //   }
    // )
  }


  ModalApi(modal) {
    this.modalService.open(modal, {
      centered: true,
      size: 'xl',
      backdrop: false,
      keyboard: true,
      windowClass: 'fondo-modal modal-pastel-card modal-formal-enhanced',
    });
  }

  ModalExportarArchivo(modal) {
    if (this.mongoPipeState.phase === 'error' || this.mongoPipeState.phase === 'completed') {
      this.cerrarMongoPipe();
    }
    this.cargarHistorialExports();
    this.modalService.open(modal, {
      centered: true,
      size: 'lg',
      backdrop: false,
      keyboard: true,
      windowClass: 'fondo-modal modal-pastel-card modal-formal-enhanced',
    });
  }

  public cargarHistorialExports(formato?: '' | 'json' | 'csv'): void {
    if (formato !== undefined) {
      this.exportHistoryFormatFilter = formato;
    }
    this.isLoadingExports = true;
    this.apiService
      .ExecPipeMongoExportsList({
        coleccion: 'apicore',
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
      text: `¿Desea importar "${nombre}" directamente sobre la colección apicore en modo merge?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, importar',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
    }).then((result) => {
      if (!result.isConfirmed) return;
      this.modalService.dismissAll('Reimportando');
      const formato: 'json' | 'csv' = nombre.toLowerCase().includes('.csv') ? 'csv' : 'json';
      this.iniciarPipeTelemetry('import', nombre, `Importando "${nombre}" desde respaldos en apicore...`);
      const payload: SolicitudMongoImport = {
        id: this.obtenerWsUuid(),
        driver: environment.driver.PRINCIPAL || 'MGDBA',
        coleccion: 'apicore',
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
          this.mongoPipeState.statusLabel = res?.message || 'Importando endpoints en apicore...';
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
      size: 'lg',
      backdrop: false,
      keyboard: true,
      windowClass: 'fondo-modal modal-pastel-card modal-formal-enhanced',
    });
  }


  ModalPromover(data) {
    console.log(data)
  }

  ModalEliminar(data) {
    console.log(data)
  }

  ModalModificar(modal) {
    console.log(modal)
  }


  GuardarDispositivo() {
    this.submitted = true;
    if (this.loginForm.invalid) {
      return;
    } else {
      var obj = {
        "coleccion": "sys-conection",
        "objeto": this.loginForm.value,
        "donde": `{\"id\":\"${this.loginForm.value.id}\"}`,
        "driver": "MGDBA",
        "upsert": true
      }
      this.rowData.push(this.ListaApis)
      this.apiService.ExecColeccion(obj).subscribe(
        (data) => {
          this.ListaApis = []
          this.CargarLista()
          this.modalService.dismissAll('Close')
          this.utilservice.AlertMini('top-end', 'success', `Tu (Comunicacion) ha sido registrada codigo: ${data.UpsertedID}`, 3000)
          this.LimpiarForm()
        }, (error) => {
          this.utilservice.AlertMini('top-end', 'error', 'Error al Guardadar los Datos', 3000)
          // console.log(error)
        }
      )

    }
  }

  EditarDispositivo() {
    this.submitted = true;
    if (this.loginForm.invalid) {
      return;
    } else {
      var obj = {
        "coleccion": "sys-conection",
        "objeto": this.loginForm.value,
        "donde": `{\"id\":\"${this.loginForm.value.id}\"}`,
        "driver": "MGDBA",
        "upsert": true
      }
      this.rowData.push(this.ListaApis)
      this.apiService.ExecColeccion(obj).subscribe(
        (data) => {
          this.ListaApis = []
          this.CargarLista()
          this.modalService.dismissAll('Close')
          this.utilservice.AlertMini('top-end', 'success', `Tu (Comunicacion) ha sido actualizada`, 3000)
          this.LimpiarForm()
        }, (error) => {
          this.utilservice.AlertMini('top-end', 'error', 'Error al Guardadar los Datos', 3000)
          // console.log(error)
        }
      )

    }
  }

}
