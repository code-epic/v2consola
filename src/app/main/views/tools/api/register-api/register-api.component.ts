import { Component, OnInit, ViewChildren, QueryList, ChangeDetectorRef } from "@angular/core";
import { CommonModule } from "@angular/common";
import { ActivatedRoute, Router, RouterModule } from "@angular/router";
import {
  FormsModule,
  ReactiveFormsModule,
  FormControl,
  Validators,
} from "@angular/forms";
import { ApiService, IAPI, IAPICore } from "@services/apicore/api.service";
import { UtilService } from "@services/util/util.service";
import Stepper from "bs-stepper";
import { environment } from "environments/environment";
import Swal from "sweetalert2";

import { AES } from "crypto-js";
const clave =
  "5412892DF0D2919B04ADD29EDEFABA30E30F6D7F5A62A9B84AD46BDE23B25491";
import { enc } from "crypto-js";

import { CoreDirectivesModule } from "@core/directives/directives";
import { CodemirrorModule, CodemirrorComponent } from "@ctrl/ngx-codemirror";
import 'app/shared/codemirror-setup';
import { NgSelectModule } from "@ng-select/ng-select";
import { ContentHeaderComponent } from "app/layout/components/content-header/content-header.component";
import { SandraHelpDotComponent } from "app/layout/components/sandra-help-dot/sandra-help-dot.component";
import { DominioService } from "@services/seguridad/dominio.service";
import { SandraMarkdownPipe } from "app/shared/pipes/sandra-markdown.pipe";

export interface IApiDiagnosticoItem {
  nivel: "error" | "warning" | "info";
  campo: string;
  titulo: string;
  detalle: string;
  reparable?: boolean;
}

@Component({
  selector: "app-register-api",
  templateUrl: "./register-api.component.html",
  styleUrls: ["./register-api.component.scss"],
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    ReactiveFormsModule,
    CoreDirectivesModule,
    CodemirrorModule,
    NgSelectModule,
    ContentHeaderComponent,
    SandraHelpDotComponent,
    SandraMarkdownPipe,
  ],
})
export class RegisterApiComponent implements OnInit {
  @ViewChildren(CodemirrorComponent) codemirrors: QueryList<CodemirrorComponent>;

  // public
  public contentHeader: object;
  public ruta: string = environment.apiUrl + environment.API + environment.publicAppId;
  public ListaAplicaciones;

  public driversID = "";

  public drivers: any;

  public xAPI: IAPICore = {
    funcion: "",
    parametros: "",
    valores: {},
  };

  public apiUpdate: IAPICore = {
    funcion: "",
    entorno: "",
  };

  public codeJson: any = {
    theme: "idea",
    mode: "application/ld+json",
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
  };

  public codeSQL: any = {
    theme: "idea",
    mode: "text/x-sql",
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
  };

  public xAPIDB: IAPI = {
    puertohttp: 80,
    puertohttps: 443,
    tipo: "CONSULTA",
    distribucion: 0,
    aplicacion: "",
    funcion: "",
    version: "0.0.1",
    categoria: "",
    funcionalidad: "",
    parametros: "",
    descripcion: "",
    metodo: "",
    relacional: false,
    coleccion: "",
    valores: "",
    consumidores: 100,
    cache: 0,
    logs: false,
    concurrencia: false,
    inclusionjwt: false,
    retorna: false,
    prioridad: "0",
    entorno: "desarrollo",
    accion: false,
    estatus: true,
    ruta: "",
    entradas: "",
    query: "",
    alias: "",
    driver: undefined,
    tiempoduracion: 20,
    tipoduracion: 0,
    bitacora: 0,
    respaldo: 0,
    puente: "",
    fecha: new Date().toISOString(),
  };

  public xAPIAux: IAPICore = {
    puertohttp: undefined,
    puertohttps: undefined,
    tipo: undefined,
    distribucion: 0,
    aplicacion: undefined,
    funcion: "",
    version: "0.0.1",
    categoria: undefined,
    funcionalidad: undefined,
    parametros: "",
    descripcion: "",
    metodo: undefined,
    relacional: undefined,
    coleccion: "",
    valores: undefined,
    consumidores: 100,
    cache: 0,
    logs: false,
    concurrencia: false,
    retorna: false,
    prioridad: "0",
    entorno: "desarrollo",
    accion: false,
    estatus: true,
    ruta: "",
    entradas: "",
    query: "",
    alias: "",
    driver: undefined,
    tiempoduracion: 20,
    tipoduracion: 0,
    fecha: "",
  };

  public existe: boolean = false;

  public duracion = [
    { id: 0, name: "Segundos" },
    { id: 1, name: "Minutos" },
    { id: 2, name: "Horas" },
  ];

  public http = [
    { id: 80, name: "80 (HTTP)" },
    { id: 8012, name: "8012" },
    { id: 8013, name: "8013" },
  ];
  public https = [
    { id: 443, name: "443 (HTTPS)" },
    { id: 2286, name: "2286" },
    { id: 2385, name: "2385" },
  ];

  public estatus = [
    { id: true, name: "ACTIVA" },
    { id: false, name: "INACTIVA" },
  ];

  public tipo = [
    { id: "CODIGO", name: "GENERAR CODIGO", hidden: true },
    { id: "LOGICA", name: "LOGICA DE NEGOCIO", hidden: true },
    { id: "CONSULTA", name: "CONSULTA SQL / NOSQL", hidden: false },
    { id: "INTERFAZ", name: "INTERFAZ", hidden: true },
    { id: "ARCHIVO", name: "ARCHIVO", hidden: true },
  ];

  get tipoVisibles() {
    const current = this.tipoCtrl?.value;
    return this.tipo.filter((t) => !t.hidden || t.id === current);
  }

  public lsttipodato = [
    { id: "boo", name: "LOGICO" },
    { id: "string", name: "CADENA" },
    { id: "date", name: "FECHA" },
    { id: "int", name: "ENTERO" },
    { id: "dbl", name: "DOBLE" },
    { id: "sql", name: "SQL" },
    { id: "cencrypt", name: "FICHERO CIFRADO" },
    { id: "orcdt", name: "F./HORA ORACLE" },
  ];

  public categoria = [
    { id: "CORE", name: "CORE" },
    { id: "APLICACIONES", name: "APLICACIONES" },
  ];

  public LstDistribucion = [
    { id: 1, name: "COMPARTIDA" },
    { id: 0, name: "PRIVADA" },
  ];

  public LstDecision = [
    { id: 1, name: "SI" },
    { id: 0, name: "NO" },
  ];

  public funcionalidad = [
    { id: "LOGICA", name: "LOGICA" },
    { id: "FINANCIERA", name: "FINANCIERA" },
    { id: "ARITMETICA", name: "ARITMETICA" },
    { id: "INGENIERIA", name: "INGENIERIA" },
    { id: "ESTADISTICA", name: "ESTADISTICA" },
    { id: "SISTEMA", name: "SISTEMA" },
  ];

  public cache = [
    { id: 0, name: "NINGUNO" },
    { id: 1, name: "INCLUSIVO" },
    { id: 2, name: "EXCLUSIVO" },
  ];

  public logs = [
    { id: true, name: "SI" },
    { id: false, name: "NO" },
  ];

  public concurrente = [
    { id: true, name: "SI" },
    { id: false, name: "NO" },
  ];

  public retorno = [
    { id: true, name: "SI" },
    { id: false, name: "NO" },
  ];

  public inclusionjwt = [
    { id: true, name: "SI" },
    { id: false, name: "NO" },
  ];

  public hsf = [
    { id: true, name: "SI" },
    { id: false, name: "NO" },
  ];

  public retorn = [
    { id: 1, name: "BOOL", descripcion: "LOGICO" },
    { id: 2, name: "STRING", descripcion: "CADENA" },
    { id: 3, name: "ARRAY", descripcion: "ARREGLO" },
    { id: 4, name: "OBJECT", descripcion: "OBJETO" },
    { id: 5, name: "FILE", descripcion: "ARCHIVO" },
    { id: 6, name: "NULL", descripcion: "NULL" },
  ];

  public prioridad = [
    { id: "0", name: "BAJA" },
    { id: "1", name: "MEDIA" },
    { id: "2", name: "ALTA" },
  ];

  public entorno = [
    { id: "desarrollo", name: "DESARROLLO" },
    { id: "calidad", name: "CALIDAD" },
    { id: "produccion", name: "PRODUCCION" },
  ];

  public funciones = [
    { id: "SUM", name: "SUMA" },
    { id: "PROM", name: "PROMEDIO" },
  ];

  public waf = [
    { id: true, name: "SI" },
    { id: false, name: "NO" },
  ];

  public lstcondicion = [
    { id: "AND", name: "AND" },
    { id: "OR", name: "OR" },
    { id: "IN", name: "IN" },
  ];

  public metodo = [
    { id: "INSERTAR", name: "INSERTAR" },
    { id: "CONSULTAR", name: "CONSULTAR" },
    { id: "ACTUALIZAR", name: "ACTUALIZAR" },
    { id: "ELIMINAR", name: "ELIMINAR" },
  ];

  public relacional = [
    { id: true, name: "SI" },
    { id: false, name: "NO" },
  ];

  public btnInterfaz = true;

  public dataModulo = [];

  public DisabledNoSql = false;

  public lstDml: any = [];
  public dataCampo = [];
  public xcondicion: boolean = true;

  public Xmetodo;

  public DisabledTipoDato = true;

  public campo = undefined;
  public alias = "";
  public tipodato = undefined;
  public tabla = undefined;
  public xdml = undefined;
  public defecto = "";
  public condicion = "";

  public getURL;

  public IEntrada = []; //Detalles de la entrada

  public DML: any = ["$values", "$set", "$where"];
  //Listado general de entradas
  public IEntradas = {
    $values: [],
    $set: [],
    $where: [],
  };

  public rutaURL = "";
  public urlControl = "";
  public driversAPP = "";
  public url = "";

  Dml: any = [
    { id: "$values", nombre: "VALUES", tipo: "INSERTAR" },
    { id: "$set", nombre: "SET", tipo: "ACTUALIZAR" },
    { id: "$where", nombre: "WHERE", tipo: "ACTUALIZAR" },
    { id: "$where", nombre: "WHERE", tipo: "ELIMINAR" },
  ];

  // --- Reactive FormControls ---
  puertohttpCtrl = new FormControl(80, Validators.required);
  puertohttpsCtrl = new FormControl(443, Validators.required);
  tipoCtrl = new FormControl("CONSULTA", Validators.required);
  distribucionCtrl = new FormControl(0, Validators.required);
  aplicacionCtrl = new FormControl("", Validators.required);
  funcionCtrl = new FormControl("", Validators.required);

