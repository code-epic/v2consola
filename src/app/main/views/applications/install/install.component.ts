import { Component, OnInit, AfterViewInit, OnDestroy, ViewEncapsulation, ViewChild, TemplateRef, ChangeDetectorRef } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Subject, forkJoin, of } from 'rxjs';
import { takeUntil, catchError } from 'rxjs/operators';

import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ApiService, IAPICore, ProcesoBackupInfo, ArchivoBackupInfo, AppTokenRecord, AppTokenRequest } from '@services/apicore/api.service';
import { NgbModal, NgbModalConfig, ModalDismissReasons, NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { SSB_IAplicacion } from '@services/applications/install.service';
import Stepper from 'bs-stepper';
import { NgSelectConfig, NgSelectModule } from '@ng-select/ng-select';
import { ComunicacionesService } from '@services/comunicaciones/comunicaciones.service';
import { UtilService } from '@services/util/util.service';
import { environment } from 'environments/environment';
import { UntypedFormBuilder, UntypedFormGroup } from '@angular/forms';
import { FileService } from '@services/apicore/file.service';
import { MensajeService } from '@services/util/mensaje.service';
import { LoginService } from '@services/seguridad/login.service';
import { DominioService } from '@services/seguridad/dominio.service';
import Swal from 'sweetalert2';
import { CoreCommonModule } from '@core/common.module';
import { CoreDirectivesModule } from '@core/directives/directives';
import { CorePipesModule } from '@core/pipes/pipes.module';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';

@Component({
    selector: 'app-install',
    templateUrl: './install.component.html',
    styleUrls: ['./install.component.scss'],
    encapsulation: ViewEncapsulation.None,
    standalone: true,
    imports: [
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    NgbModule,
    NgSelectModule,
    CoreCommonModule,
    CoreDirectivesModule,
    CorePipesModule,
    ContentHeaderComponent
]
})

export class InstallComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('ModalGenerateJwt') modalGenerateJwtTpl!: TemplateRef<any>;
  @ViewChild('ModalJwtPreview') modalJwtPreviewTpl!: TemplateRef<any>;

  private _unsubscribeAll = new Subject<void>();
  private _backupTimer: any = null;
  public isRestoring: boolean = false;
  public restoreProgress: number = 0;
  public operationMode: 'idle' | 'backup' | 'restore' = 'idle';
  public backupPhase: 'idle' | 'connecting' | 'dumping' | 'packaging' | 'completed' = 'idle';
  public backupBytesText: string = '0 KB';
  public backupSpeedText: string = 'Canal cifrado listo';
  public backupStatusLabel: string = 'Inicializando motor de respaldo Sandra...';
  public backupElapsedSeconds: number = 0;
  public backupFileName: string = '';

  hosts = [];
  public isLoadingApp: boolean = false;
  public isConsultingApp: boolean = false;
  public selectedAppInfo: any = null;
  public contentHeader: object;

  nombreapp: string = '';
  dataApp: any[] = [];

  public iApp: SSB_IAplicacion = {
    identificador: 0,
    basedatos: undefined,
    lenguaje: undefined,
    nombre: '',
    observacion: '',
    clave: '',
    puntoMontaje: '',
    origen: undefined,
    repositorio: '',
    sistema: undefined,
    tipo: undefined,
    usuario: '',
    creador: '',
    version: '0.0.1',
    llave: '',
    estatus: 0,
    fecha: '',
    proyecto: '',
    rama: ''
  };

  // Reactive Form Controls
  public step1Submitted: boolean = false;
  public nameAppCtrl = new FormControl<any>(null, Validators.required);
  public iAppNombreCtrl = new FormControl('', Validators.required);
  public iAppLlaveCtrl = new FormControl({ value: '', disabled: true });
  public iAppEstatusCtrl = new FormControl<number>(0);
  public iAppProyectoCtrl = new FormControl('', Validators.required)
  public iAppRamaCtrl = new FormControl('', Validators.required)
  public iAppTipoCtrl = new FormControl<any>(null, [Validators.required])
  public iAppOrigenCtrl = new FormControl('', Validators.required)
  public iAppSistemaCtrl = new FormControl('', Validators.required)
  public iAppRepositorioCtrl = new FormControl('', Validators.required)
  public iAppUsuarioCtrl = new FormControl('', Validators.required)
  public iAppClaveCtrl = new FormControl('')
  public iAppPuntoMontajeCtrl = new FormControl('')
  public iAppBasedatosCtrl = new FormControl('', Validators.required)
  public iAppVersionCtrl = new FormControl('', Validators.required)
  public iAppLenguajeCtrl = new FormControl('', Validators.required)
  public iAppObservacionCtrl = new FormControl('', Validators.required)
  public driverCtrl = new FormControl('', Validators.required)

  public xAPI: IAPICore = {
    id: '',
    funcion: '',
    relacional: false,
    concurrencia: false,
    retorna: false,
    migrar: false,
    parametros: '',
    modulo: '',
    valores: null,
    logs: false,
    cache: 0,
    estatus: false
  };

  public tipos = [
    { id: "1", descripcion: 'PRE-INSTALADA' },
    { id: "2", descripcion: 'INSTALAR' },
    { id: "3", descripcion: 'REPOSITORIO' },
  ]

  public estatusAplicacionOptions = [
    { id: 0, descripcion: 'PENDIENTE' },
    { id: 1, descripcion: 'CLONADO / PROCESADO' },
  ];

  public sistemasOperativos = [
    { id: "WINNDOWS", descripcion: 'WINDOWS' },
    { id: "LINUX", descripcion: 'LINUX' },
    { id: "MACOS", descripcion: 'MACOS' },
  ]

  public basesDatos = [
    { id: "POSTGRES", descripcion: 'POSTGRESQL', motor: 'Relational SQL', icon: 'assets/images/icons/db/postgres.svg', matteClass: 'db-matte-postgres' },
    { id: "MYSQL", descripcion: 'MYSQL', motor: 'Relational SQL', icon: 'assets/images/icons/db/mysql.svg', matteClass: 'db-matte-mysql' },
    { id: "MARIADB", descripcion: 'MARIADB', motor: 'Relational SQL', icon: 'assets/images/icons/db/mariadb.svg', matteClass: 'db-matte-mariadb' },
    { id: "MONGODB", descripcion: 'MONGODB', motor: 'NoSQL Document', icon: 'assets/images/icons/db/mongodb.svg', matteClass: 'db-matte-mongodb' },
    { id: "COUCHDB", descripcion: 'COUCHDB', motor: 'NoSQL Document', icon: 'assets/images/icons/db/couchdb.svg', matteClass: 'db-matte-couchdb' },
    { id: "RETHINKDB", descripcion: 'RETHINKDB', motor: 'NoSQL Realtime', icon: 'assets/images/icons/db/rethinkdb.svg', matteClass: 'db-matte-rethinkdb' },
    { id: "SQLSERVER", descripcion: 'SQL SERVER', motor: 'Enterprise SQL', icon: 'assets/images/icons/db/sqlserver.svg', matteClass: 'db-matte-sqlserver' },
    { id: "ORACLE", descripcion: 'ORACLE', motor: 'Enterprise SQL', icon: 'assets/images/icons/db/database.svg', matteClass: 'db-matte-neutral' },
    { id: "SYBASE", descripcion: 'SYBASE', motor: 'Enterprise SQL', icon: 'assets/images/icons/db/database.svg', matteClass: 'db-matte-neutral' },
    { id: "INFORMIX", descripcion: 'INFORMIX', motor: 'Enterprise SQL', icon: 'assets/images/icons/db/database.svg', matteClass: 'db-matte-neutral' },
    { id: "FIREBASE", descripcion: 'FIREBASE', motor: 'Cloud NoSQL', icon: 'assets/images/icons/db/database.svg', matteClass: 'db-matte-neutral' },
  ]

  public lenguaje = [
    { id: "PHP", descripcion: 'PHP' },
    { id: "J2EE", descripcion: 'JAVA J2EE' },
    { id: "HCJS", descripcion: 'HTML / CSS3 / JAVASCRIPT' },
    { id: "TSC", descripcion: 'ANGULAR' },
    { id: "VBA", descripcion: 'VISUAL BASIC' },
    { id: "VBN", descripcion: 'VISUAL STUDIO .NET' },
    { id: "GO", descripcion: 'GOLANG' },
    { id: "PYC", descripcion: 'PYTHON' },
    { id: "C++", descripcion: 'C++' },
    { id: "C", descripcion: 'C' },
  ]

  public showAppA: boolean = true
  public showAppB: boolean = false


  public nameApp = undefined

  public showInput: boolean = false

  public passwordTextType: boolean = false;

  private horizontalWizardStepper: Stepper;
  public driver: any = undefined
  public drivers = []
  public host = ''
  public descripcion = ''
  public identificador = ''
  public estatus: any = null
  public app_relacionada: any = null

  public showBaseDatos = false
  public showPuente = false
  public lbd = 'Base de Datos'
  public status = [
    { id: true, name: 'ACTIVO' },
    { id: false, name: 'INACTIVO' },
  ]


  public ListaConexiones = []
  public loginForm: UntypedFormGroup;
  public submitted = false;
  public ListaAplicaciones = []

  // Propiedades para el manejo del archivo
  public selectedFile: File | null = null;
  public fileSize: string = '';
  public isUploading: boolean = false;
  public uploadProgress: number = 0;
  public isDragOver: boolean = false;

  public hash = ''
  public archivos = []
  public bDescarga = true
  public bRestaurar = true

  // Listado de respaldos y procesos (GET /v1/api/db/backups)
  public backupDirectorio: string = '';
  public backupProcesos: ProcesoBackupInfo[] = [];
  public backupDescargas: ArchivoBackupInfo[] = [];
  public isLoadingBackups: boolean = false;
  public showAllBackups: boolean = false;

  // Gestión de Tokens JWT por Aplicación / Sistema (apptoken/*)
  public appTokens: AppTokenRecord[] = [];
  public isLoadingAppTokens: boolean = false;
  public isGeneratingJwt: boolean = false;
  private generatedJwtCache: Record<string, string> = {};

  // Estado limpio de los modales Angular de JWT (sin HTML inline en .ts)
  public jwtFormSistema: string = '';
  public jwtFormAplicacionId: string = '';
  public jwtFormLoginCtrl = new FormControl('');
  public jwtFormOrigenCtrl = new FormControl('');
  public jwtFormDominioCtrl = new FormControl('');
  public jwtPreviewState: {
    raw: string;
    login: string;
    sistema: string;
    hasThreeParts: boolean;
    headerSeg: string;
    payloadSeg: string;
    sigSeg: string;
    headerJsonRaw: string;
    payloadJsonRaw: string;
    headerJsonHtml: SafeHtml;
    payloadJsonHtml: SafeHtml;
  } | null = null;

  constructor(
    private apiService: ApiService,
    private fileService: FileService,
    private modalService: NgbModal,
    private config: NgSelectConfig,
    private utilservice: UtilService,
    private comunicacionesService: ComunicacionesService,
    private mensajeService: MensajeService,
    private cdr: ChangeDetectorRef,
    private sanitizer: DomSanitizer,
    private loginService: LoginService,
    public dominioService: DominioService
  ) { }

  public canWriteAppDominio(appOrId: any): boolean {
    if (!appOrId) return this.dominioService.canWriteAny();
    return this.dominioService.canWriteApp(appOrId);
  }

  ngOnInit(): void {
    this.contentHeader = {
      headerTitle: 'Aplicaciones',
      actionButton: true,
      breadcrumb: {
        type: '',
        links: [
          {
            name: 'Principal',
            isLink: true,
            link: '/'
          },
          {
            name: "Aplicaciones",
            isLink: false,
          },
          {
            name: 'Registrar',
            isLink: false
          }
        ]
      }
    };

    this.initStepperSafely();
    this.ListarHostname();
    this.CargarListaConexiones();
    this.lstAplicaciones();
    this.cargarBackupsDisponibles();
    this.cargarTokensAplicacion();

    this.mensajeService.progreso$
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe((prog) => {
        if (!prog || (this.bDescarga && !this.isRestoring)) return;

        if (prog.from === 'exec-pipe') {
          if (prog.message?.error) {
            this.finalizarCicloRespaldo(false);
            return;
          }

          if (prog.type === 'progress' && !this.bDescarga) {
            const bytes = Number(prog.message?.bytes || 0);
            const speed = Number(prog.message?.speed || 0);
            if (bytes > 0) {
              this.backupPhase = 'dumping';
              this.backupBytesText = this.formatBytes(bytes);
              this.backupSpeedText = speed > 0 ? `${this.formatBytes(speed)}/s` : 'Extrayendo bloques...';
              this.backupStatusLabel = 'Extrayendo esquema y bloques de datos...';
            } else {
              this.backupPhase = 'connecting';
              this.backupStatusLabel = 'Conectando y preparando volcado seguro...';
            }
            this.cdr.detectChanges();
          } else if (prog.type === 'dump_finished' && !this.bDescarga) {
            this.backupPhase = 'packaging';
            this.backupFileName = prog.message?.file || '';
            this.backupStatusLabel = 'Empaquetando respaldo y sincronizando descarga única...';
            this.cdr.detectChanges();
          } else if (prog.type === 'restore' && this.isRestoring) {
            const pct = this.formatPercentage(prog.message?.percentage ?? 0);
            this.restoreProgress = pct;
            this.backupPhase = 'packaging';
            this.backupBytesText = `${pct}% restaurado`;
            this.backupSpeedText = 'Inyectando bloques SQL';
            this.backupStatusLabel = pct > 0
              ? `Inyectando estructura y registros en el motor (${pct}%)...`
              : 'Ejecutando restauración transaccional en el motor...';
            this.cdr.detectChanges();
          } else if (prog.type === 'restore_finished' && this.isRestoring) {
            this.restoreProgress = 100;
            this.backupPhase = 'completed';
            this.backupBytesText = '100% completado';
            this.backupSpeedText = 'Base sincronizada';
            this.backupStatusLabel = 'Restauración de base de datos completada con éxito';
            this.cdr.detectChanges();
          }
        }
      });

    this.mensajeService.finalizacion$
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (fx) => {
          if ((!this.bDescarga || this.isRestoring) && fx?.estatus) {
            this.backupPhase = 'completed';
            this.backupStatusLabel = this.isRestoring
              ? 'Base de datos restaurada y sincronizada correctamente'
              : 'Respaldo verificado y descargado correctamente';
            this.cdr.detectChanges();
            setTimeout(() => {
              this.finalizarCicloRespaldo(true);
            }, 850);
          } else if (fx?.estatus !== undefined) {
            this.bDescarga = fx.estatus;
            this.cdr.detectChanges();
          }
        },
        error: (error) => {
          console.log(error);
        }
      });
  }

  ngAfterViewInit(): void {
    this.initStepperSafely();
  }

  private initStepperSafely(): void {
    if (this.horizontalWizardStepper) {
      return;
    }
    const stepperEl = document.querySelector('#stepper1');
    if (stepperEl) {
      try {
        this.horizontalWizardStepper = new Stepper(stepperEl, { linear: true });
      } catch (e) {
        console.warn('[InstallComponent] No se pudo inicializar bs-stepper:', e);
      }
    }
  }

  ngOnDestroy(): void {
    this.detenerTimerRespaldo();
    this._unsubscribeAll.next();
    this._unsubscribeAll.complete();
  }

  private iniciarTimerRespaldo(): void {
    this.detenerTimerRespaldo();
    this.backupElapsedSeconds = 0;
    this._backupTimer = setInterval(() => {
      this.backupElapsedSeconds++;
      this.cdr.detectChanges();
    }, 1000);
  }

  private detenerTimerRespaldo(): void {
    if (this._backupTimer) {
      clearInterval(this._backupTimer);
      this._backupTimer = null;
    }
  }

  private finalizarCicloRespaldo(exito: boolean): void {
    const wasRestore = this.isRestoring || this.operationMode === 'restore';
    this.detenerTimerRespaldo();
    this.bDescarga = true;
    this.isRestoring = false;
    this.restoreProgress = 0;
    this.operationMode = 'idle';
    this.backupPhase = 'idle';
    this.cargarBackupsDisponibles();
    if (exito) {
      const msg = wasRestore
        ? 'Ciclo de restauración de base de datos completado con éxito'
        : 'Ciclo de respaldo y descarga completado con éxito';
      this.utilservice.AlertMini('top-end', 'success', msg, 3000);
    }
    this.cdr.detectChanges();
  }

  public cargarBackupsDisponibles(): void {
    this.isLoadingBackups = true;
    this.apiService.GetDbBackups().subscribe({
      next: (res) => {
        this.isLoadingBackups = false;
        this.backupDirectorio = res?.directorio || '';
        this.backupProcesos = Array.isArray(res?.procesos) ? res.procesos : [];
        this.backupDescargas = Array.isArray(res?.descargas) ? res.descargas : [];
        this.cdr.detectChanges();
      },
      error: () => {
        this.isLoadingBackups = false;
        this.cdr.detectChanges();
      }
    });
  }

  public get backupDescargasDriver(): ArchivoBackupInfo[] {
    if (!this.isDriverSelected() || !Array.isArray(this.backupDescargas) || this.backupDescargas.length === 0) {
      return [];
    }
    const d = this.driver || this.driverCtrl.value;
    const dbName = String(d?.basedatos || '').trim().toLowerCase();
    if (!dbName || dbName === 'n/a') {
      return [];
    }
    return this.backupDescargas.filter((item) => {
      const nombre = String(item?.nombre || '').toLowerCase();
      return nombre.startsWith(dbName + '_');
    });
  }

  public get backupDescargasFiltradas(): ArchivoBackupInfo[] {
    const list = this.backupDescargasDriver;
    if (this.showAllBackups) {
      return list;
    }
    return list.slice(0, 8);
  }

  public descargarArchivoRespaldo(archivo: ArchivoBackupInfo | string): void {
    const fileName = typeof archivo === 'string' ? archivo : archivo?.nombre;
    if (!fileName) return;
    this.apiService.DwsCdn(
      'bck-export/' + fileName,
      'application/zip',
      fileName,
      () => {
        this.utilservice.AlertMini('top-end', 'success', `Descargando ${fileName}`, 2500);
      }
    );
  }

  public confirmarEliminarRespaldo(archivo: ArchivoBackupInfo): void {
    const fileName = archivo?.nombre;
    if (!fileName) return;

    Swal.fire({
      title: '¿Eliminar respaldo?',
      html: `¿Está seguro de que desea eliminar permanentemente el archivo <code>${fileName}</code>?`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-danger',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((result) => {
      if (!result.isConfirmed) return;

      this.apiService.DeleteDbBackup(fileName).subscribe({
        next: (res: any) => {
          if (Array.isArray(res?.descargas)) {
            this.backupDescargas = res.descargas;
          } else {
            this.backupDescargas = this.backupDescargas.filter((x) => x.nombre !== fileName);
          }
          this.utilservice.AlertMini('top-end', 'success', `Respaldo ${fileName} eliminado`, 2500);
          this.cdr.detectChanges();
        },
        error: () => {
          // Respaldo mediante POST /v1/api/db/backups con {"archivo": fileName}
          this.apiService.DeleteDbBackupsBatch({ archivo: fileName }).subscribe({
            next: (resBatch: any) => {
              if (Array.isArray(resBatch?.descargas)) {
                this.backupDescargas = resBatch.descargas;
              } else {
                this.backupDescargas = this.backupDescargas.filter((x) => x.nombre !== fileName);
              }
              this.utilservice.AlertMini('top-end', 'success', `Respaldo ${fileName} eliminado`, 2500);
              this.cdr.detectChanges();
            },
            error: (err) => {
              const msg =
                err?.error?.msj ||
                err?.error?.message ||
                (typeof err?.error === 'string' ? err.error : '') ||
                'No se pudo eliminar el archivo de respaldo en el servidor.';
              this.utilservice.AlertMini('top-end', 'error', msg, 4000);
            }
          });
        }
      });
    });
  }

  public confirmarLimpiarRespaldosDriver(): void {
    const lista = this.backupDescargasDriver;
    if (!lista || lista.length === 0) return;

    const d = this.driver || this.driverCtrl.value;
    const dbName = d?.basedatos || 'este driver';
    const nombres = lista.map((item) => item.nombre);

    Swal.fire({
      title: '¿Limpiar respaldos del driver?',
      html: `Se eliminarán permanentemente los <strong>${nombres.length}</strong> archivo(s) de respaldo asociados a <code>${dbName}</code>.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: `Sí, eliminar (${nombres.length})`,
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-danger',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((result) => {
      if (!result.isConfirmed) return;

      this.apiService.DeleteDbBackupsBatch({ archivos: nombres }).subscribe({
        next: (res: any) => {
          if (Array.isArray(res?.descargas)) {
            this.backupDescargas = res.descargas;
          } else {
            const setEliminados = new Set(nombres);
            this.backupDescargas = this.backupDescargas.filter((x) => !setEliminados.has(x.nombre));
          }
          this.utilservice.AlertMini('top-end', 'success', `Se eliminaron ${nombres.length} respaldo(s) de ${dbName}`, 3000);
          this.cdr.detectChanges();
        },
        error: (err) => {
          const msg =
            err?.error?.msj ||
            err?.error?.message ||
            (typeof err?.error === 'string' ? err.error : '') ||
            'No se pudieron eliminar los respaldos seleccionados.';
          this.utilservice.AlertMini('top-end', 'error', msg, 4000);
        }
      });
    });
  }

  async ListarHostname() {
    const repoHosts = [
      { id: 'REPOSITORIO', host: 'github.com', descripcion: '@GITHUB' },
      { id: 'REPOSITORIO', host: 'gitlab.com', descripcion: '@GITLAB' },
      { id: 'REPOSITORIO', host: 'code-epic.io', descripcion: '@GITEA' }
    ];

    this.comunicacionesService.Listar().subscribe({
      next: (data) => {
        this.hosts = [...(Array.isArray(data) ? data : []), ...repoHosts];
        this.cdr.detectChanges();
      },
      error: () => {
        // Respaldo mediante ApiService (_SYS_LstComunicaciones, igual que networks/communications)
        const xAPI: IAPICore = {
          funcion: '_SYS_LstComunicaciones',
          parametros: '',
          valores: {},
        };
        this.apiService.Ejecutar(xAPI).subscribe({
          next: (fallbackData: any) => {
            const list = Array.isArray(fallbackData)
              ? fallbackData
              : Array.isArray(fallbackData?.Cuerpo)
                ? fallbackData.Cuerpo
                : [];
            this.hosts = [...list, ...repoHosts];
            this.cdr.detectChanges();
          },
          error: (err) => {
            console.error('Error listando hosts/comunicaciones:', err);
            this.hosts = [...repoHosts];
            this.cdr.detectChanges();
          }
        });
      }
    });
  }

  // convenience getter for easy access to form fields
  get f() {
    return this.loginForm.controls;
  }


  public mongoDrivers: any[] = [];

  public isSelectedDriverMongo(): boolean {
    const d = this.driver || this.driverCtrl.value;
    if (!d) return false;
    return this.isMongoDriver(d);
  }

  /**
   * Registra o sincroniza el driver principal MGDBA en la colección general `sys-drivers` de Sandra
   * para que `cargarDatosDeConexion("MGDBA")` en el backend Go lo encuentre igual que MySQL y Postgres.
   */
  private asegurarMgdbaEnColeccionSistema(appName: string, existingDoc?: any): any {
    const principalMongoId = environment.driver?.PRINCIPAL || 'MGDBA';
    const dbName = existingDoc?.basedatos || environment.driver?.DATA_BASE || environment.BD || 'code-epic';
    const targetAppName = appName || environment.ID || 'sandra.app.consola';

    const payload = {
      id: principalMongoId,
      driver: 'mongodb',
      basedatos: dbName,
      host: existingDoc?.host || 'localhost',
      puerto: existingDoc?.puerto ? String(existingDoc.puerto) : '27017',
      usuario: existingDoc?.usuario || '',
      clave: existingDoc?.clave || '',
      url: existingDoc?.url || '',
      protocolo: existingDoc?.protocolo || 'mongodb',
      descripcion: existingDoc?.descripcion || 'Sandra Server MongoDB (Consola)',
      aplicacion: existingDoc?.aplicacion || targetAppName,
      estatus: existingDoc?.estatus !== undefined ? existingDoc.estatus : true,
    };

    const needsPersist =
      !existingDoc ||
      String(existingDoc.driver || '').toLowerCase() !== 'mongodb' ||
      !existingDoc.basedatos ||
      !existingDoc.aplicacion;

    if (needsPersist) {
      const obj = {
        coleccion: environment.colecciones.SYS_DRIVERS,
        objeto: payload,
        donde: JSON.stringify({ id: principalMongoId }),
        driver: principalMongoId,
        upsert: true,
      };
      this.apiService.ExecColeccion(obj).subscribe({
        next: () => {
          console.info('[InstallComponent] Driver MGDBA sincronizado en colección sys-drivers:', payload);
        },
        error: (err) => {
          console.warn('[InstallComponent] No se pudo sincronizar MGDBA en sys-drivers:', err);
        },
      });
    }

    return payload;
  }

  private isMongoDriver(item: any): boolean {
    const raw = `${item?.driver || ''} ${item?.id || ''} ${item?.descripcion || ''}`.toLowerCase();
    return raw.includes('mongo') || String(item?.id || '').toUpperCase() === 'MGDBA';
  }

  private normalizeDriverEntry(e: any, groupLabel: string): any {
    const driverType = String(e?.driver || (String(e?.id || '').toUpperCase() === 'MGDBA' ? 'mongodb' : '')).trim();
    const descripcion = String(e?.descripcion || e?.name || e?.id || 'Conexión').trim();
    const basedatos = String(e?.basedatos || (driverType.toLowerCase().includes('mongo') ? 'sandra' : 'N/A')).trim();
    return {
      ...e,
      driver: driverType || 'database',
      descripcion,
      basedatos,
      groupLabel,
      name: `${this.seleccionarTipoDriver(driverType)}: ${descripcion} (${basedatos})`,
    };
  }

  CargarDrivers() {
    const reqAppDrivers: IAPICore = {
      funcion: environment.functions.LISTAR_DRIVERS_APLICACION,
      parametros: this.iApp.nombre || '',
      valores: {},
    };
    const reqAllDrivers: IAPICore = {
      funcion: environment.functions.LISTAR_DRIVERS,
      parametros: '',
      valores: {},
    };

    const allDrivers$ =
      Array.isArray(this.ListaConexiones) && this.ListaConexiones.length > 0
        ? of(this.ListaConexiones)
        : this.apiService.Ejecutar(reqAllDrivers).pipe(catchError(() => of([])));

    forkJoin({
      appDrivers: this.apiService.Ejecutar(reqAppDrivers).pipe(catchError(() => of([]))),
      allDrivers: allDrivers$,
    }).subscribe({
      next: ({ appDrivers, allDrivers }) => {
        const appList = Array.isArray(appDrivers)
          ? appDrivers
          : Array.isArray(appDrivers?.Cuerpo)
            ? appDrivers.Cuerpo
            : [];
        const globalList = Array.isArray(allDrivers)
          ? allDrivers
          : Array.isArray(allDrivers?.Cuerpo)
            ? allDrivers.Cuerpo
            : [];

        const byId = new Map<string, any>();
        const targetApp = String(this.iApp?.nombre || '').trim().toLowerCase();
        const consoleAppId = String(environment.ID || 'sandra.app.consola').trim().toLowerCase();
        const isConsoleApp =
          !!targetApp &&
          (targetApp === consoleAppId ||
            targetApp === 'consola' ||
            targetApp === 'v2consola' ||
            targetApp.endsWith('.consola'));

        const belongsToCurrentApp = (raw: any): boolean => {
          if (!targetApp) return false;
          const appField =
            raw?.aplicacion && typeof raw.aplicacion === 'object'
              ? (raw.aplicacion.nombre ?? raw.aplicacion.name ?? raw.aplicacion.identificador ?? '')
              : (raw?.aplicacion ?? raw?.app ?? '');
          return String(appField).trim().toLowerCase() === targetApp;
        };

        // 1. Conexiones devueltas directamente por _SYS_CDrivers para la aplicación actual
        appList.forEach((raw: any) => {
          const idKey = String(raw?.id ?? '').trim();
          if (!idKey) return;
          const group = this.isMongoDriver(raw)
            ? 'Conexiones MongoDB (NoSQL)'
            : 'Conexiones de la Aplicación';
          byId.set(idKey, this.normalizeDriverEntry(raw, group));
        });

        // 2. Complementar solo con conexiones MongoDB de LESBDrivers que estén asociadas a esta aplicación
        globalList.forEach((raw: any) => {
          if (!this.isMongoDriver(raw) || !belongsToCurrentApp(raw)) return;
          const idKey = String(raw?.id ?? '').trim();
          if (!idKey || byId.has(idKey)) return;
          byId.set(idKey, this.normalizeDriverEntry(raw, 'Conexiones MongoDB (NoSQL)'));
        });

        // 3. Si la aplicación seleccionada es la Consola (sandra.app.consola / consola),
        //    asegurar que MGDBA exista en la colección `sys-drivers` de Sandra y asociarlo
        const principalMongoId = environment.driver?.PRINCIPAL || 'MGDBA';
        const globalMgdba = globalList.find(
          (d: any) => String(d?.id ?? '').trim().toUpperCase() === principalMongoId.toUpperCase(),
        );
        if (isConsoleApp) {
          const mgdbaSynced = this.asegurarMgdbaEnColeccionSistema(this.iApp.nombre, globalMgdba);
          if (!byId.has(principalMongoId)) {
            byId.set(principalMongoId, this.normalizeDriverEntry(mgdbaSynced, 'Conexiones MongoDB (NoSQL)'));
          }
        }

        // Reorganizar: primero conexiones SQL/otras de la aplicación, luego sus conexiones MongoDB
        const appGroupItems: any[] = [];
        const mongoGroupItems: any[] = [];
        byId.forEach((item) => {
          if (item.groupLabel === 'Conexiones MongoDB (NoSQL)') {
            mongoGroupItems.push(item);
          } else {
            appGroupItems.push(item);
          }
        });

        appGroupItems.sort((a, b) => String(a.descripcion).localeCompare(String(b.descripcion)));
        mongoGroupItems.sort((a, b) => String(a.descripcion).localeCompare(String(b.descripcion)));

        this.mongoDrivers = mongoGroupItems;
        this.drivers = [...appGroupItems, ...mongoGroupItems];

        // Re-sincronizar si ya había un driver seleccionado
        if (this.driver) {
          const currentId = this.driver?.id ?? this.driver;
          const found = this.drivers.find((d) => d.id === currentId);
          if (found) {
            this.driver = found;
            this.driverCtrl.setValue(found, { emitEvent: false });
          } else {
            this.driver = null;
            this.driverCtrl.setValue(null, { emitEvent: false });
          }
        } else if (this.drivers.length === 1) {
          this.onDriverChange(this.drivers[0]);
        }

        this.cdr.detectChanges();
      },
      error: (error) => {
        console.error('Error al cargar drivers:', error);
      },
    });
  }

  seleccionarTipoDriver(id: string): string {
    switch ((id || '').toLowerCase()) {
      case 'mysql6':
      case 'mysql8':
      case 'mysql':
        return 'MySQL Database';
      case 'mariadb':
        return 'MariaDB Database';
      case 'mongodb':
      case 'mongo':
        return 'MongoDB Database';
      case 'postgres96':
        return 'Postgres 9.6';
      case 'postgres13':
      case 'postgres':
        return 'Postgres 13';
      case 'sqlserver':
      case 'sqlserver17':
      case 'mssql':
        return 'SQL Server';
      case 'couchdb':
        return 'CouchDB';
      case 'rethinkdb':
        return 'RethinkDB';
      case 'oracle19c':
        return 'Oracle 19c';
      default:
        return id || 'Database Driver';
    }
  }

  onDriverChange(selected: any): void {
    this.driver = selected;
    this.driverCtrl.setValue(selected);
    this.showAllBackups = false;
    this.CambiarVisibilidadDriver(selected);
    if (this.isDriverSelected()) {
      this.cargarBackupsDisponibles();
    }
    if (this.isDriverSelected() && this.selectedFile && !this.isUploading) {
      this.bRestaurar = false;
    } else {
      this.bRestaurar = true;
    }
    this.cdr.detectChanges();
  }

  CambiarVisibilidadDriver(e?: any) {
    const d = this.driver || this.driverCtrl.value;
    const driverType = d?.driver || (typeof d === 'string' ? d : '');
    if (driverType === 'puenteurl') {
      this.showBaseDatos = false;
      this.showPuente = true;
    } else {
      this.showBaseDatos = true;
      this.showPuente = false;
    }
    if (driverType === 'oracle19c') {
      this.lbd = 'Oracle_SID';
    } else {
      this.lbd = 'Base de Datos';
    }
    if (!d) {
      this.showBaseDatos = false;
      this.showPuente = false;
    }
  }

  getDbIcon(engine: string): string {
    const d = (engine || '').toLowerCase();
    if (d.includes('mariadb')) return 'assets/images/icons/db/mariadb.svg';
    if (d.includes('mysql')) return 'assets/images/icons/db/mysql.svg';
    if (d.includes('postgres') || d.includes('pgsql')) return 'assets/images/icons/db/postgres.svg';
    if (d.includes('mongo')) return 'assets/images/icons/db/mongodb.svg';
    if (d.includes('couch')) return 'assets/images/icons/db/couchdb.svg';
    if (d.includes('rethink')) return 'assets/images/icons/db/rethinkdb.svg';
    if (d.includes('sqlserver') || d.includes('mssql')) return 'assets/images/icons/db/sqlserver.svg';
    return 'assets/images/icons/db/database.svg';
  }

  getDriverBadgeClass(driverType: string): string {
    const d = (driverType || '').toLowerCase();
    if (d.includes('mariadb')) return 'db-matte-mariadb';
    if (d.includes('mysql')) return 'db-matte-mysql';
    if (d.includes('postgres') || d.includes('pgsql')) return 'db-matte-postgres';
    if (d.includes('mongo')) return 'db-matte-mongodb';
    if (d.includes('couch')) return 'db-matte-couchdb';
    if (d.includes('rethink')) return 'db-matte-rethinkdb';
    if (d.includes('sqlserver') || d.includes('mssql')) return 'db-matte-sqlserver';
    return 'db-matte-neutral';
  }

  onSubmit() {
    alert('Submitted!!');
    return false;
  }
  // private

  togglePasswordTextType() {
    this.passwordTextType = !this.passwordTextType;
  }

  get puedeCrearNuevaAplicacion(): boolean {
    return this.loginService.tienePrivilegio('applications/install', 'nueva_aplicacion');
  }

  private isControlEmpty(ctrl: FormControl): boolean {
    const v = ctrl.value;
    if (v === null || v === undefined) return true;
    if (typeof v === 'string') return v.trim().length === 0;
    return false;
  }

  validarPaso1(): boolean {
    const controlesBase: { ctrl: FormControl; label: string }[] = [
      { ctrl: this.iAppProyectoCtrl, label: 'Nombre Proyecto' },
      { ctrl: this.iAppRamaCtrl, label: 'Nombre de la Rama' },
      { ctrl: this.iAppTipoCtrl, label: 'Tipo de instalación' },
      { ctrl: this.iAppOrigenCtrl, label: 'Servidor' },
      { ctrl: this.iAppSistemaCtrl, label: 'Sistema Operativo' },
      { ctrl: this.iAppRepositorioCtrl, label: 'Repositorio Url' },
      { ctrl: this.iAppUsuarioCtrl, label: 'Usuario' },
      { ctrl: this.iAppBasedatosCtrl, label: 'Base de Datos' },
      { ctrl: this.iAppVersionCtrl, label: 'Versión' },
      { ctrl: this.iAppLenguajeCtrl, label: 'Lenguaje' },
      { ctrl: this.iAppObservacionCtrl, label: 'Descripción' },
    ];

    const faltantes: string[] = [];

    if (this.showAppA) {
      this.nameAppCtrl.markAsTouched();
      const val = this.nameAppCtrl.value;
      if (val === null || val === undefined || val === '' || val === 'NEW') {
        this.nameAppCtrl.setErrors({ required: true });
        faltantes.push('Aplicación');
      }
    } else if (this.showAppB) {
      this.iAppNombreCtrl.markAsTouched();
      if (this.isControlEmpty(this.iAppNombreCtrl)) {
        this.iAppNombreCtrl.setErrors({ required: true });
        faltantes.push('Nombre de Nueva Aplicación');
      }
    }

    for (const item of controlesBase) {
      item.ctrl.markAsTouched();
      if (item.ctrl.invalid || this.isControlEmpty(item.ctrl)) {
        faltantes.push(item.label);
      }
    }

    if (faltantes.length > 0) {
      const resumen = faltantes.length > 3
        ? `${faltantes.slice(0, 3).join(', ')} y ${faltantes.length - 3} campo(s) más`
        : faltantes.join(', ');
      this.utilservice.AlertMini(
        'top-end',
        'warning',
        `Complete los campos requeridos antes de continuar: ${resumen}`,
        4000
      );
      this.cdr.detectChanges();
      return false;
    }

    return true;
  }

  /**
   * Horizontal Wizard Stepper Next
   *
   * @param data
   */
  horizontalWizardStepperNext(data) {
    this.step1Submitted = true;
    if (!this.validarPaso1()) {
      return;
    }
    if (this.showAppB && !this.puedeCrearNuevaAplicacion) {
      this.utilservice.AlertMini(
        'top-end',
        'warning',
        'No posee privilegio "nueva_aplicacion" para registrar nuevas aplicaciones',
        3500
      );
      return;
    }
    this.guardarAplicacion();
    this.CargarDrivers();
    this.horizontalWizardStepper.next();
  }
  /**
   * Horizontal Wizard Stepper Previous
   */
  horizontalWizardStepperPrevious() {
    this.horizontalWizardStepper.previous();
  }


  async guardarAplicacion() {
    this.syncAppFromFormControls();
    this.iApp.estatus = this.normalizeEstatus(this.iApp.estatus);
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.INSERTAR_APLICACION;
   
    this.iApp.llave = this.iApp.nombre + '.sse';
    
    this.xAPI.valores = JSON.stringify(this.iApp);
    if (this.iApp.identificador != null && this.iApp.identificador !== ('NEW' as any)) {
      this.xAPI.funcion = "SSB_UAplicacion";
    }
    await this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        if (data.tipo == 1) {
          var msj = "Actualizado"
          if (this.xAPI.funcion == environment.functions.INSERTAR_APLICACION) {
            this.iApp.identificador = data.msj;
            var msj = "Agregado"
          }
          this.utilservice.AlertMini('top-end', 'success', 'Se ha ' + msj + ' el registro con éxito', 3000)
        } else {
          this.utilservice.AlertMini('top-end', 'error', 'Oops! Algo salió mal!', 3000)
        }
      },
      (error) => {
        this.utilservice.AlertMini('top-end', 'error', 'Oops! Algo salió mal!', 3000)
        console.log(error)
      }
    )
  }

  selectEventModulo(event?: any) {
    this.iApp.nombre = this.iAppNombreCtrl.value?.trim() || '';
    this.nombreapp = this.iApp.nombre;
  }

  modalFile(modal: any) {
    this.modalService.open(modal, {
      centered: true,
      size: 'lg',
      backdrop: false,
      keyboard: false,
      windowClass: 'fondo-modal',
    });
  }

  async CargarListaConexiones() {
    this.xAPI = {} as IAPICore
    this.xAPI.funcion = environment.functions.LISTAR_DRIVERS;
    this.xAPI.parametros = ''
    this.ListaConexiones = []
    await this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        this.ListaConexiones = data.map(e => {
          e.name = `(${e.driver}) - ${e.descripcion}`
          return e
        });
      },
      (error) => {
        console.log(error)
      }
    )
  }

  setModoRegistro(modo: 'existente' | 'nueva') {
    if (modo === 'nueva') {
      if (!this.puedeCrearNuevaAplicacion) {
        this.utilservice.AlertMini(
          'top-end',
          'warning',
          'No posee privilegio para registrar una nueva aplicación',
          3000
        );
        return;
      }
      this.showAppA = false;
      this.showAppB = true;
      this.step1Submitted = false;
      this.resetearFormularioNuevaApp();
    } else {
      this.showAppA = true;
      this.showAppB = false;
      this.step1Submitted = false;
    }
    this.cdr.detectChanges();
  }

  limpiarSeleccion() {
    this.resetearFormularioNuevaApp();
    this.showAppA = true;
    this.showAppB = false;
    this.cdr.detectChanges();
  }

  resetearFormularioNuevaApp() {
    this.iApp = {
      identificador: undefined,
      basedatos: undefined,
      lenguaje: undefined,
      nombre: '',
      observacion: '',
      clave: '',
      puntoMontaje: '',
      origen: undefined,
      repositorio: '',
      sistema: undefined,
      tipo: undefined,
      usuario: '',
      creador: '',
      version: '0.0.1',
      llave: '',
      estatus: 0,
      fecha: '',
      proyecto: '',
      rama: 'main'
    };
    this.selectedAppInfo = null;
    this.nameApp = undefined;
    this.nameAppCtrl.reset('');
    this.iAppNombreCtrl.reset('');
    this.iAppLlaveCtrl.setValue('');
    this.iAppEstatusCtrl.setValue(0);
    this.iAppProyectoCtrl.reset('');
    this.iAppRamaCtrl.setValue('main');
    this.iAppTipoCtrl.reset(null);
    this.iAppOrigenCtrl.reset('');
    this.iAppSistemaCtrl.reset('');
    this.iAppRepositorioCtrl.reset('');
    this.iAppUsuarioCtrl.reset('');
    this.iAppClaveCtrl.reset('');
    this.iAppPuntoMontajeCtrl.reset('');
    this.iAppBasedatosCtrl.reset('');
    this.iAppVersionCtrl.setValue('0.0.1');
    this.iAppLenguajeCtrl.reset('');
    this.iAppObservacionCtrl.reset('');
    this.showInput = false;
  }

  selectEventModuloo(e: any) {
    if (e == null || e === undefined) {
      this.limpiarSeleccion();
      return;
    }

    if (e === 'NEW' || (typeof e === 'object' && e?.identificador === 'NEW')) {
      if (!this.puedeCrearNuevaAplicacion) {
        this.nameAppCtrl.reset(null, { emitEvent: false });
        this.utilservice.AlertMini(
          'top-end',
          'warning',
          'No posee privilegio para registrar una nueva aplicación',
          3000
        );
        return;
      }
      this.setModoRegistro('nueva');
      return;
    }

    const selectedId = typeof e === 'object' ? (e.identificador ?? e.id) : e;
    this.showAppA = true;
    this.showAppB = false;
    this.iApp.identificador = selectedId;
    this.selectedAppInfo = this.dataApp.find(item => item.identificador == selectedId) || null;
    this.consultarAplicacion();
  }

  async consultarAplicacion() {
    if (this.iApp.identificador == null || this.iApp.identificador === ('NEW' as any)) return false;

    this.isConsultingApp = true;
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.CONSULTAR_APLICACION;
    this.xAPI.parametros = this.iApp.identificador.toString();
    this.xAPI.valores = '';

    await this.apiService.Ejecutar(this.xAPI).subscribe({
      next: (data) => {
        this.isConsultingApp = false;
        if (data && data.Cuerpo && data.Cuerpo.length > 0) {
          const xapp: SSB_IAplicacion = data.Cuerpo[0];
          const selectedId = this.iApp.identificador;
          this.iApp = {
            ...xapp,
            identificador: xapp.identificador ?? selectedId,
            version: xapp.version || (xapp as any).VERSION || '0.0.1',
            nombre: xapp.nombre || '',
            llave: xapp.llave || '',
            estatus: this.normalizeEstatus(xapp.estatus),
            fecha: xapp.fecha || '',
            proyecto: xapp.proyecto || '',
            rama: xapp.rama || '',
            observacion: xapp.observacion || (xapp as any).descripcion || ''
          };
          this.selectedAppInfo = this.dataApp.find(item => item.identificador == selectedId) || {
            nombre: this.iApp.nombre,
            VERSION: this.iApp.version,
            identificador: selectedId
          };
          this.syncFormControlsFromApp();
          this.CargarDrivers();
          this.cargarTokensAplicacion();
          this.cdr.detectChanges();
          this.utilservice.AlertMini('top-end', 'success', `Aplicación "${this.iApp.nombre}" cargada con éxito`, 2000);
        } else {
          this.cdr.detectChanges();
        }
      },
      error: (error) => {
        this.isConsultingApp = false;
        this.cdr.detectChanges();
        console.error('Error al consultar aplicación:', error);
        this.utilservice.AlertMini('top-end', 'error', 'No se pudo cargar la información de la aplicación', 3500);
      }
    });
  }

  CapturarSeleccion(event: any) {
    if (event == 2 || event == '2') {
      this.showInput = true;
    } else {
      this.showInput = false;
    }
  }

  async lstAplicaciones() {
    this.isLoadingApp = true;
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.LISTAR_APLICACIONES;
    this.xAPI.valores = null;
    await this.apiService.Ejecutar(this.xAPI).subscribe({
      next: (data) => {
        this.isLoadingApp = false;
        if (data && data.Cuerpo) {
          const filtradas = this.dominioService.filterByDominio(
            Array.isArray(data.Cuerpo) ? data.Cuerpo : [],
            (e: any) => e,
          );
          this.dataApp = filtradas.map((e: any) => {
            const versionStr = e.VERSION || e.version || '';
            e.identificador = e.identificador ?? e.id;
            e.name = versionStr ? `${e.nombre} | ${versionStr}` : e.nombre;
            e.disabled = !this.dominioService.canWriteApp(e);
            return e;
          });

          if (this.puedeCrearNuevaAplicacion && this.dominioService.canWriteAny()) {
            this.dataApp.push({
              identificador: 'NEW',
              nombre: '+ Registrar Nueva Aplicación',
              name: '+ Registrar Nueva Aplicación',
              isActionNew: true
            });
          }

          this.ListaAplicaciones = filtradas.map((e: any) => {
            e.name = e.nombre + ' : ' + (e.VERSION || e.version || '');
            e.disabled = !this.dominioService.canWriteApp(e);
            return e;
          });
        }
        this.cdr.detectChanges();
      },
      error: (error) => {
        this.isLoadingApp = false;
        this.cdr.detectChanges();
        console.error('Error cargando lista de aplicaciones:', error);
      }
    });
  }






  /**
   * Determina si se ha seleccionado un driver de base de datos válido.
   */
  isDriverSelected(): boolean {
    const d = this.driver || this.driverCtrl.value;
    const driverId = d?.id ?? (typeof d === 'string' ? d : undefined);
    return !!driverId && String(driverId).trim() !== '';
  }

  /**
   * Abre el selector de archivos solo si hay un driver seleccionado.
   */
  triggerFileInput(fileInput: HTMLInputElement): void {
    if (!this.isDriverSelected()) {
      this.utilservice.AlertMini('top-end', 'warning', 'Debe seleccionar un driver de base de datos antes de subir un script.', 4000);
      return;
    }
    if (!this.selectedFile) {
      fileInput.click();
    }
  }

  /**
   * Maneja la selección de un archivo desde el input.
   * @param event Evento del input file.
   */
  onFileSelected(event: any): void {
    if (!this.isDriverSelected()) {
      this.utilservice.AlertMini('top-end', 'warning', 'Debe seleccionar un driver de base de datos antes de subir un script.', 4000);
      if (event?.target) event.target.value = '';
      return;
    }
    const file: File = event.target.files?.[0];
    if (file) {
      this.handleFile(file);
    }
    if (event.target.files && event.target.files[0]) {
      this.archivos.push(event.target.files[0]);
    }
  }

  /**
   * Maneja el evento de arrastrar un archivo sobre la zona.
   * @param event DragEvent
   */
  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.isDriverSelected()) {
      this.isDragOver = false;
      return;
    }
    this.isDragOver = true;
  }

  /**
   * Maneja el evento de cuando un archivo arrastrado sale de la zona.
   * @param event DragEvent
   */
  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;
  }

  /**
   * Maneja el evento de soltar un archivo en la zona.
   * @param event DragEvent
   */
  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;

    if (!this.isDriverSelected()) {
      this.utilservice.AlertMini('top-end', 'warning', 'Debe seleccionar un driver de base de datos antes de subir un script.', 4000);
      return;
    }

    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      this.handleFile(files[0]);
    }
  }

  /**
   * Procesa y valida el archivo seleccionado o soltado.
   * @param file El archivo a procesar.
   */
  private handleFile(file: File): void {
    if (!this.isDriverSelected()) {
      this.utilservice.AlertMini('top-end', 'warning', 'Debe seleccionar un driver de base de datos antes de subir un script.', 4000);
      return;
    }

    // 1. Validar tipo de archivo (.sql, .zip, .dump, .gz, .archive, .bson, .json, .csv)
    const lowerName = file.name.toLowerCase();
    const allowedExts = ['.sql', '.zip', '.dump', '.gz', '.archive', '.bson', '.json', '.csv'];
    if (!allowedExts.some((ext) => lowerName.endsWith(ext))) {
      this.utilservice.AlertMini('top-end', 'error', 'Formato no permitido. Use .sql, .zip, .dump, .archive, .json o .csv', 4000);
      return;
    }

    // 2. Validar tamaño del archivo (máximo 1.2GB)
    const maxSizeInBytes = 1200 * 1024 * 1024;
    if (file.size > maxSizeInBytes) {
      this.utilservice.AlertMini('top-end', 'error', 'El archivo no puede superar los 1.2 GB.', 4000);
      return;
    }

    // 3. Si es válido, actualizar el estado del componente
    this.selectedFile = file;
    this.fileSize = this.formatBytes(file.size);
    this.bRestaurar = true; // Deshabilitado mientras se carga/procesa
    this.cdr.detectChanges();

    // 4. Mostrar cargando con animación y habilitar botón al culminar
    this.simulateUpload();
  }

  /**
   * Elimina el archivo seleccionado y resetea el estado.
   * @param event Evento del clic para detener la propagación.
   */
  removeFile(event: MouseEvent): void {
    event.stopPropagation();
    this.selectedFile = null;
    this.fileSize = '';
    this.isUploading = false;
    this.uploadProgress = 0;
    this.bRestaurar = true;
    this.archivos = [];
    this.cdr.detectChanges();
  }

  /**
   * Formatea los bytes a un tamaño legible (KB, MB, GB).
   * @param bytes El número de bytes.
   * @param decimals El número de decimales.
   */
  public formatPercentage(value: any): number {
    const num = Number(value ?? 0);
    if (!Number.isFinite(num)) return 0;
    return parseFloat(num.toFixed(3));
  }

  private formatBytes(bytes: number, decimals = 2): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }

  /**
   * Simula y renderiza el progreso de la subida del archivo activando detección de cambios.
   */
  private simulateUpload(): void {
    this.isUploading = true;
    this.uploadProgress = 0;
    this.bRestaurar = true;
    this.cdr.detectChanges();

    const interval = setInterval(() => {
      this.uploadProgress += 10;
      if (this.uploadProgress >= 100) {
        this.uploadProgress = 100;
        clearInterval(interval);
        setTimeout(() => {
          this.isUploading = false;
          this.bRestaurar = false; // ¡Habilita el botón de restaurar!
          this.cdr.detectChanges();
          this.utilservice.AlertMini('top-end', 'success', `Archivo "${this.selectedFile?.name}" cargado y listo para restaurar`, 3000);
        }, 350);
      }
      this.cdr.detectChanges();
    }, 70);
  }


  async ProcesarDB() {
    if (this.selectedFile == null) {
      this.utilservice.AlertMini('top-end', 'error', 'Por favor, selecciona un archivo .sql para procesar.', 4000);
      return;
    }

    const selectedDriver = this.driver || this.driverCtrl.value;
    const driverId = selectedDriver?.id ?? (typeof selectedDriver === 'string' ? selectedDriver : undefined);
    if (!driverId) {
      this.utilservice.AlertMini('top-end', 'error', 'Debe seleccionar un driver de base de datos.', 4000);
      return;
    }

    const dbName = selectedDriver?.basedatos || this.iApp.basedatos || 'Base de Datos Principal';
    const driverDesc = selectedDriver?.descripcion || selectedDriver?.driver || 'Driver';

    const confirmResult = await Swal.fire({
      title: '¿Reemplazar Base de Datos Completa?',
      html: `
        <div class="text-left font-small-3 p-1">
          <p class="text-danger font-weight-bolder mb-1">
            ⚠️ ¡ATENCIÓN! Esta operación es destructiva e irreversible.
          </p>
          <p class="text-dark mb-1">
            ¿Está seguro de que desea <strong>sobrescribir o reemplazar por completo</strong> la base de datos de esta aplicación?
          </p>
          <div class="p-1 mb-1 rounded" style="background: #f8fafc; border: 1px solid #e2e8f0;">
            <div class="mb-50"><strong>Base de datos objetivo:</strong> <span class="badge badge-light-primary">${dbName}</span></div>
            <div class="mb-50"><strong>Motor / Driver:</strong> ${driverDesc} (${driverId})</div>
            <div><strong>Script a restaurar:</strong> <code class="text-primary font-weight-bold">${this.selectedFile.name}</code></div>
          </div>
          <small class="text-muted d-block">
            Se eliminarán o sustituirán todas las tablas y datos actuales de la base de datos con la información del archivo suministrado.
          </small>
        </div>
      `,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, Reemplazar y Restaurar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#ea5455',
      cancelButtonColor: '#82868b',
      reverseButtons: true,
      focusCancel: true,
      customClass: {
        confirmButton: 'btn btn-danger',
        cancelButton: 'btn btn-outline-secondary mr-1'
      },
      buttonsStyling: false
    });

    if (!confirmResult.isConfirmed) {
      return;
    }

    const formElement = document.forms.namedItem("forma") as HTMLFormElement;
    if (!formElement) {
      console.error('No se encontró el formulario con el nombre "forma".');
      return;
    }
    const fileToUpload = this.selectedFile!;
    const fileToUploadSize = this.fileSize || this.formatBytes(fileToUpload.size);
    const frm = new FormData(formElement);
    frm.append("archivos", fileToUpload, fileToUpload.name);
    frm.append("identificador", btoa(this.iApp.nombre + '|' + this.iApp.version));
    frm.append("return", 'true');

    // Activar modo Restauración con la animación digital de Sandra y ocultar Crear Respaldo
    this.isRestoring = true;
    this.operationMode = 'restore';
    this.restoreProgress = 0;
    this.backupPhase = 'connecting';
    this.backupFileName = fileToUpload.name;
    this.backupBytesText = `0% de ${fileToUploadSize}`;
    this.backupSpeedText = 'Subiendo script...';
    this.backupStatusLabel = `Transfiriendo script "${fileToUpload.name}" al núcleo Sandra...`;
    this.iniciarTimerRespaldo();
    this.cdr.detectChanges();

    this.fileService.EnviarArchivosProgress(frm).subscribe({
      next: (event) => {
        if (event.state === 'LOADING') {
          const pct = this.formatPercentage(event.progress || 0);
          this.restoreProgress = pct;
          this.backupPhase = 'connecting';
          this.backupBytesText = `${this.formatBytes(event.loaded)} / ${this.formatBytes(event.total)}`;
          this.backupSpeedText = `${pct}% transferido`;
          this.backupStatusLabel = pct < 99
            ? `Subiendo script "${fileToUpload.name}" (${pct}%)...`
            : 'Verificando integridad del paquete en servidor...';
          this.cdr.detectChanges();

          this.mensajeService.progreso$.emit({
            from: 'file-upload',
            type: 'progress',
            loaded: event.loaded,
            total: event.total,
            progress: event.progress
          });
        } else if (event.state === 'DONE') {
          this.backupPhase = 'dumping';
          this.backupBytesText = fileToUploadSize;
          this.backupSpeedText = 'Hash verificado';
          this.backupStatusLabel = 'Script verificado. Preparando inyección en motor de base de datos...';
          this.cdr.detectChanges();

          this.mensajeService.progreso$.emit({
            from: 'file-upload',
            type: 'finished',
            message: 'Archivo subido con éxito.'
          });
          formElement?.reset();
          const body = event.body;
          this.removeFile(new MouseEvent('click'));
          setTimeout(() => {
            this.RealizarRestore(body);
          }, 800);
        }
      },
      error: (err) => {
        console.error('Error al subir el archivo:', err);
        this.finalizarCicloRespaldo(false);
        this.utilservice.AlertMini('top-end', 'error', 'Ocurrió un error al subir el archivo.', 5000);
        this.mensajeService.progreso$.emit({
          from: 'file-upload',
          type: 'finished',
          message: 'Error en la subida.'
        });
      },
      complete: () => {
        console.log('Subida de archivo completada.');
      }
    });
  }

  RealizarRestore(body: any) {
    if (!body?.msj || !body?.contenido?.[0]) {
      this.finalizarCicloRespaldo(false);
      this.utilservice.AlertMini('top-end', 'error', 'Respuesta de archivo inválida para restaurar.', 4000);
      return;
    }
    const Hash = body.msj.split('|')[1];
    const Archivo = body.contenido[0].split('|')[1];
    const selectedDriver = this.driver || this.driverCtrl.value;
    const driverId = selectedDriver?.id ?? (typeof selectedDriver === 'string' ? selectedDriver : undefined);

    this.backupPhase = 'packaging';
    this.backupSpeedText = 'Inyectando bloques SQL';
    this.backupStatusLabel = 'Ejecutando restauración transaccional en la base de datos...';
    this.cdr.detectChanges();

    // Disparar barra de progreso en el vertical menu de la sidebar
    this.mensajeService.progreso$.emit({
      from: 'exec-pipe',
      type: 'restore',
      message: { percentage: 0, total: 100 }
    });

    const restore: any = {
      id: this.utilservice.uuidv4(),
      driver: driverId,
      hash: Hash,
      file: Archivo,
    };

    this.apiService.ExecRestore(restore).subscribe({
      next: () => {
        // el websocket informará el progreso
      },
      error: (error) => {
        console.error('Error al restaurar:', error);
        this.finalizarCicloRespaldo(false);
        this.utilservice.AlertMini('top-end', 'error', 'Error al ejecutar restauración.', 4000);
      }
    });
  }

  syncFormControlsFromApp(): void {
    const matched = this.dataApp.find(a => a.identificador == this.iApp.identificador);
    if (matched) {
      this.nameAppCtrl.setValue(matched.identificador, { emitEvent: false });
      this.nameApp = matched.name;
    } else {
      this.nameAppCtrl.setValue(this.iApp.identificador, { emitEvent: false });
    }

    this.iAppNombreCtrl.setValue(this.iApp.nombre ?? '');
    this.iAppLlaveCtrl.setValue(this.iApp.llave ?? '');
    this.iAppEstatusCtrl.setValue(this.normalizeEstatus(this.iApp.estatus));
    this.iAppProyectoCtrl.setValue(this.iApp.proyecto ?? '');
    this.iAppRamaCtrl.setValue(this.iApp.rama ?? 'main');

    const tipoVal = this.iApp.tipo != null ? String(this.iApp.tipo) : null;
    this.iAppTipoCtrl.setValue(tipoVal);
    this.CapturarSeleccion(tipoVal);

    this.iAppOrigenCtrl.setValue(this.iApp.origen ?? '');
    this.iAppSistemaCtrl.setValue(this.iApp.sistema ?? '');
    this.iAppRepositorioCtrl.setValue(this.iApp.repositorio ?? '');
    this.iAppUsuarioCtrl.setValue(this.iApp.usuario ?? '');
    this.iAppClaveCtrl.setValue(this.iApp.clave ?? '');
    this.iAppPuntoMontajeCtrl.setValue(this.iApp.puntoMontaje ?? '');
    this.iAppBasedatosCtrl.setValue(this.iApp.basedatos ?? '');
    this.iAppVersionCtrl.setValue(this.iApp.version ?? '0.0.1');
    this.iAppLenguajeCtrl.setValue(this.iApp.lenguaje ?? '');
    this.iAppObservacionCtrl.setValue(this.iApp.observacion ?? '');
    this.driverCtrl.setValue(this.driver ?? '');
  }

  syncAppFromFormControls(): void {
    if (this.showAppB) {
      this.iApp.identificador = undefined;
      this.iApp.nombre = this.iAppNombreCtrl.value?.trim() || '';
      this.nameApp = this.iApp.nombre;
    } else {
      this.iApp.nombre = this.iAppNombreCtrl.value || this.iApp.nombre;
    }
    this.iApp.proyecto = this.iAppProyectoCtrl.value ?? '';
    this.iApp.estatus = this.normalizeEstatus(this.iAppEstatusCtrl.value);
    this.iApp.rama = this.iAppRamaCtrl.value ?? '';
    this.iApp.tipo = this.iAppTipoCtrl.value ? Number(this.iAppTipoCtrl.value) : undefined;
    this.iApp.origen = this.iAppOrigenCtrl.value ?? '';
    this.iAppSistemaCtrl.setValue(this.iAppSistemaCtrl.value ?? '');
    this.iApp.sistema = this.iAppSistemaCtrl.value ?? '';
    this.iApp.repositorio = this.iAppRepositorioCtrl.value ?? '';
    this.iApp.usuario = this.iAppUsuarioCtrl.value ?? '';
    this.iApp.clave = this.iAppClaveCtrl.value ?? '';
    this.iApp.puntoMontaje = this.iAppPuntoMontajeCtrl.value ?? '';
    this.iApp.basedatos = this.iAppBasedatosCtrl.value ?? '';
    this.iApp.version = this.iAppVersionCtrl.value ?? '0.0.1';
    this.iApp.lenguaje = this.iAppLenguajeCtrl.value ?? '';
    this.iApp.observacion = this.iAppObservacionCtrl.value ?? '';
    this.driver = this.driverCtrl.value;
  }

  backupDatabase() {
    if (!this.bDescarga || this.isRestoring) {
      return;
    }

    const selectedDriver = this.driver || this.driverCtrl.value;
    const driverId = selectedDriver?.id ?? (typeof selectedDriver === 'string' ? selectedDriver : undefined);

    if (!driverId) {
      this.utilservice.AlertMini('top-end', 'error', 'Debe seleccionar un driver de base de datos para realizar el backup.', 4000);
      return;
    }

    this.bDescarga = false;
    this.operationMode = 'backup';
    this.backupPhase = 'connecting';
    this.backupBytesText = '0 KB';
    this.backupSpeedText = 'Canal cifrado activo';
    this.backupFileName = '';
    this.backupStatusLabel = 'Inicializando motor de respaldo Sandra...';
    this.iniciarTimerRespaldo();
    this.cdr.detectChanges();

    // Levantar de inmediato el indicador de progreso en el vertical-menu (sidebar)
    this.mensajeService.progreso$.emit({
      from: 'exec-pipe',
      type: 'progress',
      message: { bytes: 0, speed: 0 }
    });

    const isMongo = this.isSelectedDriverMongo();
    const dump = {
      id: this.utilservice.uuidv4(),
      driver: driverId,
    };

    this.apiService.ExecBackup(dump).subscribe({
      next: (res: any) => {
        if (res?.file && !this.backupFileName) {
          this.backupFileName = res.file;
        }
        if (Array.isArray(res?.procesos)) {
          this.backupProcesos = res.procesos;
        }
        if (Array.isArray(res?.descargas)) {
          this.backupDescargas = res.descargas;
        }
        // Sandra enviará los chunks de progreso por WebSocket
        if (this.backupPhase === 'connecting') {
          this.backupPhase = 'dumping';
          this.backupStatusLabel = isMongo
            ? 'Extrayendo colecciones y bloques de datos de MongoDB...'
            : 'Extrayendo esquema y bloques de datos...';
          this.cdr.detectChanges();
        }
      },
      error: (error) => {
        console.error('Error al ejecutar backup:', error);
        const serverErr =
          error?.error?.msj ||
          error?.error?.message ||
          (typeof error?.error === 'string' ? error.error : '') ||
          'Error al solicitar el respaldo de la base de datos.';
        this.finalizarCicloRespaldo(false);
        this.utilservice.AlertMini('top-end', 'error', serverErr, 4500);
      }
    });
  }

  // =========================================================================
  // Estatus, Llave (ID Aplicación) y Gestión de Tokens JWT (apptoken/*)
  // =========================================================================

  public normalizeEstatus(estatus?: string | number | null): number {
    const parsed = Number(estatus);
    return parsed === 1 ? 1 : 0;
  }

  public getEstatusAplicacionLabel(estatus?: string | number | null): string {
    return this.normalizeEstatus(estatus) === 1 ? 'CLONADO / PROCESADO' : 'PENDIENTE';
  }

  public isAppClonada(estatus?: string | number | null): boolean {
    return this.normalizeEstatus(estatus) === 1;
  }

  public copiarTexto(valor: string, etiqueta: string = 'Valor'): void {
    if (!valor) return;
    navigator.clipboard.writeText(valor).then(() => {
      this.utilservice.AlertMini('top-end', 'success', `${etiqueta} copiado al portapapeles`, 2200);
    });
  }

  public cargarTokensAplicacion(): void {
    this.isLoadingAppTokens = true;
    try {
      const cached = sessionStorage.getItem('sandra_apptoken_cache');
      if (cached) {
        this.generatedJwtCache = JSON.parse(cached) || {};
      }
    } catch {
      // ignorar error de lectura local
    }
    this.apiService.ListarTokensAplicacion().subscribe({
      next: (list) => {
        this.isLoadingAppTokens = false;
        const rawTokens = Array.isArray(list) ? list : [];
        this.appTokens = rawTokens.filter((t: any) =>
          this.dominioService.canAccessApp(t?.aplicacion_id || t?.sistema),
        );
        this.cdr.detectChanges();
      },
      error: () => {
        this.isLoadingAppTokens = false;
        this.cdr.detectChanges();
      }
    });
  }

  public getJwtKey(tk: AppTokenRecord): string {
    return `${String(tk?.login || '').toLowerCase()}@${String(tk?.sistema || '').toLowerCase()}`;
  }

  public getJwtValue(tk: AppTokenRecord): string {
    return (
      tk?.token ||
      tk?.jwt ||
      (tk as any)?.Token ||
      (tk as any)?.JWT ||
      this.generatedJwtCache[this.getJwtKey(tk)] ||
      ''
    );
  }

  public getTokenDiasRestantes(tk: AppTokenRecord): number | null {
    const rawDate = tk?.expira_en || tk?.expira;
    if (!rawDate) return null;
    const expTime = new Date(rawDate).getTime();
    if (isNaN(expTime)) return null;
    const diffMs = expTime - Date.now();
    return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  }

  public getTokenVigenciaLabel(tk: AppTokenRecord): string {
    const dias = this.getTokenDiasRestantes(tk);
    if (dias === null) return 'Sin expiración';
    if (dias <= 0) return 'Vencido';
    return dias === 1 ? '1 día' : `${dias} días`;
  }

  public getTokenVigenciaClass(tk: AppTokenRecord): string {
    const dias = this.getTokenDiasRestantes(tk);
    if (dias === null) return 'vigencia-neutral';
    if (dias <= 0) return 'vigencia-red';
    if (dias <= 30) return 'vigencia-amber';
    return 'vigencia-green';
  }

  public get appTokensDelSistema(): AppTokenRecord[] {
    if (!Array.isArray(this.appTokens) || this.appTokens.length === 0) {
      return [];
    }
    const nombre = String(this.iApp?.nombre || '').trim().toLowerCase();
    const proyecto = String(this.iApp?.proyecto || '').trim().toLowerCase();
    const llave = String(this.iApp?.llave || '').trim().toLowerCase();
    if (!nombre && !proyecto && !llave) {
      return [];
    }
    return this.appTokens.filter((t) => {
      const s = String(t?.sistema || '').trim().toLowerCase();
      const appId = String(t?.aplicacion_id || '').trim().toLowerCase();
      return (
        (nombre && s === nombre) ||
        (proyecto && s === proyecto) ||
        (llave && appId === llave)
      );
    });
  }

  public confirmarGenerarJwt(): void {
    const sistema = String(this.iApp?.nombre || this.iAppNombreCtrl.value || '').trim();
    if (!sistema) {
      this.utilservice.AlertMini('top-end', 'warning', 'Seleccione o indique primero una aplicación para generar su JWT.', 3500);
      return;
    }

    this.jwtFormSistema = sistema;
    this.jwtFormAplicacionId = String(this.iApp?.llave || '').trim();
    this.jwtFormLoginCtrl.setValue(String(this.iApp?.creador || '').trim());
    this.jwtFormOrigenCtrl.setValue(String(this.iApp?.origen || this.iAppOrigenCtrl.value || '').trim());
    this.jwtFormDominioCtrl.setValue('');

    this.modalService.open(this.modalGenerateJwtTpl, {
      centered: true,
      size: 'md',
      backdrop: 'static',
      windowClass: 'jwt-confirm-modal',
    });
  }

  public ejecutarGeneracionJwt(modalRef: any): void {
    if (!this.jwtFormSistema || this.isGeneratingJwt) return;

    const payload: AppTokenRequest = {
      sistema: this.jwtFormSistema,
      aplicacion_id: this.jwtFormAplicacionId || undefined,
      login: this.jwtFormLoginCtrl.value?.trim() || undefined,
      origen: this.jwtFormOrigenCtrl.value?.trim() || undefined,
      dominio: this.jwtFormDominioCtrl.value?.trim() || undefined,
    };

    this.isGeneratingJwt = true;
    this.cdr.detectChanges();

    this.apiService.CrearTokenAplicacion(payload).subscribe({
      next: (res: any) => {
        this.isGeneratingJwt = false;
        modalRef?.close();
        const rec = res?.Contenido || res?.contenido || res || {};
        const jwtStr = rec?.token || rec?.jwt || rec?.Token || rec?.JWT || '';
        const recLogin = rec?.login || payload.login || 'sesión';
        const recSistema = rec?.sistema || this.jwtFormSistema;

        if (jwtStr) {
          const cacheKey = `${String(recLogin).toLowerCase()}@${String(recSistema).toLowerCase()}`;
          this.generatedJwtCache[cacheKey] = jwtStr;
          try {
            sessionStorage.setItem('sandra_apptoken_cache', JSON.stringify(this.generatedJwtCache));
          } catch {
            // ignorar
          }
        }

        this.cargarTokensAplicacion();
        this.abrirModalTokenGenerado(jwtStr, recLogin, recSistema);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isGeneratingJwt = false;
        const msg =
          err?.error?.msj ||
          err?.error?.message ||
          (typeof err?.error === 'string' ? err.error : '') ||
          'No se pudo generar el token JWT de aplicación.';
        this.utilservice.AlertMini('top-end', 'error', msg, 4500);
        this.cdr.detectChanges();
      },
    });
  }

  private escapeHtml(str: string): string {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  private decodeJwtPart(segment: string): any {
    try {
      const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
      const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
      const binary = atob(normalized + pad);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const decoded = new TextDecoder('utf-8').decode(bytes);
      return JSON.parse(decoded);
    } catch {
      return null;
    }
  }

  private highlightJsonSafe(obj: any): SafeHtml {
    if (!obj) {
      return this.sanitizer.bypassSecurityTrustHtml('<span class="jwt-json-null">No decodificable</span>');
    }
    const rawJson = this.escapeHtml(JSON.stringify(obj, null, 2));
    const highlighted = rawJson.replace(
      /(&quot;(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\&]|&(?!quot;))*&quot;(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
      (match) => {
        if (/^&quot;/.test(match)) {
          return /:$/.test(match)
            ? `<span class="jwt-json-key">${match}</span>`
            : `<span class="jwt-json-str">${match}</span>`;
        }
        if (/^(true|false)$/.test(match)) {
          return `<span class="jwt-json-bool">${match}</span>`;
        }
        if (match === 'null') {
          return `<span class="jwt-json-null">${match}</span>`;
        }
        return `<span class="jwt-json-num">${match}</span>`;
      },
    );
    return this.sanitizer.bypassSecurityTrustHtml(highlighted);
  }

  private abrirModalTokenGenerado(jwt: string, login: string, sistema: string): void {
    const safeJwt = (jwt || '').trim();
    const parts = safeJwt.split('.');
    const hasThreeParts = parts.length === 3;
    const decodedHeader = hasThreeParts ? this.decodeJwtPart(parts[0]) : null;
    const decodedPayload = hasThreeParts ? this.decodeJwtPart(parts[1]) : null;

    this.jwtPreviewState = {
      raw: safeJwt,
      login,
      sistema,
      hasThreeParts,
      headerSeg: hasThreeParts ? parts[0] : '',
      payloadSeg: hasThreeParts ? parts[1] : safeJwt,
      sigSeg: hasThreeParts ? parts[2] : '',
      headerJsonRaw: decodedHeader ? JSON.stringify(decodedHeader, null, 2) : '',
      payloadJsonRaw: decodedPayload ? JSON.stringify(decodedPayload, null, 2) : '',
      headerJsonHtml: this.highlightJsonSafe(decodedHeader),
      payloadJsonHtml: this.highlightJsonSafe(decodedPayload),
    };

    this.modalService.open(this.modalJwtPreviewTpl, {
      centered: true,
      size: 'xl',
      scrollable: true,
      windowClass: 'jwt-wide-modal',
    });
  }

  public confirmarRevocarJwt(tokenRec: AppTokenRecord): void {
    if (!tokenRec?.login || !tokenRec?.sistema) return;

    Swal.fire({
      title: '¿Revocar y eliminar JWT?',
      text: `¿Está seguro de eliminar el token de ${tokenRec.login}@${tokenRec.sistema}? El acceso asociado quedará revocado de inmediato.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, revocar JWT',
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-danger',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((result) => {
      if (!result.isConfirmed) return;

      this.apiService.RevocarTokenAplicacion(tokenRec.login, tokenRec.sistema).subscribe({
        next: () => {
          const cacheKey = this.getJwtKey(tokenRec);
          delete this.generatedJwtCache[cacheKey];
          try {
            sessionStorage.setItem('sandra_apptoken_cache', JSON.stringify(this.generatedJwtCache));
          } catch {
            // ignorar
          }
          this.cargarTokensAplicacion();
          this.utilservice.AlertMini('top-end', 'success', `Token ${tokenRec.login}@${tokenRec.sistema} revocado`, 3000);
        },
        error: (err) => {
          const msg =
            err?.error?.msj ||
            err?.error?.message ||
            (typeof err?.error === 'string' ? err.error : '') ||
            'No se pudo revocar el token de aplicación.';
          this.utilservice.AlertMini('top-end', 'error', msg, 4000);
        },
      });
    });
  }

}
