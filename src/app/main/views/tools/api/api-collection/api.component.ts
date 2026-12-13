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
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { CoreDirectivesModule } from '@core/directives/directives';
import { CorePipesModule } from '@core/pipes/pipes.module';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { NgxDatatableModule } from '@swimlane/ngx-datatable';
import { NgSelectModule } from '@ng-select/ng-select';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';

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

  exportarPDF(): void {
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.width;
    const pageHeight = doc.internal.pageSize.height;

    // ==========================================
    // PÁGINA 1: PORTADA Y GUÍA
    // ==========================================

    // Título Principal - Azul Pastel Premium
    doc.setFontSize(24);
    doc.setTextColor(100, 181, 246); // Blue 300
    doc.setFont('helvetica', 'bold');
    doc.text('CATÁLOGO TÉCNICO DE APIS', pageWidth / 2, 60, { align: 'center' });

    // Línea Decorativa
    doc.setDrawColor(224, 224, 224);
    doc.setLineWidth(0.5);
    doc.line(40, 65, pageWidth - 40, 65);

    // Subtítulo
    doc.setFontSize(14);
    doc.setTextColor(97, 97, 97);
    doc.text(`INFRAESTRUCTURA: ${this.driversAPP || 'SRE CORE'}`, pageWidth / 2, 75, { align: 'center' });

    // Detalles Centrados
    doc.setFontSize(11);
    doc.setTextColor(117, 117, 117);
    // Asumiendo que `this.urlControl` decodificado (o la parte de app) nos da el nombre de la app,
    // o hardcodeamos 'Aplicación Core' como fallback elegante
    doc.text(`Driver Principal: ${this.rowData.length > 0 ? (this.rowData[0].driver || 'MGDBA') : 'MGDBA'}`, pageWidth / 2, 83, { align: 'center' });

    // --- Sección: Guía de Arquitectura ---
    doc.setDrawColor(100, 181, 246);
    doc.setLineWidth(0.1);
    doc.setFillColor(248, 249, 252);
    doc.roundedRect(20, 93, pageWidth - 40, 75, 2, 2, 'FD');

    doc.setFontSize(11);
    doc.setTextColor(33, 150, 243);
    doc.setFont('helvetica', 'bold');
    doc.text('ESTÁNDAR DE INTEGRACIÓN SRE', 25, 103);

    doc.setFontSize(9);
    doc.setTextColor(33, 37, 41);
    doc.setFont('helvetica', 'normal');
    doc.text('Endpoint Rest API:', 25, 113);
    doc.setFont('courier', 'bold');
    doc.text('/v1/api/crud:{hash_control}', 60, 113);

    doc.setFont('helvetica', 'normal');
    doc.text('Endpoint Stream API:', 25, 120);
    doc.setFont('courier', 'bold');
    doc.text('/v1/api/crudstream:{hash_control}', 60, 120);

    doc.setFont('helvetica', 'normal');
    doc.text('Estructura de Objeto JSON (xAPI):', 25, 130);

    const codeSnippet = [
      'let xAPI = {',
      '  funcion: "NOMBRE_DE_LA_FUNCION",',
      '  parametros: "VALORES_QUERY_PATH",',
      '  valores: { ...PAYLOAD_JSON... }',
      '}'
    ];
    doc.setFont('courier', 'normal');
    doc.setTextColor(80, 80, 80);
    codeSnippet.forEach((line, index) => {
      doc.text(line, 35, 138 + (index * 5));
    });

    // --- Sección: Normas y Referencias ---
    doc.setFontSize(10);
    doc.setTextColor(158, 158, 158);
    doc.setFont('helvetica', 'italic');
    doc.text('Referencias Normativas e ISO:', 20, 182);

    doc.setFontSize(9);
    doc.setTextColor(189, 189, 189);
    doc.setFont('helvetica', 'normal');
    const isoText = [
      '• ISO/IEC 27001: Gestión de la Seguridad de la Información en Endpoints.',
      '• ISO/IEC 25010: Calidad de Software y Mantenibilidad de Arquitecturas Orientadas a Servicios.',
      '• Cumplimiento con el estándar de cifrado y transporte seguro de Sandra Server.'
    ];
    isoText.forEach((line, index) => {
      doc.text(line, 25, 192 + (index * 6));
    });

    // Pie de página Portada
    doc.setFontSize(8);
    doc.setTextColor(200);
    doc.text('CONFIDENCIAL - USO INTERNO EXCLUSIVO', pageWidth / 2, pageHeight - 15, { align: 'center' });
    doc.text(`Generado el: ${new Date().toLocaleString()}`, pageWidth / 2, pageHeight - 10, { align: 'center' });


    // ==========================================
    // PÁGINA 2+: TABLA DETALLADA
    // ==========================================
    doc.addPage();

    doc.setFontSize(14);
    doc.setTextColor(100, 181, 246);
    doc.setFont('helvetica', 'bold');
    doc.text('Inventario de Endpoints (API Collection)', 14, 20);

    const tableData = this.rowData.map(row => [
      row.funcion.toUpperCase(),
      row.metodo || 'N/A',
      row.accion ? 'SEGURO' : 'BAJA', // WAF Status
      row.version || '0.0.1',
      row.cache == 1 ? 'SI' : 'NO',
      row.prioridad == '0' ? 'BAJA' : row.prioridad == '1' ? 'MEDIA' : 'ALTA',
      row.estatus ? 1 : 0
    ]);

    autoTable(doc, {
      startY: 25,
      head: [['FUNCIÓN / ENDPOINT', 'MÉTODO', 'WAF', 'VER', 'CACHE', 'PRIORIDAD', 'ESTATUS']],
      body: tableData,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 3,
        valign: 'middle',
        lineColor: [238, 238, 238],
        lineWidth: 0.1,
        textColor: [97, 97, 97]
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [100, 181, 246],
        fontStyle: 'bold',
        halign: 'left',
        lineWidth: 0
      },
      columnStyles: {
        0: { fontStyle: 'bold', textColor: [33, 37, 41] },
        2: { cellWidth: 20, halign: 'center' }, // WAF Column
        6: { cellWidth: 20, halign: 'center' }  // Estatus Column
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          // Alternancia suave (Zebra pastel)
          if (data.row.index % 2 === 0) {
            data.cell.styles.fillColor = [252, 253, 255];
          }
          
          // Estilo badge para WAF
          if (data.column.index === 2) {
            const isSecure = data.cell.raw === 'SEGURO';
            data.cell.styles.fontStyle = 'bold';
            data.cell.styles.textColor = isSecure ? [76, 175, 80] : [244, 67, 54] // Green or Red
          }

          // Limpiar texto de estatus para dibujar el check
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
            doc.setFillColor(165, 214, 167); // Green Pastel
            doc.setDrawColor(165, 214, 167);
            doc.roundedRect(cx, cy, dim, dim, 0.8, 0.8, 'FD');
            doc.setDrawColor(255, 255, 255);
            doc.setLineWidth(0.4);
            doc.line(cx + 0.8, cy + 1.8, cx + 1.5, cy + 2.5);
            doc.line(cx + 1.5, cy + 2.5, cx + 2.8, cy + 1);
          } else {
            doc.setDrawColor(224, 224, 224);
            doc.setFillColor(250, 250, 250);
            doc.roundedRect(cx, cy, dim, dim, 0.8, 0.8, 'FD');
          }
        }
      }
    });

    // Paginación
    const pageCount = doc.getNumberOfPages();
    for (let i = 2; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(200);
      doc.text(`${i} / ${pageCount}`, pageWidth - 14, pageHeight - 10, { align: 'right' });
    }

    const fileName = `Catalogo_API_${this.driversAPP || 'SRE'}.pdf`.replace(/ /g, '_');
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
      usuario: environment.Hash,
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