  // --- Validación de existencia de función ---
  public isVerificandoFuncion: boolean = false;
  public isFuncionDisponible: boolean = false;
  public mensajeErrorFuncion: string = "";

  // --- Diagnóstico de carga y salud del documento API ---
  public isLoadingApiDoc: boolean = false;
  public apiLoadError: string = "";
  public rawApiDoc: any = null;
  public rawApiDocJson: string = "";
  public mostrarDocCrudo: boolean = false;
  public diagnosticoDoc: IApiDiagnosticoItem[] = [];
  public driverNoCatalogado: boolean = false;
  public driversLoaded: boolean = false;

  get tieneErroresDiagnostico(): boolean {
    return !!this.apiLoadError || this.diagnosticoDoc.some((d) => d.nivel === "error");
  }

  get tieneReparablesDiagnostico(): boolean {
    return this.diagnosticoDoc.some((d) => d.reparable);
  }
  versionCtrl = new FormControl({ value: "0.0.1", disabled: true });
  driverCtrl = new FormControl(undefined);
  categoriaCtrl = new FormControl("", Validators.required);
  funcionalidadCtrl = new FormControl("", Validators.required);
  descripcionCtrl = new FormControl("", Validators.required);
  puenteCtrl = new FormControl("");
  metodoCtrl = new FormControl("");
  relacionalCtrl = new FormControl(false);
  coleccionCtrl = new FormControl("");
  entradasCtrl = new FormControl("");
  queryCtrl = new FormControl("");
  consumidoresCtrl = new FormControl(100, Validators.required);
  cacheCtrl = new FormControl(0);
  logsCtrl = new FormControl(false);
  concurrenciaCtrl = new FormControl(false);
  retornaCtrl = new FormControl(false);
  tiempoduracionCtrl = new FormControl(20);
  tipoduracionCtrl = new FormControl(0);
  prioridadCtrl = new FormControl("0");
  entornoCtrl = new FormControl("desarrollo");
  accionCtrl = new FormControl(false);
  estatusCtrl = new FormControl(true);
  bitacoraCtrl = new FormControl(0);
  respaldoCtrl = new FormControl(0);
  inclusionjwtCtrl = new FormControl(false);
  hsfCtrl = new FormControl(false);
  tablaCtrl = new FormControl(undefined);
  xdmlCtrl = new FormControl({ value: undefined, disabled: true });
  defectoCtrl = new FormControl("");
  condicionCtrl = new FormControl({ value: "", disabled: true });
  campoCtrl = new FormControl(undefined);
  aliasCtrl = new FormControl("");
  tipodatoCtrl = new FormControl(undefined);
  funcionalidadSelectCtrl = new FormControl("");
  columnaConsultaCtrl = new FormControl("");
  parametrosCtrl = new FormControl("");

  constructor(
    private rutaActiva: ActivatedRoute,
    private apiService: ApiService,
    private utilservice: UtilService,
    private router: Router,
    private cdr: ChangeDetectorRef,
    public dominioService: DominioService,
  ) {}

  get canWriteDominio(): boolean {
    return this.dominioService.canWriteApp(
      this.url || this.xAPIDB?.aplicacion,
      "GESTION_API",
    );
  }

  private horizontalWizardStepper: Stepper;
  public currentStepIndex: number = 0;
  public isGuardando: boolean = false;

  horizontalWizardStepperNext(data) {
    if (data.form.valid === true) {
      if (this.getURL !== "update-api" && !this.isFuncionDisponible) {
        this.utilservice.AlertMini(
          "top-end",
          "warning",
          "Debe validar que la función esté disponible antes de continuar",
          4000,
        );
        return;
      }
      this.horizontalWizardStepper.next();
    }
  }

  horizontalWizardStepperPrevious() {
    this.horizontalWizardStepper.previous();
  }

  irAPaso(stepNumber: number) {
    if (!this.horizontalWizardStepper) return;
    if (
      this.getURL !== "update-api" &&
      stepNumber > 1 &&
      !this.isFuncionDisponible
    ) {
      this.utilservice.AlertMini(
        "top-end",
        "warning",
        "Valide primero la disponibilidad de la función en el Paso 1",
        3500,
      );
      return;
    }
    this.horizontalWizardStepper.to(stepNumber);
  }

  async ngOnInit() {
    this.CargarDrivers();

    this.CargarListaAplicaciones();
    this.rutaURL = this.rutaActiva.snapshot.params.id;
    this.urlControl = this.rutaActiva.snapshot.params.ruta;
    let url = "";

    if (this.urlControl != undefined && this.urlControl !== "") {
      try {
        const normalizedB64 = this.urlControl.replace(/-/g, "+").replace(/_/g, "/");
        const valor = atob(normalizedB64).split("|");
        this.driversAPP = valor[0] || "";
        this.url = valor[1] || "";
        url = this.url ? "/" + this.url : "";
      } catch (e) {
        console.warn("No se pudo decodificar urlControl en register-api:", this.urlControl, e);
        this.driversAPP = "";
        this.url = "";
      }
    }

    this.getURL = this.rutaActiva.snapshot.url[2]?.path || "register-api";
    if (this.url && !this.dominioService.canWriteApp(this.url, "GESTION_API")) {
      this.utilservice.AlertMini(
        "top-end",
        "warning",
        "Tu dominio solo permite lectura o no autoriza crear/editar APIs en esta aplicación.",
        3500,
      );
      if (this.dominioService.canAccessApp(this.url, "GESTION_API") && this.urlControl) {
        this.router.navigate(["/tools/applications/api-list", this.urlControl]);
      } else {
        this.router.navigate(["/tools/applications"]);
      }
      return;
    }
    if (this.getURL === "update-api") {
      this.funcionCtrl.disable();
      this.isFuncionDisponible = true;
      this.LeerAPI(this.rutaURL);
    } else {
      // Modo Registro: pre-asignar aplicación y driver del contexto de navegación
      if (this.url) {
        this.xAPIDB.aplicacion = this.url;
        this.aplicacionCtrl.setValue(this.url, { emitEvent: false });
      }
      if (this.driversAPP) {
        this.xAPIDB.driver = this.driversAPP as any;
        this.driverCtrl.setValue(this.driversAPP, { emitEvent: false });
      }
      this.xAPIDB.tipo = "CONSULTA";
      this.xAPIDB.puertohttp = 80;
      this.xAPIDB.puertohttps = 443;
      this.syncFromModel(this.xAPIDB);
      this.onTipo(this.xAPIDB.tipo);
      this.resolverAplicacion();
    }
    let funcion = this.rutaActiva.snapshot.url[3]?.path || this.rutaURL || "Registrar";

    this.horizontalWizardStepper = new Stepper(
      document.querySelector("#stepper1"),
      {},
    );

    // [Auto-Refresh CodeMirror] Escuchamos el cambio de paso del stepper
    // para refrescar los editores cuando se vuelvan visibles en el Paso 2
    document
      .querySelector("#stepper1")
      .addEventListener("shown.bs-stepper", (event: any) => {
        this.currentStepIndex = event.detail.to;
        // El paso de configuración de código suele ser el índice 1 (Paso 2)
        if (event.detail.to === 1) {
          setTimeout(() => {
            this.clickRefresh(null); // Esto fuerza la redibujada de ngx-codemirror
          }, 100); // Delay necesario para esperar que la animación del stepper finalice
        }
        this.cdr.detectChanges();
      });

    this.contentHeader = {
      headerTitle: "Herramientas",
      actionButton: true,
      breadcrumb: {
        type: "",
        links: [
          {
            name: "Home",
            isLink: true,
            link: "/home",
          },
          {
            name: "Aplicaciones",
            isLink: true,
            link: "/tools/applications",
          },
          {
            name: "Api",
            isLink: true,
            link: "/tools/applications/" + this.url,
          },
          {
            name: "Detalle",
            isLink: true,
            link: "/tools/applications/api-list/" + this.urlControl,
          },
          {
            name: funcion,
            isLink: funcion != "Registrar" ? true : false,
            link:
              "/tools/applications/api-details/" +
              funcion +
              "/" +
              this.urlControl,
          },
          {
            name: "Control",
            isLink: false,
          },
        ],
      },
    };

    // Reactive forms: valueChanges subscriptions for ngModelChange handlers
    this.tipoCtrl.valueChanges.subscribe((v) => this.onTipo(v));
    this.driverCtrl.valueChanges.subscribe((v) => {
      if (v) this.selDataBase(v);
    });
    this.metodoCtrl.valueChanges.subscribe((v) => {
      if (v) this.onMetodo(v);
    });
    this.relacionalCtrl.valueChanges.subscribe((v) => this.clickRelacional(v));
    this.tablaCtrl.valueChanges.subscribe((v) => {
      if (v) this.selectEventModulo(v);
    });
    this.xdmlCtrl.valueChanges.subscribe((v) => {
      if (v) this.onDml(v);
    });
    this.entradasCtrl.valueChanges.subscribe((v) => {
      this.autoSanitizarControl(this.entradasCtrl, v);
      this.setEditorContent(v);
    });
    this.queryCtrl.valueChanges.subscribe((v) => {
      this.autoSanitizarControl(this.queryCtrl, v);
      this.setEditorContent(v);
    });
    this.aplicacionCtrl.valueChanges.subscribe((v: any) => {
      if (v) {
        this.xAPIDB.aplicacion = typeof v === "object" && v !== null ? (v.nombre || v.name || v.identificador || "") : v;
      }
    });
    this.funcionCtrl.valueChanges.subscribe(() => {
      this.isFuncionDisponible = false;
      this.mensajeErrorFuncion = "";
    });
  }

  CargarDrivers() {
    const req: IAPICore = {
      funcion: environment.functions.LISTAR_DRIVERS,
      parametros: "",
      valores: {},
    };
    this.drivers = [];
    this.driversLoaded = false;
    this.apiService.Ejecutar(req).subscribe(
      (datax) => {
        const lista = this.extraerListaRespuesta(datax);
        this.drivers = lista.map((e: any) => {
          const item = { ...e };
          item.name = `${item.descripcion || item.id || "Driver"} - (${item.basedatos || "N/A"})`;
          return item;
        });
        if (!this.drivers.some((e) => e.id === "MGDBA")) {
          this.drivers.push({
            id: "MGDBA",
            name: "Sandra Server MongoDB (MGDBA)",
            driver: "mongodb",
          });
        }
        this.driversLoaded = true;
        this.resolverDriver();
        if (this.driverCtrl.value && !this.driverNoCatalogado) {
          this.selDataBase(this.driverCtrl.value);
        }
        if (this.getURL === "update-api" && this.rawApiDoc) {
          this.diagnosticarDocumento(this.rawApiDoc);
        }
        this.cdr.detectChanges();
      },
      (error) => {
        this.driversLoaded = true;
        console.error("Error al cargar catálogo de drivers:", error);
        this.resolverDriver();
        if (this.getURL === "update-api" && this.rawApiDoc) {
          this.diagnosticarDocumento(this.rawApiDoc);
        }
        this.cdr.detectChanges();
      },
    );
  }

  private extraerListaRespuesta(data: any): any[] {
    if (data == null) return [];
    if (Array.isArray(data)) return data;
    const cuerpo = data.Cuerpo !== undefined ? data.Cuerpo : data.cuerpo;
    if (cuerpo !== undefined && cuerpo !== null) {
      if (Array.isArray(cuerpo)) return cuerpo;
      if (typeof cuerpo === "string") {
        try {
          const parsed = JSON.parse(cuerpo);
          return Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
        } catch {
          return [];
        }
      }
      if (typeof cuerpo === "object") return [cuerpo];
    }
    if (typeof data === "string") {
      try {
        const parsed = JSON.parse(data);
        return Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];
      } catch {
        return [];
      }
    }
    if (typeof data === "object" && (data.funcion || data.Funcion || data.id || data._id)) {
      return [data];
    }
    return [];
  }

  private toNum(val: any, fallback: number = 0): number {
    if (val === null || val === undefined || val === "") return fallback;
    if (typeof val === "object") {
      const bsonVal = val.$numberInt ?? val.$numberLong ?? val.$numberDouble ?? val.value;
      if (bsonVal !== undefined) {
        const parsed = Number(bsonVal);
        return isNaN(parsed) ? fallback : parsed;
      }
      return fallback;
    }
    const n = Number(val);
    return isNaN(n) ? fallback : n;
  }

  private toBool(val: any, fallback: boolean = false): boolean {
    if (val === null || val === undefined || val === "") return fallback;
    if (typeof val === "boolean") return val;
    if (typeof val === "number") return val !== 0;
    const s = String(val).trim().toLowerCase();
    if (s === "true" || s === "1" || s === "si" || s === "sí") return true;
    if (s === "false" || s === "0" || s === "no") return false;
    return fallback;
  }

  private toStr(val: any, fallback: string = ""): string {
    if (val === null || val === undefined) return fallback;
    if (typeof val === "object") {
      return (val.nombre || val.name || val.id || val.identificador || fallback).toString();
    }
    return String(val);
  }

  private resolverDriver(explicitId?: string): void {
    const rawDriver = explicitId !== undefined ? explicitId : (this.driverCtrl.value || this.xAPIDB?.driver || "");
    const driverId = typeof rawDriver === "object" && rawDriver !== null ? (rawDriver.id || "") : String(rawDriver || "").trim();
    if (!driverId) {
      this.driverNoCatalogado = false;
      return;
    }
    if (!Array.isArray(this.drivers)) {
      this.drivers = [];
    }
    const exists = this.drivers.find((d: any) => String(d.id || "").toLowerCase() === driverId.toLowerCase());
    if (exists) {
      this.driverNoCatalogado = !!exists._noCatalogado;
      if (exists.id !== driverId) {
        this.driverCtrl.setValue(exists.id, { emitEvent: false });
        this.xAPIDB.driver = exists.id;
      }
    } else if (this.driversLoaded) {
      this.driverNoCatalogado = true;
      this.drivers = [
        ...this.drivers,
        {
          id: driverId,
          name: `${driverId} — (No registrado en catálogo de conexiones)`,
          driver: "unknown",
          _noCatalogado: true,
        },
      ];
      this.driverCtrl.setValue(driverId, { emitEvent: false });
    }
  }

  // --- Reactive forms helpers ---
  syncToModel() {
    this.xAPIDB.puertohttp = this.puertohttpCtrl.value;
    this.xAPIDB.puertohttps = this.puertohttpsCtrl.value;
    this.xAPIDB.tipo = this.tipoCtrl.value;
    this.xAPIDB.distribucion = this.distribucionCtrl.value;
    const appCtrlVal: any = this.aplicacionCtrl.value;
    const appVal = typeof appCtrlVal === "object" && appCtrlVal !== null
      ? (appCtrlVal.nombre || appCtrlVal.name || appCtrlVal.identificador || "")
      : (appCtrlVal || "");
    this.xAPIDB.aplicacion = appVal;
    this.xAPIDB.funcion = this.funcionCtrl.value || this.rutaURL || this.xAPIDB.funcion;
    this.xAPIDB.version = this.versionCtrl.value;

    // Conexión / driver: garantizamos que sea siempre el ID como string, no un objeto
    const dVal = this.driverCtrl.value;
    this.xAPIDB.driver = typeof dVal === 'object' && dVal !== null ? (dVal.id || '') : (dVal || '');

    this.xAPIDB.categoria = this.categoriaCtrl.value;
    this.xAPIDB.funcionalidad = this.funcionalidadCtrl.value;
    this.xAPIDB.descripcion = this.descripcionCtrl.value;
    this.xAPIDB.puente = this.puenteCtrl.value;
    this.xAPIDB.metodo = this.metodoCtrl.value;
    this.xAPIDB.relacional = this.relacionalCtrl.value;
    this.xAPIDB.coleccion = this.coleccionCtrl.value;
    this.xAPIDB.entradas = this.sanitizarTextoCodigo(this.entradasCtrl.value);
    this.xAPIDB.query = this.sanitizarTextoCodigo(this.queryCtrl.value);
    this.xAPIDB.parametros = this.parametrosCtrl.value;
    this.xAPIDB.consumidores = this.consumidoresCtrl.value;
    this.xAPIDB.cache = this.cacheCtrl.value;
    this.xAPIDB.logs = this.logsCtrl.value;
    this.xAPIDB.concurrencia = this.concurrenciaCtrl.value;
    this.xAPIDB.retorna = this.retornaCtrl.value;
    this.xAPIDB.tiempoduracion = this.tiempoduracionCtrl.value;
    this.xAPIDB.tipoduracion = this.tipoduracionCtrl.value;
    this.xAPIDB.prioridad = this.prioridadCtrl.value;
    this.xAPIDB.entorno = this.entornoCtrl.value;
    this.xAPIDB.accion = this.accionCtrl.value;
    this.xAPIDB.estatus = this.estatusCtrl.value;
    this.xAPIDB.bitacora = this.bitacoraCtrl.value;
    this.xAPIDB.respaldo = this.respaldoCtrl.value;
    this.xAPIDB.inclusionjwt = this.inclusionjwtCtrl.value;
    this.xAPIDB.hsf = this.hsfCtrl.value;
  }

  syncFromModel(data: IAPI) {
    const pHttp = this.toNum(data.puertohttp, 80);
    const pHttps = this.toNum(data.puertohttps, 443);
    if (!this.http.some((p) => p.id === pHttp)) {
      this.http = [...this.http, { id: pHttp, name: String(pHttp) }];
    }
    if (!this.https.some((p) => p.id === pHttps)) {
      this.https = [...this.https, { id: pHttps, name: String(pHttps) }];
    }
    this.puertohttpCtrl.setValue(pHttp, { emitEvent: false });
    this.puertohttpsCtrl.setValue(pHttps, { emitEvent: false });

    const tipoNorm = this.toStr(data.tipo, "CONSULTA").trim().toUpperCase() || "CONSULTA";
    if (!this.tipo.some((t) => t.id === tipoNorm)) {
      this.tipo = [...this.tipo, { id: tipoNorm, name: `${tipoNorm} (Heredado)`, hidden: false }];
    }
    this.tipoCtrl.setValue(tipoNorm, { emitEvent: false });
    this.distribucionCtrl.setValue(this.toNum(data.distribucion, 0), { emitEvent: false });

    // Normalizar aplicacion inicial asegurando compatibilidad con string u objeto y fallback a la URL
    const appVal = typeof data.aplicacion === "object" && data.aplicacion !== null
      ? ((data.aplicacion as any).nombre || (data.aplicacion as any).name || (data.aplicacion as any).identificador || (data.aplicacion as any).id || "")
      : (data.aplicacion || this.url || "");
    this.aplicacionCtrl.setValue(appVal, { emitEvent: false });
    this.xAPIDB.aplicacion = appVal;

    this.funcionCtrl.setValue(this.toStr(data.funcion, this.rutaURL || ""), { emitEvent: false });
    if (this.getURL === "update-api") {
      this.funcionCtrl.disable({ emitEvent: false });
      this.isFuncionDisponible = true;
    }
    this.versionCtrl.setValue(this.toStr(data.version, "0.0.1") || "0.0.1", { emitEvent: false });

    // Normalizar driver en caso de que venga como objeto desde BD o string
    const driverId = typeof data.driver === "object" && data.driver !== null
      ? (data.driver as any).id || ""
      : this.toStr(data.driver, "").trim();
    this.driverCtrl.setValue(driverId, { emitEvent: false });
    this.resolverDriver(driverId);
    if (driverId && !this.driverNoCatalogado) {
      this.selDataBase(driverId);
    }

    const catNorm = this.toStr(data.categoria, "").trim().toUpperCase();
    if (catNorm && !this.categoria.some((c) => c.id === catNorm)) {
      this.categoria = [...this.categoria, { id: catNorm, name: catNorm }];
    }
    this.categoriaCtrl.setValue(catNorm, { emitEvent: false });

    const funcNorm = this.toStr(data.funcionalidad, "").trim().toUpperCase();
    if (funcNorm && !this.funcionalidad.some((f) => f.id === funcNorm)) {
      this.funcionalidad = [...this.funcionalidad, { id: funcNorm, name: funcNorm }];
    }
    this.funcionalidadCtrl.setValue(funcNorm, { emitEvent: false });

    this.descripcionCtrl.setValue(this.toStr(data.descripcion, ""), { emitEvent: false });
    this.puenteCtrl.setValue(this.toStr(data.puente, ""), { emitEvent: false });

    const metodoNorm = this.toStr(data.metodo, "").trim().toUpperCase();
    if (metodoNorm && !this.metodo.some((m) => m.id === metodoNorm)) {
      this.metodo = [...this.metodo, { id: metodoNorm, name: metodoNorm }];
    }
    this.metodoCtrl.setValue(metodoNorm, { emitEvent: false });
    if (metodoNorm) {
      this.onMetodo(metodoNorm);
    }

    const relVal = this.toBool(data.relacional, false);
    this.relacionalCtrl.setValue(relVal, { emitEvent: false });
    this.clickRelacional(relVal);

    this.coleccionCtrl.setValue(this.toStr(data.coleccion, ""), { emitEvent: false });
    this.entradasCtrl.setValue(this.toStr(data.entradas, ""), { emitEvent: false });
    this.queryCtrl.setValue(this.toStr(data.query, ""), { emitEvent: false });
    this.parametrosCtrl.setValue(this.toStr(data.parametros, ""), { emitEvent: false });
    this.consumidoresCtrl.setValue(this.toNum(data.consumidores, 100), { emitEvent: false });
    this.cacheCtrl.setValue(this.toNum(data.cache, 0), { emitEvent: false });
    this.logsCtrl.setValue(this.toBool(data.logs, false), { emitEvent: false });
    this.concurrenciaCtrl.setValue(this.toBool(data.concurrencia, false), { emitEvent: false });
    this.retornaCtrl.setValue(this.toBool(data.retorna, false), { emitEvent: false });
    this.tiempoduracionCtrl.setValue(this.toNum(data.tiempoduracion, 20), { emitEvent: false });
    this.tipoduracionCtrl.setValue(this.toNum(data.tipoduracion, 0), { emitEvent: false });

    const prioNorm = this.toStr(data.prioridad, "0").trim() || "0";
    if (!this.prioridad.some((p) => p.id === prioNorm)) {
      this.prioridad = [...this.prioridad, { id: prioNorm, name: prioNorm }];
    }
    this.prioridadCtrl.setValue(prioNorm, { emitEvent: false });

    const entornoNorm = this.toStr(data.entorno, "desarrollo").trim().toLowerCase() || "desarrollo";
    if (!this.entorno.some((e) => e.id === entornoNorm)) {
      this.entorno = [...this.entorno, { id: entornoNorm, name: entornoNorm.toUpperCase() }];
    }
    this.entornoCtrl.setValue(entornoNorm, { emitEvent: false });

    this.accionCtrl.setValue(this.toBool(data.accion, false), { emitEvent: false });
    this.estatusCtrl.setValue(this.toBool(data.estatus, true), { emitEvent: false });
    this.bitacoraCtrl.setValue(this.toNum(data.bitacora, 0), { emitEvent: false });
    this.respaldoCtrl.setValue(this.toNum(data.respaldo, 0), { emitEvent: false });
    this.inclusionjwtCtrl.setValue(this.toBool(data.inclusionjwt, false), { emitEvent: false });
    this.hsfCtrl.setValue(this.toBool(data.hsf, false), { emitEvent: false });
  }

  RegistrarAPI() {
    if (this.getURL !== "update-api" && !this.isFuncionDisponible) {
      this.utilservice.AlertMini(
        "top-end",
        "error",
        "No se puede registrar: la función no ha sido validada o ya existe en el sistema",
        4500,
      );
      return;
    }
    if (!this.validarAntesDeGuardar()) {
      return;
    }
    this.syncToModel();
    // Asegurar que driver siempre sea string y remover _id inmutable si existiera
    const payload: any = { ...this.xAPIDB };
    delete payload._id;
    if (typeof payload.driver === "object" && payload.driver !== null) {
      payload.driver = payload.driver.id || "";
    }
    payload.puertohttp = this.toNum(payload.puertohttp, 80);
    payload.puertohttps = this.toNum(payload.puertohttps, 443);
    var obj = {
      coleccion: "apicore",
      objeto: payload,
      donde: `{\"funcion\":\"${payload.funcion}\"}`,
      driver: "MGDBA",
      upsert: true,
    };

    this.apiService.ExecColeccion(obj).subscribe(
      (data) => {
        this.utilservice.AlertMini(
          "top-end",
          "success",
          `Tu (API) ha sido registrada código: ${data.UpsertedID || 'OK'}`,
          3000,
        );
        this.router.navigate([
          `tools/applications/api-list/${this.urlControl}`,
        ]);
      },
      (error) => {
        this.utilservice.AlertMini(
          "top-end",
          "error",
          "Error al Guardar API",
          3500,
        );
      },
    );
  }

  LeerAPI(funcion: string) {
    this.existe = true;
    this.isLoadingApiDoc = true;
    this.apiLoadError = "";
    this.diagnosticoDoc = [];
    const req: IAPICore = {
      funcion: environment.functions.LISTAR_APIS_ID,
      parametros: funcion,
      valores: {},
    };
    this.apiService.Ejecutar(req).subscribe(
      (data) => {
        this.isLoadingApiDoc = false;
        const lista = this.extraerListaRespuesta(data);
        if (lista.length > 0) {
          const doc = lista[0];
          this.rawApiDoc = JSON.parse(JSON.stringify(doc));
          this.rawApiDocJson = JSON.stringify(doc, null, 2);
          this.xAPIDB = { ...this.xAPIDB, ...doc };

          // Normalizar aplicacion inicial si viene vacía usando la url de la ruta
          const appIni = typeof this.xAPIDB.aplicacion === "object" && this.xAPIDB.aplicacion !== null
            ? ((this.xAPIDB.aplicacion as any).nombre || (this.xAPIDB.aplicacion as any).name || (this.xAPIDB.aplicacion as any).identificador || "")
            : (this.xAPIDB.aplicacion || this.url || "");
          this.xAPIDB.aplicacion = appIni;

          // Clon profundo para mantener el estado original de la BD para comparaciones
          this.xAPIAux = JSON.parse(JSON.stringify(this.xAPIDB));

          this.syncFromModel(this.xAPIDB);
          this.onTipo(this.tipoCtrl.value);
          this.xAPIDB.version = this.toStr(this.xAPIDB.version, "0.0.1") || "0.0.1";
          this.versionCtrl.setValue(this.xAPIDB.version, { emitEvent: false });
          this.syncToModel();
          this.resolverAplicacion();
          this.resolverDriver();
          this.diagnosticarDocumento(this.rawApiDoc);
          setTimeout(() => this.clickRefresh(null), 120);
        } else {
          this.rawApiDoc = data;
          this.rawApiDocJson = JSON.stringify(data ?? { detalle: "Respuesta vacía" }, null, 2);
          this.apiLoadError = `No se encontró el documento de la API "${funcion}" o la respuesta del servidor llegó vacía / con formato inesperado.`;
          this.mostrarDocCrudo = true;
          this.diagnosticarDocumento(null);
          this.utilservice.AlertMini(
            "top-end",
            "warning",
            `No se pudo cargar la configuración de "${funcion}"`,
            4500,
          );
        }
        this.cdr.detectChanges();
      },
      (error) => {
        this.isLoadingApiDoc = false;
        console.error("Error al consultar API en LeerAPI:", error);
        const status = error?.status ? `HTTP ${error.status}` : "Error de red";
        const msg = error?.error?.Mensaje || error?.error?.msj || error?.message || "No se recibió respuesta válida del servidor";
        this.apiLoadError = `Fallo al consultar "${funcion}" (${status}): ${msg}`;
        this.rawApiDoc = error?.error || error;
        try {
          this.rawApiDocJson = JSON.stringify(this.rawApiDoc, null, 2);
        } catch {
          this.rawApiDocJson = String(msg);
        }
        this.mostrarDocCrudo = true;
        this.diagnosticarDocumento(null);
        this.utilservice.AlertMini(
          "top-end",
          "error",
          `Error cargando API "${funcion}" (${status})`,
          4500,
        );
        this.cdr.detectChanges();
      },
    );
  }

  diagnosticarDocumento(doc: any): void {
    const items: IApiDiagnosticoItem[] = [];
    if (!doc) {
      this.diagnosticoDoc = items;
      return;
    }

    // 1. Campo _id de MongoDB presente en el documento original
    if (doc._id !== undefined) {
      items.push({
        nivel: "info",
        campo: "_id",
        titulo: "Metadato _id de MongoDB detectado",
        detalle: "El documento incluye _id de MongoDB. Al guardar se excluirá automáticamente para evitar errores de campo inmutable (_id) en el nuevo motor.",
        reparable: false,
      });
    }

    // 2. Driver no encontrado en el catálogo de conexiones activas
    const driverId = this.toStr(this.driverCtrl.value || doc.driver, "").trim();
    if (!driverId) {
      items.push({
        nivel: "error",
        campo: "driver",
        titulo: "Conexión (Driver BD) vacía",
        detalle: "La API no tiene un driver asignado. Seleccione una conexión válida en el Paso 1.",
        reparable: false,
      });
    } else if (this.driversLoaded && this.driverNoCatalogado) {
      items.push({
        nivel: "error",
        campo: "driver",
        titulo: `Driver "${driverId}" no existe en el catálogo actual`,
        detalle: `La conexión "${driverId}" no está registrada en LISTAR_DRIVERS de este servidor. Verifique la conexión en Redes → Conexiones o seleccione un driver activo.`,
        reparable: false,
      });
    }

    // 3. Campos nuevos de la plataforma faltantes en documentos heredados
    const camposFaltantes: string[] = [];
    if (doc.inclusionjwt === undefined || doc.inclusionjwt === null) camposFaltantes.push("inclusionjwt");
    if (doc.hsf === undefined || doc.hsf === null) camposFaltantes.push("hsf");
    if (doc.puente === undefined || doc.puente === null) camposFaltantes.push("puente");
    if (camposFaltantes.length > 0) {
      items.push({
        nivel: "warning",
        campo: camposFaltantes.join(", "),
        titulo: `Campos de nueva plataforma ausentes (${camposFaltantes.join(", ")})`,
        detalle: "Documento heredado sin propiedades requeridas por la consola/motor actual. Ya se normalizaron en pantalla; al actualizar se guardarán con sus valores por defecto.",
        reparable: true,
      });
    }

    // 4. Análisis de consulta SQL: placeholders $0, $1... vs campo parametros
    const queryStr = this.toStr(this.queryCtrl.value ?? doc.query, "");
    const paramStr = this.toStr(this.parametrosCtrl.value ?? doc.parametros, "").trim();
    const matches = queryStr.match(/\$\d+/g) || [];
    const uniquePlaceholders = Array.from(new Set(matches)).sort(
      (a, b) => Number(a.slice(1)) - Number(b.slice(1)),
    );
    if (uniquePlaceholders.length > 0) {
      const declaredCount = paramStr ? paramStr.split(",").filter((p) => p.trim() !== "").length : 0;
      if (declaredCount < uniquePlaceholders.length) {
        items.push({
          nivel: "warning",
          campo: "parametros",
          titulo: `Consulta usa ${uniquePlaceholders.join(", ")} pero "parametros" está incompleto`,
          detalle: `La consulta SQL referencia ${uniquePlaceholders.length} parámetro(s) posicional(es) (${uniquePlaceholders.join(", ")}) y el campo "parametros" declara ${declaredCount}. Puede declararlos (ej: rif,seccion) para evitar fallos en pruebas y clientes.`,
          reparable: true,
        });
      }
    }

    // 5. Comentarios SQL inline "--" dentro de query
    if (/--[^\n]*/.test(queryStr)) {
      items.push({
        nivel: "warning",
        campo: "query",
        titulo: "Comentarios SQL inline (--) detectados en la consulta",
        detalle: "Los comentarios con doble guión (--) pueden truncar el resto de la consulta SQL si el motor o un proxy compacta los saltos de línea (\\n). Se recomienda eliminarlos.",
        reparable: true,
      });
    }

    // 6. Caracteres de control / invisibles / CRLF en query o entradas
    const querySan = this.sanitizarTextoCodigo(queryStr);
    if (querySan !== queryStr) {
      items.push({
        nivel: "warning",
        campo: "query",
        titulo: "Caracteres invisibles o saltos de línea CRLF en la consulta",
        detalle: "La consulta contiene caracteres especiales/invisibles o CRLF que pueden causar errores de parsing.",
        reparable: true,
      });
    }

    // 7. Inconsistencia CONSULTA / CONSULTAR con retorna = false
    const metodoNorm = this.toStr(this.metodoCtrl.value ?? doc.metodo, "").toUpperCase();
    const tipoNorm = this.toStr(this.tipoCtrl.value ?? doc.tipo, "").toUpperCase();
    const retornaVal = this.toBool(this.retornaCtrl.value ?? doc.retorna, false);
    if (tipoNorm === "CONSULTA" && metodoNorm === "CONSULTAR" && !retornaVal) {
      items.push({
        nivel: "info",
        campo: "retorna",
        titulo: 'API de tipo CONSULTA/CONSULTAR marcada con "retorna: false"',
        detalle: "Verifique si el servicio espera retorno de datos (retorna: true). En consultas SELECT heredadas suele dejarse en false por omisión.",
        reparable: false,
      });
    }

    // 8. Validación de Esquema JSON de entradas si no está vacío
    const entradasStr = this.toStr(this.entradasCtrl.value ?? doc.entradas, "").trim();
    if (entradasStr) {
      try {
        JSON.parse(entradasStr);
      } catch (e: any) {
        items.push({
          nivel: "error",
          campo: "entradas",
          titulo: "Esquema de Entrada (JSON) inválido",
          detalle: `JSON.parse falló: ${e?.message || "Sintaxis inválida"}. Corrija el panel Esquema de Entrada en el Paso 2.`,
          reparable: false,
        });
      }
    }

    this.diagnosticoDoc = items;
  }

  autoRepararDocumento(): void {
    const cambios: string[] = [];

    // 1. Limpiar comentarios SQL "-- ..." y espacios/caracteres especiales en query
    const queryOrig = this.toStr(this.queryCtrl.value, "");
    if (queryOrig) {
      let queryClean = this.sanitizarTextoCodigo(queryOrig);
      // Remover comentarios de línea "-- ..." cuidando de no tocar strings entre comillas simples
      const sinComentarios = queryClean
        .split("\n")
        .map((line) => {
          let inSingle = false;
          for (let i = 0; i < line.length - 1; i++) {
            if (line[i] === "'" && line[i - 1] !== "\\") {
              inSingle = !inSingle;
            }
            if (!inSingle && line[i] === "-" && line[i + 1] === "-") {
              return line.slice(0, i).trimEnd();
            }
          }
          return line.trimEnd();
        })
        .filter((line) => line.trim() !== "")
        .join("\n")
        .trim();

      if (sinComentarios !== queryOrig) {
        this.queryCtrl.setValue(sinComentarios, { emitEvent: false });
        cambios.push("Consulta SQL sanitizada y comentarios '--' eliminados");
      }
    }

    // 2. Autocompletar parametros si está vacío y query tiene $0, $1...
    const qActual = this.toStr(this.queryCtrl.value, "");
    const paramActual = this.toStr(this.parametrosCtrl.value, "").trim();
    const matches = qActual.match(/\$\d+/g) || [];
    const uniquePlaceholders = Array.from(new Set(matches)).sort(
      (a, b) => Number(a.slice(1)) - Number(b.slice(1)),
    );
    if (uniquePlaceholders.length > 0 && !paramActual) {
      const sugeridos = uniquePlaceholders.map((p, idx) => `param${idx}`);
      this.parametrosCtrl.setValue(sugeridos.join(","), { emitEvent: false });
      cambios.push(`Parámetros inicializados (${sugeridos.join(",")})`);
    }

    // 3. Normalizar campos booleanos/nuevos ausentes
    if (this.inclusionjwtCtrl.value == null) {
      this.inclusionjwtCtrl.setValue(false, { emitEvent: false });
      cambios.push("inclusionjwt = false");
    }
    if (this.hsfCtrl.value == null) {
      this.hsfCtrl.setValue(false, { emitEvent: false });
      cambios.push("hsf = false");
    }
    if (this.puenteCtrl.value == null) {
      this.puenteCtrl.setValue("", { emitEvent: false });
    }

    this.syncToModel();
    this.clickRefresh(null);

    // Actualizar snapshot de diagnóstico usando el estado ya reparado
    const docReparado = {
      ...(this.rawApiDoc || {}),
      ...this.xAPIDB,
    };
    delete docReparado._id;
    this.diagnosticarDocumento(docReparado);
    this.cdr.detectChanges();

    this.utilservice.AlertMini(
      "top-end",
      "success",
      cambios.length > 0
        ? `Reparación aplicada: ${cambios.join(" · ")}. Presione "Actualizar API" para guardar.`
        : "Campos normalizados. Presione \"Actualizar API\" para persistir los cambios.",
      4500,
    );
  }

  async UpdateAPI(funcion?: string, entorno?: string) {
    if (!this.validarAntesDeGuardar()) {
      return;
    }
    this.syncToModel();

    // Evaluar y calcular la nueva versión antes de enviar la petición
    const nuevaVersion = this.validarVersion();
    this.xAPIDB.version = nuevaVersion;
    this.versionCtrl.setValue(nuevaVersion, { emitEvent: false });

    // Construir payload limpio sin _id inmutable de MongoDB
    const payload: any = { ...this.xAPIDB };
    delete payload._id;

    // Asegurar que driver siempre sea string
    if (typeof payload.driver === "object" && payload.driver !== null) {
      payload.driver = payload.driver.id || "";
    }
    payload.puertohttp = this.toNum(payload.puertohttp, 80);
    payload.puertohttps = this.toNum(payload.puertohttps, 443);

    const targetFuncion = payload.funcion || funcion || this.rutaURL;
    const targetEntorno = payload.entorno || entorno || "desarrollo";
    this.apiUpdate.entorno = targetEntorno;
    this.apiUpdate.funcion = targetFuncion;

    let jsonG = {
      coleccion: "apicore",
      relacional: false,
      tipo: "INSERTAR",
      entorno: targetEntorno,
      valores: payload,
    };
    let sApi = "crud";
    this.apiService.Guardar(jsonG, sApi).subscribe(
      (data) => {
        this.utilservice.AlertMini(
          "top-end",
          "success",
          `Tu (API) ha sido actualizada a la versión ${payload.version}`,
          3000,
        );
        this.router.navigate([
          `tools/applications/api-details/${this.rutaURL}/${this.urlControl}`,
        ]);
      },
      (error) => {
        this.utilservice.AlertMini(
          "top-end",
          "error",
          "Falló la conexión con el API",
          3500,
        );
      },
    );
  }

  onBlurFuncion() {
    if (this.funcionCtrl.value && !this.isFuncionDisponible && !this.isVerificandoFuncion && this.getURL !== "update-api") {
      this.validarExistenciaFuncion();
    }
  }

  onKeydownFuncion(event: KeyboardEvent) {
    if (event.key === "Tab") {
      if (!event.shiftKey) {
        event.preventDefault();
        this.validarExistenciaFuncion(true);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      this.validarExistenciaFuncion(false);
    }
  }

  validarExistenciaFuncion(desdeTab: boolean = false) {
    const nombre = (this.funcionCtrl.value || "").trim();
    if (!nombre) {
      this.isFuncionDisponible = false;
      this.utilservice.AlertMini(
        "top-end",
        "warning",
        "Por favor ingrese el nombre de la función a validar",
        3000,
      );
      setTimeout(() => {
        const funcionEl = document.getElementById("funcion") as HTMLElement;
        if (funcionEl) funcionEl.focus();
      }, 50);
      return;
    }

    // Si estamos en update-api y no se modificó el nombre original
    if (
      this.getURL === "update-api" &&
      this.rutaURL &&
      nombre.toLowerCase() === this.rutaURL.trim().toLowerCase()
    ) {
      this.isFuncionDisponible = true;
      if (desdeTab) {
        setTimeout(() => {
          const driverInput =
            (document.querySelector("#driver input") as HTMLElement) ||
            (document.querySelector("#driver .ng-input input") as HTMLElement) ||
            (document.querySelector("#driver") as HTMLElement);
          if (driverInput) {
            driverInput.focus();
          }
        }, 50);
      }
      return;
    }

    this.isVerificandoFuncion = true;
    this.isFuncionDisponible = false;

    const req: IAPICore = {
      funcion: environment.functions.CONSULTAR_EXISTENCIA_APICORE,
      parametros: nombre,
      valores: "",
    };

    this.apiService.Ejecutar(req).subscribe({
      next: (data: any) => {
        this.isVerificandoFuncion = false;
        let lista: any[] = [];
        if (Array.isArray(data)) {
          lista = data;
        } else if (data?.Cuerpo) {
          if (Array.isArray(data.Cuerpo)) {
            lista = data.Cuerpo;
          } else if (typeof data.Cuerpo === "string") {
            try {
              const parsed = JSON.parse(data.Cuerpo);
              lista = Array.isArray(parsed) ? parsed : [parsed];
            } catch (e) {
              lista = [];
            }
          } else if (typeof data.Cuerpo === "object") {
            lista = [data.Cuerpo];
          }
        } else if (typeof data === "string") {
          try {
            const parsed = JSON.parse(data);
            lista = Array.isArray(parsed) ? parsed : [parsed];
          } catch (e) {
            lista = [];
          }
        } else if (typeof data === "object" && data !== null) {
          if (data.funcion || data.Funcion || data.aplicacion || data.Aplicacion) {
            lista = [data];
          }
        }

        // Si la consulta retornó registros, significa que la función YA EXISTE en BD
        const yaExiste = Array.isArray(lista) && lista.length > 0;

        if (yaExiste) {
          const item = lista[0] || {};
          const app = item.aplicacion || item.Aplicacion || item.app || "consola";
          const driver = item.driver || item.Driver || "MGDBA";
          const fnName = item.funcion || item.Funcion || nombre;
          const autor = item.autor || item.Autor || item.usuario || item.Usuario || item.user || item.creador || "";
          const desc = item.descripcion || item.Descripcion || "";

          let fechaFormateada = "";
          if (item.fecha || item.Fecha) {
            try {
              const d = new Date(item.fecha || item.Fecha);
              if (!isNaN(d.getTime())) {
                fechaFormateada = d.toLocaleDateString("es-ES", {
                  year: "numeric",
                  month: "short",
                  day: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                });
              } else {
                fechaFormateada = (item.fecha || item.Fecha).toString();
              }
            } catch (e) {
              fechaFormateada = (item.fecha || item.Fecha).toString();
            }
          }

          // Si estamos en update-api y corresponde a la misma API que estamos editando
          if (
            this.getURL === "update-api" &&
            (fnName || "").toString().trim().toLowerCase() ===
              (this.rutaURL || "").trim().toLowerCase()
          ) {
            this.isFuncionDisponible = true;
            this.mensajeErrorFuncion = "";
            if (desdeTab) {
              setTimeout(() => {
                const driverInput =
                  (document.querySelector("#driver input") as HTMLElement) ||
                  (document.querySelector("#driver .ng-input input") as HTMLElement) ||
                  (document.querySelector("#driver") as HTMLElement);
                if (driverInput) {
                  driverInput.focus();
                }
              }, 50);
            }
            return;
          }

          // SI YA EXISTE: NO LA DEJA REGISTRAR Y LIMPIA LA CAJA
          this.isFuncionDisponible = false;
          this.mensajeErrorFuncion = `La función "${fnName}" ya existe en "${app}" (${driver})`;

          // Toast elegante estructurado con Swal
          Swal.fire({
            toast: true,
            position: "top-end",
            icon: "warning",
            showConfirmButton: false,
            showCloseButton: true,
            timer: 6000,
            timerProgressBar: true,
            background: "#ffffff",
            didOpen: (toast) => {
              toast.style.cursor = "pointer";
              toast.addEventListener("click", (e: MouseEvent) => {
                if (!(e.target as HTMLElement).closest(".swal2-close")) {
                  Swal.close();
                }
              });
            },
            html: `
              <div style="text-align: left; font-family: inherit; font-size: 0.84rem; line-height: 1.45; color: #374151;">
                <div style="font-size: 0.92rem; font-weight: 700; color: #b45309; margin-bottom: 5px;">
                  ⚠️ Función Ya Registrada
                </div>
                <div style="margin-bottom: 4px;">
                  <strong style="color: #4b5563;">Función:</strong>
                  <code style="background-color: #fef3c7; color: #92400e; padding: 2px 6px; border-radius: 4px; font-weight: 700; font-size: 0.83rem;">${fnName}</code>
                </div>
                <div style="margin-bottom: 3px; font-size: 0.80rem; color: #4b5563;">
                  <strong>Aplicación:</strong> <span style="color: #7c3aed; font-weight: 600;">${app}</span> &nbsp;|&nbsp; 
                  <strong>Driver:</strong> <span style="color: #0284c7; font-weight: 600;">${driver}</span>
                </div>
                ${autor ? `<div style="margin-bottom: 3px; font-size: 0.79rem; color: #6b7280;"><strong>Autor:</strong> ${autor}</div>` : ""}
                ${fechaFormateada ? `<div style="margin-bottom: 3px; font-size: 0.79rem; color: #6b7280;"><strong>Fecha:</strong> ${fechaFormateada}</div>` : ""}
                ${desc ? `<div style="margin-top: 5px; font-size: 0.78rem; color: #4b5563; background: #fefce8; border-left: 3px solid #eab308; padding: 4px 8px; border-radius: 3px; font-style: italic;">"${desc}"</div>` : ""}
              </div>
            `,
          });

          this.funcionCtrl.setValue("");
          this.funcionCtrl.setErrors({ yaExiste: true });

          // Como no se puede registrar y se limpió el campo, devolvemos el foco al campo función
          setTimeout(() => {
            const funcionEl = document.getElementById("funcion") as HTMLInputElement;
            if (funcionEl) {
              funcionEl.focus();
            }
          }, 60);
        } else {
          // NO EXISTE EN BD -> DISPONIBLE: quitar cargando y colocar en verde la caja sin mensaje toast
          this.isFuncionDisponible = true;
          this.mensajeErrorFuncion = "";
          this.funcionCtrl.setErrors(null);

          // Si venía navegando con Tab, ahora que está disponible saltamos directamente a Conexión
          if (desdeTab) {
            setTimeout(() => {
              const driverInput =
                (document.querySelector("#driver input") as HTMLElement) ||
                (document.querySelector("#driver .ng-input input") as HTMLElement) ||
                (document.querySelector("#driver") as HTMLElement);
              if (driverInput) {
                driverInput.focus();
              }
            }, 60);
          }
        }
      },
      error: (error: any) => {
        this.isVerificandoFuncion = false;
        console.error("Error al validar existencia de función:", error);
        this.utilservice.AlertMini(
          "top-end",
          "error",
          "Error al verificar la función en el servidor",
          3000,
        );
      },
    });
  }

  validarVersion(): string {
    const _api = this.xAPIDB || ({} as any);
    const _aux = this.xAPIAux || ({} as any);

    // Helpers de normalización para comparaciones seguras de tipo
    const num = (v: any): number => {
      const n = parseInt(v, 10);
      return isNaN(n) ? 0 : n;
    };
    const bool = (v: any): boolean => {
      return v === true || v === "true" || v === 1 || v === "1";
    };
    const str = (v: any): string => {
      if (v == null) return "";
      if (typeof v === "object") {
        return (v.nombre || v.name || v.id || v.identificador || JSON.stringify(v)).trim();
      }
      return String(v).trim();
    };

    // 1. Mayor, Primera cifra (X):
    // Puertos HTTP o HTTPS, Drivers, Consultas y Método, Relacional, Esquema (entradas),
    // Colección en caso de ser NOSQL, distribución, Aplicación, Entorno, Tipo, Puente
    const cambioMayor =
      num(_api.puertohttp) !== num(_aux.puertohttp) ||
      num(_api.puertohttps) !== num(_aux.puertohttps) ||
      str(_api.driver) !== str(_aux.driver) ||
      str(_api.query) !== str(_aux.query) ||
      str(_api.metodo) !== str(_aux.metodo) ||
      bool(_api.relacional) !== bool(_aux.relacional) ||
      str(_api.entradas) !== str(_aux.entradas) ||
      str(_api.coleccion) !== str(_aux.coleccion) ||
      num(_api.distribucion) !== num(_aux.distribucion) ||
      str(_api.aplicacion).toLowerCase() !== str(_aux.aplicacion).toLowerCase() ||
      str(_api.entorno).toLowerCase() !== str(_aux.entorno).toLowerCase() ||
      str(_api.tipo) !== str(_aux.tipo) ||
      str(_api.puente) !== str(_aux.puente);

    // 2. Menor, Segunda cifra (Y):
    // Consumidores, Cache, Logs, Concurrente, Retorno, Tiempo de Duración, Tipo Duración,
    // Prioridad, Aplicar Waf (acción), Bitácora, Respaldo, Estatus, Inclusión JWT, HSF
    const cambioMenor =
      num(_api.consumidores) !== num(_aux.consumidores) ||
      num(_api.cache) !== num(_aux.cache) ||
      bool(_api.logs) !== bool(_aux.logs) ||
      bool(_api.concurrencia) !== bool(_aux.concurrencia) ||
      bool(_api.retorna) !== bool(_aux.retorna) ||
      num(_api.tiempoduracion) !== num(_aux.tiempoduracion) ||
      num(_api.tipoduracion) !== num(_aux.tipoduracion) ||
      str(_api.prioridad) !== str(_aux.prioridad) ||
      bool(_api.accion) !== bool(_aux.accion) ||
      num(_api.bitacora) !== num(_aux.bitacora) ||
      num(_api.respaldo) !== num(_aux.respaldo) ||
      bool(_api.estatus) !== bool(_aux.estatus) ||
      bool(_api.inclusionjwt) !== bool(_aux.inclusionjwt) ||
      bool(_api.hsf) !== bool(_aux.hsf);

    // 3. Revisión, Tercera cifra (Z):
    // Descripción, Categoría, Funcionalidad, Parámetros
    const cambioRevision =
      str(_api.descripcion) !== str(_aux.descripcion) ||
      str(_api.categoria) !== str(_aux.categoria) ||
      str(_api.funcionalidad) !== str(_aux.funcionalidad) ||
      str(_api.parametros) !== str(_aux.parametros);

    // Extraer base de versión original guardada en BD
    const baseVersion = (_aux.version || _api.version || "0.0.1").toString();
    const versionParts = baseVersion.split(".");
    let mayor = parseInt(versionParts[0], 10);
    let menor = parseInt(versionParts[1], 10);
    let revision = parseInt(versionParts[2], 10);

    if (isNaN(mayor)) mayor = 0;
    if (isNaN(menor)) menor = 0;
    if (isNaN(revision)) revision = 1;

    // Regla de versiones X.Y.Z:
    if (cambioMayor) {
      // Cambio en Mayor (X): se incrementa X, Y y Z se reinician a 0
      mayor = mayor + 1;
      menor = 0;
      revision = 0;
    } else if (cambioMenor) {
      // Sin cambio en Mayor, cambio en Menor (Y): se incrementa Y, Z se reinicia a 0
      menor = menor + 1;
      revision = 0;
    } else if (cambioRevision) {
      // Sin cambio en Mayor ni Menor, cambio en Revisión (Z): se incrementa Z
      revision = revision + 1;
    }

    return `${mayor}.${menor}.${revision}`;
  }

  onTipo(e) {
    switch (e) {
      case "CODIGO":
        // this.divCodigofuente = ''
        // this.divArchivosng = ''
        this.btnInterfaz = true;
        break;
      case "ARCHIVO":
        this.btnInterfaz = true;

        break;
      case "LOGICA":
        // this.divCodigofuente = ''
        // this.divArchivosng = ''
        this.btnInterfaz = true;
        break;
      case "CONSULTA":
        // this.divConsultang = ''
        // this.clickRefresh(0)
        this.btnInterfaz = true;
        break;
      case "INTERFAZ":
        this.btnInterfaz = false;
        break;

      default:
        break;
    }
  }

  selDataBase(valor: any): void {
    let driverObj: any;
    if (typeof valor === "object" && valor !== null) {
      driverObj = valor;
      this.driversID = valor.id;
    } else {
      this.driversID = valor;
      driverObj = Array.isArray(this.drivers) ? this.drivers.find((d) => d.id === valor) : null;
    }

    if (!driverObj || driverObj._noCatalogado) {
      return;
    }

    this.dataModulo = [];
    let fnSistema = "";

    switch (driverObj.driver) {
      case "mysql8":
      case "mariadb":
      case "mysql":
        fnSistema = "_SYS_MYSQL";
        break;
      case "postgres13":
      case "postgres96":
      case "postgres":
        fnSistema = "_SYS_POSTGRES";
        break;
      case "mongodb":
      case "puenteurl":
      case "sqlserver17":
      case "oracle19c":
      default:
        break;
    }

    if (fnSistema !== "") {
      const req: IAPICore = {
        funcion: fnSistema,
        parametros: driverObj.basedatos || "",
        valores: {},
      };
      this.apiService.Ejecutar(req).subscribe(
        (data) => {
          const rows = this.extraerListaRespuesta(data);
          this.dataModulo = rows.map((e: any) => ({
            id: e.tabla,
            name: e.tabla,
            definicion: e.definicion,
          }));
          this.cdr.detectChanges();
        },
        (error) => {
          console.warn("No se pudieron cargar tablas para driver", driverObj.id, error);
          this.dataModulo = [];
        },
      );
    }
  }

  setEditorContent(event) {
    //console.log(event)
  }

  clickRefresh(event) {
    this.codeJson = {
      theme: "idea",
      mode: "application/ld+json",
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
    };

    this.codeSQL = {
      theme: "idea",
      mode: "text/x-sql",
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
    };

    if (this.codemirrors) {
      this.codemirrors.forEach((cm) => {
        if (cm.codeMirror) {
          cm.codeMirror.refresh();
        }
      });
    }
  }

  clickRelacional(valor: any) {
    if (valor == true) {
      this.DisabledNoSql = true;
      this.coleccionCtrl.disable({ emitEvent: false });
    } else {
      this.DisabledNoSql = false;
      this.coleccionCtrl.enable({ emitEvent: false });
    }
  }

  /**
   * Tabla
   * @param item
   */
  selectEventModulo(item) {
    this.dataCampo = [];
    let i = 0;
    let campos = [];
    campos = JSON.parse(item.definicion);
    campos.map((e) => {
      this.dataCampo.push({ id: e.col, name: e.col, tipo: e.tp, pos: i });
      i++;
    });
  }

  /**
   * Eliminar un campo de los elementos de las columnas de las tablas
   * @param name
   */
  eliminarCampoModulo(name) {
    let aux = this.dataCampo.filter((e) => {
      return e.name != name;
    });
    this.dataCampo = aux;
  }

  onMetodo(ev) {
    this.lstDml = [];
    this.Dml.map((e) => {
      if (ev != "CONSULTAR") {
        this.DisabledTipoDato = false;
        this.xdmlCtrl.enable({ emitEvent: false });
      } else {
        this.DisabledTipoDato = true;
        this.xdmlCtrl.disable({ emitEvent: false });
      }
      if (e.tipo == ev) {
        this.lstDml.push(e);
      }
    });
  }

  onDml(ev) {
    this.xcondicion = true;
    this.condicionCtrl.disable({ emitEvent: false });
    if (ev == "$where") {
      this.xcondicion = false;
      this.condicionCtrl.enable({ emitEvent: false });
    }
  }

  async CargarListaAplicaciones() {
    const req: IAPICore = {
      funcion: environment.functions.LISTAR_APLICACIONES,
      parametros: "",
      valores: {},
    };
    this.apiService.Ejecutar(req).subscribe({
      next: (data) => {
        const lista = this.extraerListaRespuesta(data);
        const filtrada = lista.filter((e: any) =>
          this.dominioService.canWriteApp(e, "GESTION_API"),
        );
        if (filtrada.length > 0) {
          this.ListaAplicaciones = filtrada.map((e: any) => {
            const item = { ...e };
            const nombreApp = item.nombre || item.name || item.identificador || item.id || "";
            const versionApp = item.VERSION || item.version || "";
            item.nombre = nombreApp;
            item.name = versionApp ? `${nombreApp} : ${versionApp}` : nombreApp;
            return item;
          });
          this.resolverAplicacion();
          this.cdr.detectChanges();
        }
      },
      error: (error) => {
        console.warn("Error al cargar lista de aplicaciones:", error);
      },
    });
  }

  resolverAplicacion() {
    if (!this.ListaAplicaciones || this.ListaAplicaciones.length === 0) return;

    let targetApp = (this.aplicacionCtrl.value || this.xAPIDB?.aplicacion || this.url || "").toString().trim();
    if (typeof targetApp === "object" && targetApp !== null) {
      targetApp = ((targetApp as any).nombre || (targetApp as any).name || (targetApp as any).identificador || "").toString().trim();
    }
    if (!targetApp) return;

    // Buscar coincidencia exacta o case-insensitive por nombre, identificador o id
    const match = this.ListaAplicaciones.find((item: any) => {
      const nom = (item.nombre || "").toLowerCase();
      const ident = (item.identificador || "").toLowerCase();
      const id = (item.id || "").toLowerCase();
      const target = targetApp.toLowerCase();
      return nom === target || ident === target || id === target;
    });

    if (match) {
      this.aplicacionCtrl.setValue(match.nombre, { emitEvent: false });
      this.xAPIDB.aplicacion = match.nombre;
    } else {
      // Si la aplicación no está en la lista pero existe en BD o URL, agregarla para que ng-select la muestre siempre
      this.ListaAplicaciones = [
        ...this.ListaAplicaciones,
        {
          nombre: targetApp,
          name: targetApp,
          identificador: targetApp,
        },
      ];
      this.aplicacionCtrl.setValue(targetApp, { emitEvent: false });
      this.xAPIDB.aplicacion = targetApp;
    }
  }

  //agregarEntrada a los elementos de la interfaz de una API
  async agregarEntrada() {
    if (this.xdmlCtrl.value == "") {
      this.utilservice.AlertMini(
        "top-end",
        "warning",
        "Debe registrar todos los campos requeridos seleccione el campo VALUES",
        3000,
      );
      return;
    }

    if (this.campoCtrl.value == "" || this.tipodatoCtrl.value == "") {
      this.utilservice.AlertMini(
        "top-end",
        "warning",
        "Debe registrar todos los campos requeridos; nombre, alias, tipo de dato",
        3000,
      );

      return;
    }
    var e = {
      campo: this.campoCtrl.value,
      defecto: this.defectoCtrl.value,
      alias:
        this.aliasCtrl.value == ""
          ? this.campoCtrl.value
          : this.aliasCtrl.value,
      tipo: this.tipodatoCtrl.value,
    };
    console.log(this.xdmlCtrl.value);
    this.IEntradas[this.xdmlCtrl.value].push(e);

    var blAct = await this.selEntradas().then((e) => {
      return e;
    });
    this.Xmetodo = this.metodoCtrl.value;
    if (this.Xmetodo.name == "ACTUALIZAR" && blAct != true) {
      this.utilservice.AlertMini(
        "top-end",
        "warning",
        "Es recomendable agragar un parametro para actualizar WHERE",
        3000,
      );
    }
    this.entradasCtrl.setValue(JSON.stringify(this.IEntrada, null, "\t"));

    this.selMetodo(this.metodoCtrl.value);
    this.clickRefresh(0);
    this.eliminarCampoModulo(this.campoCtrl.value);
    this.tipodatoCtrl.setValue("");
    this.campoCtrl.setValue("");
    this.aliasCtrl.setValue("");
    this.defectoCtrl.setValue("");
  }

  async selEntradas(): Promise<boolean> {
    var blAct = false; //Actualizar
    var cond = undefined;
    this.IEntrada = [];

    await this.DML.forEach((e) => {
      if (this.IEntradas[e].length > 0) {
        if (e == "WHERE") {
          cond = this.condicionCtrl.value;
          blAct = true;
        }
        this.IEntrada.push({
          dml: e,
          condicion: cond,
          entradas: this.IEntradas[e],
        });
      }
    });

    return blAct;
  }

  selMetodo(metodo) {
    switch (metodo) {
      case "INSERTAR":
        this.queryCtrl.setValue(
          `INSERT INTO ${this.tablaCtrl.value?.name} $exec`,
        );
        break;
      case "ACTUALIZAR":
        this.queryCtrl.setValue(`UPDATE ${this.tablaCtrl.value?.name} $exec`);
        break;
      case "DELETE":
        this.queryCtrl.setValue(
          `DELETE FROM ${this.tablaCtrl.value?.name} $exec`,
        );
        break;
      default:
        this.queryCtrl.setValue(`SELECT * FROM `);
        break;
    }
  }

  formatearEntradasJson(): void {
    const raw = (this.entradasCtrl.value || "").toString().trim();
    if (!raw) {
      this.utilservice.AlertMini(
        "top-end",
        "info",
        "El esquema de entrada está vacío",
        2000,
      );
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      this.entradasCtrl.setValue(JSON.stringify(parsed, null, 2));
      this.clickRefresh(null);
      this.utilservice.AlertMini(
        "top-end",
        "success",
        "Esquema JSON formateado correctamente",
        2000,
      );
    } catch (e) {
      this.utilservice.AlertMini(
        "top-end",
        "warning",
        "El esquema actual no tiene un formato JSON válido",
        3000,
      );
    }
  }

  cargarPlantillaEntradas(): void {
    const plantilla = [
      {
        dml: "$values",
        entradas: [
          {
            campo: "id",
            defecto: "",
            alias: "id",
            tipo: "string",
          },
        ],
      },
    ];
    this.entradasCtrl.setValue(JSON.stringify(plantilla, null, 2));
    this.clickRefresh(null);
    this.utilservice.AlertMini(
      "top-end",
      "info",
      "Plantilla de esquema JSON cargada",
      2000,
    );
  }

  limpiarEntradasJson(): void {
    this.entradasCtrl.setValue("");
    this.IEntrada = [];
    this.IEntradas = { $values: [], $set: [], $where: [] };
    this.clickRefresh(null);
  }

  limpiarQuerySql(): void {
    this.queryCtrl.setValue("");
    this.clickRefresh(null);
  }

  /**
   * Limpia caracteres invisibles, comillas tipográficas, espacios duros (NBSP),
   * BOM y caracteres de control al pegar SQL o JSON para evitar errores en servidor.
   */
  sanitizarTextoCodigo(raw: any): string {
    if (raw == null) return "";
    return String(raw)
      // Eliminar BOM y espacios invisibles de ancho cero
      .replace(/[\uFEFF\u200B-\u200D\u2060]/g, "")
      // Reemplazar espacios no separables (NBSP, thin space, etc.) por espacio estándar
      .replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, " ")
      // Normalizar comillas tipográficas inteligentes a comillas ASCII
      .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
      .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
      // Normalizar guiones largos tipográficos a guión ASCII
      .replace(/[\u2013\u2014\u2212]/g, "-")
      // Normalizar saltos de línea CRLF / CR a LF
      .replace(/\r\n?/g, "\n")
      // Eliminar caracteres de control ASCII inválidos (preservando \t y \n)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
  }

  private autoSanitizarControl(ctrl: FormControl, value: any): void {
    if (typeof value !== "string" || !value) return;
    const cleaned = this.sanitizarTextoCodigo(value);
    if (cleaned !== value) {
      ctrl.setValue(cleaned, { emitEvent: false });
      this.utilservice.AlertMini(
        "top-end",
        "info",
        "Se limpiaron caracteres especiales/invisibles al pegar",
        2500,
      );
    }
  }

  public previewDescripcionMd: boolean = false;

  cargarArchivoMarkdown(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      this.descripcionCtrl.setValue(text);
      this.descripcionCtrl.markAsDirty();
      this.previewDescripcionMd = false;
      this.utilservice.AlertMini("top-end", "success", `Archivo "${file.name}" cargado en la descripción.`, 2200);
      this.cdr.markForCheck();
    };
    reader.readAsText(file);
    input.value = "";
  }

  descargarDescripcionMarkdown(): void {
    const text = String(this.descripcionCtrl.value || "").trim();
    if (!text) {
      this.utilservice.AlertMini("top-end", "info", "No hay contenido en la descripción para exportar.", 2000);
      return;
    }
    const rawName = String(this.funcionCtrl.value || this.rutaURL || "descripcion_api")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_");
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${rawName}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  }

  sanitizarConsultaSql(): void {
    const raw = this.queryCtrl.value || "";
    const cleaned = this.sanitizarTextoCodigo(raw);
    this.queryCtrl.setValue(cleaned, { emitEvent: false });
    this.clickRefresh(null);
    this.utilservice.AlertMini(
      "top-end",
      "success",
      cleaned !== raw
        ? "Caracteres especiales limpiados en la consulta SQL"
        : "La consulta SQL ya está limpia y sin caracteres especiales",
      2200,
    );
  }

  /**
   * Formatea automáticamente la consulta en el editor (JSON/NoSQL o SQL).
   */
  formatearConsultaSqlNoSql(): void {
    const raw = String(this.queryCtrl.value || "");
    const cleaned = this.sanitizarTextoCodigo(raw).trim();
    if (!cleaned) {
      this.utilservice.AlertMini("top-end", "info", "No hay consulta para formatear.", 1800);
      return;
    }

    let formatted = cleaned;
    let kind = "SQL";

    if (cleaned.startsWith("{") || cleaned.startsWith("[")) {
      kind = "NoSQL / JSON";
      try {
        const parsed = JSON.parse(cleaned);
        formatted = JSON.stringify(parsed, null, 2);
      } catch {
        // Si es JSON/NoSQL con placeholders o sin comillas estrictas, formatear llaves de forma segura
        formatted = cleaned
          .replace(/\s+/g, " ")
          .replace(/\{\s*/g, "{\n  ")
          .replace(/\s*\}/g, "\n}")
          .replace(/\[\s*/g, "[\n  ")
          .replace(/\s*\]/g, "\n]")
          .replace(/,\s*/g, ",\n  ");
      }
    } else {
      formatted = this.formatearSqlBasico(cleaned);
    }

    this.queryCtrl.setValue(formatted, { emitEvent: false });
    this.clickRefresh(null);
    this.utilservice.AlertMini("top-end", "success", `Consulta ${kind} formateada correctamente.`, 2000);
  }

  private formatearSqlBasico(sql: string): string {
    // Preservar literales entre comillas simples mientras se formatea
    const literals: string[] = [];
    const masked = sql.replace(/'(?:''|[^'])*'/g, (m) => {
      const idx = literals.length;
      literals.push(m);
      return `__SQL_LIT_${idx}__`;
    });

    const normalized = masked.replace(/\s+/g, " ").trim();
    const majorClauses = [
      "SELECT DISTINCT",
      "SELECT",
      "FROM",
      "LEFT OUTER JOIN",
      "RIGHT OUTER JOIN",
      "FULL OUTER JOIN",
      "INNER JOIN",
      "LEFT JOIN",
      "RIGHT JOIN",
      "CROSS JOIN",
      "JOIN",
      "WHERE",
      "GROUP BY",
      "HAVING",
      "ORDER BY",
      "UNION ALL",
      "UNION",
      "LIMIT",
      "OFFSET",
      "INSERT INTO",
      "VALUES",
      "UPDATE",
      "SET",
      "DELETE FROM",
    ];

    let out = normalized;
    for (const kw of majorClauses) {
      const re = new RegExp(`\\b${kw.replace(/\s+/g, "\\s+")}\\b`, "gi");
      out = out.replace(re, `\n${kw}`);
    }

    out = out
      .replace(/\b(AND|OR)\b/gi, (_, op) => `\n  ${op.toUpperCase()}`)
      .replace(/,\s*/g, ",\n  ")
      .replace(/^\n+/, "")
      .replace(/\n{2,}/g, "\n")
      .trim();

    return out.replace(/__SQL_LIT_(\d+)__/g, (_, i) => literals[Number(i)] ?? "");
  }

  /**
   * Sanitiza los editores y valida que el Esquema de Entrada sea un JSON válido
   * (cuando no está vacío) antes de enviarlo a Sandra Server.
   */
  private validarAntesDeGuardar(): boolean {
    const entradasLimpias = this.sanitizarTextoCodigo(this.entradasCtrl.value).trim();
    const queryLimpia = this.sanitizarTextoCodigo(this.queryCtrl.value);

    if (entradasLimpias !== (this.entradasCtrl.value || "")) {
      this.entradasCtrl.setValue(entradasLimpias, { emitEvent: false });
    }
    if (queryLimpia !== (this.queryCtrl.value || "")) {
      this.queryCtrl.setValue(queryLimpia, { emitEvent: false });
    }

    if (entradasLimpias) {
      try {
        JSON.parse(entradasLimpias);
      } catch (err: any) {
        const detalle = err?.message || "Sintaxis JSON inválida";
        Swal.fire({
          title: "Esquema de Entrada JSON inválido",
          html: `
            <div style="text-align:left; font-size:0.84rem; color:#4b5563; line-height:1.5;">
              <p style="margin:0 0 8px 0;">
                El campo <strong>Esquema de Entrada (JSON)</strong> contiene un formato inválido y no se enviará al servidor para evitar errores de ejecución.
              </p>
              <div style="background:#f8f1f3; border:1px solid #e4cdd3; color:#844453; border-radius:8px; padding:8px 10px; font-family:monospace; font-size:0.78rem;">
                ${detalle}
              </div>
              <p style="margin:8px 0 0 0; font-size:0.78rem; color:#64748b;">
                Verifique que no haya pegado SQL dentro de <strong>Esquema de Entrada</strong> (el SQL va en el panel derecho <em>Consulta / Sentencia</em>) o déjelo vacío si la API no usa esquema JSON.
              </p>
            </div>
          `,
          icon: "warning",
          confirmButtonText: "Ir al Paso 2 para corregir",
        }).then(() => {
          this.irAPaso(2);
        });
        return false;
      }
    }

    return true;
  }

  copiarTexto(texto: string, etiqueta: string = "Contenido"): void {
    const val = (texto || "").toString();
    if (!val.trim()) {
      this.utilservice.AlertMini(
        "top-end",
        "info",
        `No hay ${etiqueta.toLowerCase()} para copiar`,
        2000,
      );
      return;
    }
    navigator.clipboard.writeText(val).then(() => {
      this.utilservice.AlertMini(
        "top-end",
        "success",
        `${etiqueta} copiado al portapapeles`,
        2000,
      );
    });
  }

  getEndpointUrlPreview(): string {
    const fn = (
      this.funcionCtrl.value ||
      (this.rutaURL !== "Registrar" ? this.rutaURL : "") ||
      "<funcion>"
    )
      .toString()
      .trim();
    return `${this.ruta} → ${fn}`;
  }

  getDriverIcon(driverItem: any): string {
    if (!driverItem) return "assets/images/icons/db/database.svg";
    const raw = (
      typeof driverItem === "object"
        ? `${driverItem.driver || ""} ${driverItem.name || ""} ${driverItem.id || ""}`
        : String(driverItem)
    ).toLowerCase();
    if (raw.includes("mariadb")) return "assets/images/icons/db/mariadb.svg";
    if (raw.includes("mysql") || raw.includes("mycf"))
      return "assets/images/icons/db/mysql.svg";
    if (raw.includes("postgres") || raw.includes("pg"))
      return "assets/images/icons/db/postgres.svg";
    if (raw.includes("mongo") || raw.includes("mgdba"))
      return "assets/images/icons/db/mongodb.svg";
    if (raw.includes("couch")) return "assets/images/icons/db/couchdb.svg";
    if (raw.includes("rethink")) return "assets/images/icons/db/rethinkdb.svg";
    if (raw.includes("sqlserver") || raw.includes("mssql"))
      return "assets/images/icons/db/sqlserver.svg";
    return "assets/images/icons/db/database.svg";
  }
}
