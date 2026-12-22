import {
  ChangeDetectorRef,
  Component,
  HostListener,
  NgZone,
  OnDestroy,
  OnInit,
  TemplateRef,
  ViewChild,
  ViewEncapsulation,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import {
  FormArray,
  FormControl,
  FormsModule,
  ReactiveFormsModule,
} from "@angular/forms";
import {
  NgbModal,
  NgbModalConfig,
  NgbModule,
} from "@ng-bootstrap/ng-bootstrap";
import {
  ApiService,
  IAPICore,
  IConfiguracion,
} from "@services/apicore/api.service";

import { IUser } from "@services/seguridad/rol.service";
import {
  Firmadigital,
  Perfil,
  SAplicacion,
  SMenu,
  SPrivilegios,
  SRol,
  SistemaAutorizado,
  DominioUsuario,
  UserService,
  Usuario,
} from "@services/seguridad/user.service";
import { Router } from "@angular/router";
import { Sha256Service } from "@services/util/sha256";
import { UtilService } from "@services/util/util.service";
import {
  ColumnMode,
  DatatableComponent,
  id,
  SelectionType,
} from "@swimlane/ngx-datatable";
import { environment } from "environments/environment";

import Swal from "sweetalert2";
import { NgSelectModule } from "@ng-select/ng-select";
import { ContentHeaderComponent } from "app/layout/components/content-header/content-header.component";
import { CoreDirectivesModule } from "@core/directives/directives";
import { CorePipesModule } from "@core/pipes/pipes.module";
import { SandraHelpDotComponent } from "app/layout/components/sandra-help-dot/sandra-help-dot.component";
import { DominioService } from "@services/seguridad/dominio.service";

@Component({
  selector: "app-user",
  templateUrl: "./user.component.html",
  styleUrls: ["./user.component.scss"],
  encapsulation: ViewEncapsulation.None,
  providers: [NgbModalConfig, NgbModal],
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    NgbModule,
    NgSelectModule,
    ContentHeaderComponent,
    SandraHelpDotComponent,
    CoreDirectivesModule,
    CorePipesModule,
  ],
})
export class UserComponent implements OnInit, OnDestroy {
  @ViewChild(DatatableComponent) table: DatatableComponent;

  public contentHeader: object;

  public ColumnMode = ColumnMode;
  public SelectionType = SelectionType;
  public basicSelectedOption: number = 10;

  public xAPI: IAPICore = {
    funcion: "",
    parametros: "",
    valores: {},
  };

  public Perfil: Perfil = {
    id: "",
    descripcion: "",
    traza: "",
  };
  public usuario: Usuario = {
    cedula: "",
    nombre: "",
    descripcion: "",
    observaciones: "",
    login: "",
    correo: "",
    clave: "",
    sucursal: "",
    direccion: "",
    cargo: "",
    telefono: "",
    sistema: "",
    token: "",
    estatus: 1,
    Perfil: this.Perfil,
    Aplicacion: [],
    firmadigital: undefined,
    endpoint: "",
    multiplesesion: false,
    Dominio: null,
  };

  public iUser: IUser = {
    cedula: "",
    tipoacceso: 1,
    respaldo: 0,
    endpoint: "",
    login: "",
    clave: "",
    encriptamiento: "",
    nombre: "",
    descripcion: "",
    estatus: 1,
    vigencia: 180,
    correo: "",
    observaciones: "",
    duraciontexto: 60,
    duraciontiempo: 5,
    oficina: "",
    regional: "",
    multiplesesion: false,
    cargo: "",
    nivel: 1,
    telefono: "",
  };

  public multiplesesion: any = false;

  public tipoacceso = [
    // { id: 0, name: 'SELECCIONAR' },
    { id: 1, name: "LOCAL" },
    { id: 2, name: "PROTOCOLO LIGERO DE ACCESO A DIRECTORIOS (LDAP)" },
    { id: 3, name: "ACTIVE DIRECTORY (AD)" },
  ];

  // ===== Dominio federado del usuario =====
  public dominioModos = [
    {
      id: "SIN_DOMINIO",
      name: "SIN DOMINIO",
      desc: "El token no se restringe por dominio: hereda los perfiles de sus aplicaciones.",
      icon: "unlock",
    },
    {
      id: "FEDERADO",
      name: "DOMINIO EXTENDIDO",
      desc: "Acceso acotado a las aplicaciones listadas, con alcance y contexto por aplicación.",
      icon: "globe",
    },
  ];

  public dominioAccesos = [
    { id: "SOLO_LECTURA", name: "SOLO LECTURA", icon: "eye", desc: "Consulta menús, APIs, logs y sensores; no crea ni modifica." },
    { id: "LECTURA_ESCRITURA", name: "LECTURA Y ESCRITURA", icon: "edit-3", desc: "Consulta y crea/modifica elementos de la aplicación." },
    { id: "DELEGADO", name: "DELEGADO", icon: "share-2", desc: "Actúa en nombre de otro usuario o servicio, dentro del contexto." },
  ];

  public readonly CTX_TODOS = "__TODOS__";
  public readonly APP_TODAS = "__TODAS__";

  public dominioContextos: { id: string; name: string }[] = [
    { id: "__TODOS__", name: "TODOS LOS CONTEXTOS" },
    { id: "MONITOREO_SOCKETS", name: "MONITOREO_SOCKETS" },
    { id: "AUDITORIA", name: "AUDITORIA" },
    { id: "CONSULTA_DIRECTA", name: "CONSULTA_DIRECTA" },
    { id: "GESTION_API", name: "GESTION_API" },
    { id: "BITACORAS", name: "BITACORAS" },
    { id: "SENSORES", name: "SENSORES" },
    { id: "GESTION_FUNCIONES", name: "GESTION_FUNCIONES" },
  ];

  public dominioModoCtrl = new FormControl<string>("SIN_DOMINIO");
  public dominioAppCtrl = new FormControl<string | null>(null);
  public dominioAccesoCtrl = new FormControl<string>("SOLO_LECTURA");
  public dominioContextoCtrl = new FormControl<string[]>([]);
  public dominioSistemas: SistemaAutorizado[] = [];

  get dominioActivo(): boolean {
    return (this.dominioModoCtrl.value || "SIN_DOMINIO") !== "SIN_DOMINIO";
  }

  get dominioModoInfo() {
    return (
      this.dominioModos.find((m) => m.id === this.dominioModoCtrl.value) ||
      this.dominioModos[0]
    );
  }

  /** Todas las aplicaciones; se pueden volver a elegir para actualizar alcance y sumar contextos. */
  // Array estable (no getter): ng-select pierde los clics si los items cambian en cada ciclo.
  public dominioAppsOpciones: any[] = [];

  /** Independiente del paso 2 (xaplicacionCtrl): solo lee lstAplicacion. */
  refrescarAppsDominio(): void {
    const esRoot = this.dominioService.isRoot();
    const usados = new Set(this.dominioSistemas.map((s) => s.id));
    const appsMapped = (this.lstAplicacion || []).map((a) => ({
      id: a.id,
      nombre: a.nombre,
      yaAgregada: usados.has(a.id),
      disabled: esRoot ? false : !this.dominioService.canWriteApp(a),
    }));
    this.dominioAppsOpciones = esRoot
      ? [
          {
            id: this.APP_TODAS,
            nombre: "TODAS LAS APLICACIONES",
            todas: true,
            disabled: false,
          },
          ...appsMapped,
        ]
      : appsMapped;
  }

  /** addTag de ng-select: crea un contexto normalizado y lo registra en la lista. */
  crearContexto = (term: string) => {
    const id = this.normalizarContexto(term);
    if (id && !this.dominioContextos.some((c) => c.id === id)) {
      this.dominioContextos = [...this.dominioContextos, { id, name: id }];
    }
    return { id, name: id };
  };

  private ctxCache = new Map<string, string[]>();

  /** Referencia estable por texto: evita que [ngModel] reciba un array nuevo en cada ciclo (NG0103). */
  contextosSel(v: string | null | undefined): string[] {
    const key = v || "";
    let arr = this.ctxCache.get(key);
    if (!arr) {
      arr = this.splitContextos(key);
      this.ctxCache.set(key, arr);
    }
    return arr;
  }

  splitContextos(v: string | null | undefined): string[] {
    return (v || "")
      .split(",")
      .map((x) => this.normalizarContexto(x))
      .filter(Boolean);
  }

  private joinContextos(v: any): string {
    let arr: any[] = Array.isArray(v) ? v : v ? [v] : [];
    if (arr.some((x) => this.normalizarContexto(x) === this.CTX_TODOS)) {
      arr = this.dominioContextos
        .filter((c) => c.id !== this.CTX_TODOS)
        .map((c) => c.id);
    }
    return Array.from(
      new Set(arr.map((x) => this.normalizarContexto(x)).filter(Boolean)),
    ).join(", ");
  }

  get dominioValido(): boolean {
    if (!this.dominioActivo) return true;
    return this.dominioSistemas.length > 0;
  }

  nombreAplicacion(id: string): string {
    return this.getAplication(id)?.nombre || "";
  }

  accesoInfo(id: string) {
    return this.dominioAccesos.find((a) => a.id === id);
  }

  onDominioModoChange(): void {
    this.hasUnsavedChanges = true;
    if (!this.dominioActivo) {
      this.dominioSistemas = [];
    }
    this.refrescarAppsDominio();
  }

  agregarSistemaDominio(): void {
    const esRoot = this.dominioService.isRoot();
    const id0 = (this.dominioAppCtrl.value || "").toString().trim();
    const ids = id0 === this.APP_TODAS
      ? (this.lstAplicacion || [])
          .filter((a) => esRoot || this.dominioService.canWriteApp(a))
          .map((a) => a.id)
          .filter(Boolean)
      : id0
        ? [id0]
        : [];
    if (ids.length === 0) {
      this.utilservice.AlertMini("top-end", "error", "Seleccione una aplicación", 3000);
      return;
    }
    const acceso = this.dominioAccesoCtrl.value || "SOLO_LECTURA";
    const nuevos = this.splitContextos(
      this.joinContextos(this.dominioContextoCtrl.value),
    );
    let lista = [...this.dominioSistemas];
    let actualizadas = 0;
    for (const id of ids) {
      const idx = lista.findIndex((s) => s.id === id);
      if (idx >= 0) {
        // Ya existe: se actualiza el alcance y se suman los contextos.
        const { contexto, ...resto } = lista[idx];
        const unidos = this.joinContextos([
          ...this.splitContextos(contexto),
          ...nuevos,
        ]);
        lista[idx] = { ...resto, acceso, ...(unidos ? { contexto: unidos } : {}) };
        actualizadas++;
      } else {
        lista.push({
          id,
          acceso,
          ...(nuevos.length ? { contexto: nuevos.join(", ") } : {}),
        });
      }
    }
    this.dominioSistemas = lista;
    this.hasUnsavedChanges = true;
    this.dominioAppCtrl.setValue(null);
    this.dominioContextoCtrl.setValue([]);
    this.refrescarAppsDominio();
    if (actualizadas > 0) {
      this.utilservice.AlertMini("top-end", "success", `${ids.length - actualizadas} agregada(s), ${actualizadas} actualizada(s)`, 2500);
    }
  }

  quitarSistemaDominio(i: number): void {
    const item = this.dominioSistemas[i];
    if (!item) return;
    Swal.fire({
      title: "¿Está seguro?",
      html: `Se quitará <b>${item.id}</b> del dominio del usuario.`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#b94a48",
      cancelButtonColor: "#82868b",
      confirmButtonText: "Sí, quitar",
      cancelButtonText: "Cancelar",
    }).then((r) => {
      if (!r.isConfirmed) return;
      this.dominioSistemas = this.dominioSistemas.filter((x) => x.id !== item.id);
      this.hasUnsavedChanges = true;
      this.refrescarAppsDominio();
      this.cdr.detectChanges();
    });
  }

  cambiarAccesoDominio(i: number, acceso: string): void {
    this.dominioSistemas = this.dominioSistemas.map((s, idx) =>
      idx === i ? { ...s, acceso } : s,
    );
    this.hasUnsavedChanges = true;
  }

  cambiarContextoDominio(i: number, valor: any): void {
    const ctx = this.joinContextos(valor);
    this.dominioSistemas = this.dominioSistemas.map((s, idx) => {
      if (idx !== i) return s;
      const { contexto, ...resto } = s;
      return ctx ? { ...resto, contexto: ctx } : resto;
    });
    this.hasUnsavedChanges = true;
  }

  private normalizarContexto(v: any): string {
    const raw = typeof v === "object" && v !== null ? v.id || v.name : v;
    return (raw || "")
      .toString()
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "_");
  }

  /** Equivale a Normalizar() del backend: null si no hay modo ni sistemas. */
  construirDominio(): DominioUsuario | null {
    const modo = (this.dominioModoCtrl.value || "SIN_DOMINIO") as string;
    if (modo === "SIN_DOMINIO") return null;
    const vistos = new Set<string>();
    const sistemas: SistemaAutorizado[] = [];
    for (const s of this.dominioSistemas) {
      const id = (s.id || "").trim();
      if (!id || vistos.has(id)) continue;
      vistos.add(id);
      const item: SistemaAutorizado = {
        id,
        acceso: (s.acceso || "SOLO_LECTURA").trim().toUpperCase(),
      };
      const ctx = this.joinContextos((s.contexto || "").split(","));
      if (ctx) item.contexto = ctx;
      sistemas.push(item);
    }
    return { modo: modo.toUpperCase(), sistemas_autorizados: sistemas };
  }

  cargarDominio(d: DominioUsuario | null | undefined): void {
    const modo = (d?.modo || "").toString().trim().toUpperCase();
    this.dominioSistemas = (d?.sistemas_autorizados || []).map((s) => ({
      id: s.id,
      acceso: (s.acceso || "SOLO_LECTURA").toUpperCase(),
      ...(s.contexto ? { contexto: s.contexto.toUpperCase() } : {}),
    }));
    this.dominioSistemas.forEach((s) =>
      this.splitContextos(s.contexto).forEach((c) => this.crearContexto(c)),
    );
    this.refrescarAppsDominio();
    this.dominioModoCtrl.setValue(
      d && (modo || this.dominioSistemas.length) ? "FEDERADO" : "SIN_DOMINIO",
    );
  }

  public lstmultiplesesion = [
    { id: false, name: "NO" },
    { id: true, name: "SI" },
  ];

  public respaldo = [
    { id: 1, name: "SI" },
    { id: 0, name: "NO" },
  ];

  public estatus = [
    { id: 1, name: "ACTIVO" },
    { id: 0, name: "INACTIVO" },
  ];

  public formato = [
    { id: "1", name: "SHA256" },
    { id: "2", name: "MD5" },
  ];

  public duracion = [
    { id: 1, name: "Segundos" },
    { id: 60, name: "Minutos" },
    { id: 3600, name: "Horas" },
  ];

  public sesion = [
    { id: 30, name: "30 días" },
    { id: 60, name: "60 días" },
    { id: 90, name: "90 días" },
    { id: 180, name: "180 días" },
    { id: 365, name: "365 días" },
  ];

  public traza = [
    { id: "BAJA", name: "BAJA" }, //CONEXIONES
    { id: "MEDIA", name: "MEDIA" }, //CONEXION - PETIONES ACCIONES I,U,R,D
    { id: "ALTA", name: "ALTA" }, //CONEXION - PETIONES ACCIONES I,U,R,D / SELECT CAPTURAR
  ];

  public nivelesTrazabilidad = [
    {
      id: 1,
      name: "1: Bajo",
      shortLabel: "Bajo",
      badgeClass: "badge-light-info",
      color: "#00cfe8",
      desc: "Guarda datos de la API que es consultada por el usuario.",
      example: "Ej: Usuario, IP, Fecha y Endpoint (/api/consulta).",
    },
    {
      id: 2,
      name: "2: Medio",
      shortLabel: "Medio",
      badgeClass: "badge-light-warning",
      color: "#ff9f43",
      desc: "Guarda la API consultada más el Query utilizado.",
      example: "Ej: Nivel 1 + Parámetros / Query ejecutado (SELECT / Payload).",
    },
    {
      id: 3,
      name: "3: Alto",
      shortLabel: "Alto",
      badgeClass: "badge-light-danger",
      color: "#ea5455",
      desc: "Guarda todas las anteriores más las respuestas.",
      example: "Ej: Nivel 2 + Respuesta completa devuelta por el servidor.",
    },
  ];

  public dataOficina = [{ id: "TODAS", name: "TODAS" }];

  public dataRegional = [{ id: "TODAS", name: "TODAS" }];

  public codigosTelefono = [
    { id: "0412", name: "0412" },
    { id: "0422", name: "0422" },
    { id: "0414", name: "0414" },
    { id: "0424", name: "0424" },
    { id: "0416", name: "0416" },
    { id: "0426", name: "0426" },
    { id: "0212", name: "0212" },
    { id: "0241", name: "0241" },
    { id: "0243", name: "0243" },
    { id: "0251", name: "0251" },
    { id: "0261", name: "0261" },
    { id: "0281", name: "0281" },
    { id: "0286", name: "0286" },
    { id: "0295", name: "0295" },
  ];

  public Rol: SRol = {
    id: "",
    descripcion: "",
    Menu: [],
  };

  public Menu: SMenu = {
    url: "",
    js: "",
    icono: "",
    descripcion: "",
    nombre: "",
    accion: "",
    clase: "",
    color: "",
    Privilegios: [],
    SubMenu: [],
  };

  public Aplicacion: SAplicacion = {
    id: "",
    nombre: "",
    url: "",
    comentario: "",
    version: "",
    autor: "",
    perfil: "",
    traza: "",
    estatus: 0,
    tiempo: "",
    Rol: {
      id: "",
      descripcion: "",
      Menu: [],
    },
  };

  public ldap: boolean = false;
  public activedirectory = false;
  public property = false;
  public tiempoduracion = "0";
  public descripcion: string = "";
  public lstAplicacion: SAplicacion[] = [];
  public Privilegios: SPrivilegios = {
    metodo: "",
    descripcion: "",
    accion: "",
    directivas: "",
    endpoint: "",
    funcion: "",
  };

  public lstPerfil = [];
  public lstEndPoint = [];
  public dataUsers = [];
  public lstUsersApp = [];
  public temprowData = [];

  /** FormArray sincronizado con dataUsers para el toggle estatus */
  public userStatusArray = new FormArray<FormControl<boolean>>([]);
  private userStatusSub?: any;

  public xaplicacion = "";
  public xperfil = "";
  public xtraza = "BAJA";
  public ntraza = 1;

  public xoficina: any = [{ id: "TODAS", name: "TODAS" }];
  public xregional: any = "TODAS";

  public bEndPoint = false;
  public showClave = false;
  public bChangePassword = false;
  public blockEdit: string = "false";
  public blockEditApp: string = "false";
  public bEliminarAllProfile: boolean = false;
  public hasUnsavedChanges: boolean = false;

  public isBDV: boolean = false;

  public configuracion: IConfiguracion;
  public reglasMemoria: Record<string, IConfiguracion> = {};
  public reglaActivaAppId: string = environment.ID;
  public isLoadingRegla: boolean = false;
  @ViewChild("ModalReglasApp") modalReglasAppRef?: TemplateRef<any>;
  public reglaPreviewAppId: string = environment.ID;
  public reglaPreviewAppCtrl = new FormControl(environment.ID);
  public reglaPreviewConfig: IConfiguracion | null = null;
  public lstAppsParaReglas: any[] = [
    {
      id: environment.ID,
      nombre: "Sandra Server - UI Consola (Por defecto)",
      name: `${environment.ID}  (Por defecto)`,
    },
  ];

  private actualizarAppsParaReglas(): void {
    const lista = Array.isArray(this.lstAplicacion)
      ? [...this.lstAplicacion]
      : [];
    const idx = lista.findIndex((a) => a.id === environment.ID);
    if (idx > 0) {
      const [consola] = lista.splice(idx, 1);
      lista.unshift(consola);
    } else if (idx === -1) {
      lista.unshift({
        id: environment.ID,
        nombre: "Sandra Server - UI Consola (Por defecto)",
        name: `${environment.ID}  (Por defecto)`,
      } as any);
    }
    this.lstAppsParaReglas = lista;
  }

  public profileData: any;
  public usuarioSave: boolean = false;
  public isEmailInvalid: boolean = false;
  // Password Strength properties
  public loginPrefixError: string | null = null;
  public passwordStrength: number = 0;
  public passwordStrengthLabel: string = "Sin seguridad";
  public passwordStrengthColor: string = "";
  public passwordStrengthWidth: number = 0;
  public isPasswordInvalid: boolean = false;

  public endpointEstados: string = "";
  public endpointOficinas: string = "";

  public xsesion: string = "";

  // Reactive Form Controls
  public iUserTipoaccesoCtrl = new FormControl(1);
  public iUserRespaldoCtrl = new FormControl(0);
  public iUserEndpointCtrl = new FormControl({ value: "", disabled: true });
  public iUserLoginCtrl = new FormControl("");
  public iUserClaveCtrl = new FormControl("");
  public iUserEncriptamientoCtrl = new FormControl("");
  public iUserCedulaCtrl = new FormControl("");
  public iUserNombreCtrl = new FormControl("");
  public iUserDescripcionCtrl = new FormControl("");
  public iUserEstatusCtrl = new FormControl(1);
  public iUserVigenciaCtrl = new FormControl(180);
  public iUserCorreoCtrl = new FormControl("");
  public iUserNivelCtrl = new FormControl(1);
  public showTrazaHelp: boolean = false;

  get selectedNivelInfo() {
    const val = Number(this.iUserNivelCtrl.value ?? this.iUser.nivel ?? 1);
    return (
      this.nivelesTrazabilidad.find((n) => n.id === val) ||
      this.nivelesTrazabilidad[0]
    );
  }

  get userLifeInfo() {
    const isEditing =
      this.usuarioSave ||
      this.blockEdit === "disabled" ||
      window.sessionStorage.getItem("validator") != undefined;
    const firma: any = this.usuario?.firmadigital;
    if (!isEditing || !firma || !firma.tiempo) return null;

    const rawTiempo = firma.tiempo?.$date || firma.tiempo;
    const fechaInicio = new Date(rawTiempo);
    if (isNaN(fechaInicio.getTime())) return null;

    const diasVigencia = Number(
      this.iUserVigenciaCtrl.value ??
        firma.vigencia ??
        this.iUser.vigencia ??
        180,
    );
    const fechaVencimiento = new Date(
      fechaInicio.getTime() + diasVigencia * 24 * 60 * 60 * 1000,
    );
    const diffMs = fechaVencimiento.getTime() - Date.now();
    const diasRestantes = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    const porcentaje =
      diasVigencia > 0
        ? Math.min(
            100,
            Math.max(0, Math.round((diasRestantes / diasVigencia) * 100)),
          )
        : 0;

    let statusClass = "life-success";
    let label = `${diasRestantes} días restantes`;

    if (diasRestantes <= 0) {
      statusClass = "life-danger";
      label =
        diasRestantes === 0
          ? "Vence hoy"
          : `Vencido hace ${Math.abs(diasRestantes)} días`;
    } else if (diasRestantes <= 15) {
      statusClass = "life-warning";
      label = `Por vencer (${diasRestantes} días)`;
    }

    return {
      fechaInicio,
      fechaVencimiento,
      diasVigencia,
      diasRestantes,
      porcentaje,
      statusClass,
      label,
    };
  }
  public descripcionCtrl = new FormControl("");
  public iUserDuraciontextoCtrl = new FormControl(60);
  public iUserDuraciontiempoCtrl = new FormControl(5);
  public xregionalCtrl = new FormControl("TODAS");
  public xoficinaCtrl = new FormControl<any[]>([
    { id: "TODAS", name: "TODAS" },
  ]);
  public iUserTelCodigoCtrl = new FormControl("0412");
  public iUserTelNumeroCtrl = new FormControl("");
  public multiplesesionCtrl = new FormControl(false);
  public xaplicacionCtrl = new FormControl("");
  public xperfilCtrl = new FormControl("");
  public xtrazaCtrl = new FormControl("BAJA");

  public lstReglasApp: any[] = [];

  constructor(
    private router: Router,
    private apiService: ApiService,
    private utilservice: UtilService,
    private userService: UserService,
    private sha256: Sha256Service,
    private modalService: NgbModal,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone,
    public dominioService: DominioService,
  ) {
    this.userService.iniciarObjeto();
    this.CargarListaEndPoint();
  }

  volverALista(): void {
    this.router.navigate(['/security/user-list']);
  }

  async ngOnInit() {
    this.isBDV = this.apiService.ConsultaSistemaBDV();

    this.contentHeader = {
      headerTitle: "Gestión de Usuarios",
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
            name: "Seguridad",
            isLink: false,
          },
          {
            name: "Crear Usuarios",
            isLink: false,
          },
        ],
      },
    };

    await this.CargarListaAplicaciones();
    let acceso = 1;
    this.iUser.tipoacceso = acceso;
    this.selTipoAcceso(acceso);
    this.iUser.encriptamiento = "1";
    this.syncFormControlsFromUser();

    await this.cargarConfiguracionApp();
  }

  cargaReglasGenerale() {
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = "_SYS_CSchemaApp"; // Asumiendo que esta es tu función de backend
    this.xAPI.parametros = "";
    this.xAPI.valores = {};

    this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        if (data != null) {
          if (data.length > 0) {
            this.lstReglasApp = data;
          }
        }
      },
      (error) => {
        console.error(
          "Error al cargar la configuración de la aplicación:",
          error,
        );
      },
    );
  }

  cargarConfiguracionApp(
    appId: string = environment.ID,
    forzarAplicarTrazas: boolean = false,
  ) {
    const targetAppId = appId || environment.ID;

    if (this.reglasMemoria[targetAppId]) {
      this.aplicarReglaAConfiguracion(
        this.reglasMemoria[targetAppId],
        targetAppId,
        forzarAplicarTrazas,
      );
      return;
    }

    this.isLoadingRegla = true;
    const xAPI = {} as IAPICore;
    xAPI.funcion = environment.functions.CONSULTAR_CONFIGURACION_APP;
    xAPI.parametros = targetAppId;
    xAPI.valores = {};

    this.apiService.Ejecutar(xAPI).subscribe(
      (data) => {
        this.isLoadingRegla = false;
        if (data != null && data.length > 0) {
          this.reglasMemoria[targetAppId] = data[0];
          this.aplicarReglaAConfiguracion(
            data[0],
            targetAppId,
            forzarAplicarTrazas,
          );
        } else {
          this.consultarRegionales();
        }
      },
      (error) => {
        this.isLoadingRegla = false;
        console.error(
          "Error al cargar la configuración de la aplicación:",
          error,
        );
      },
    );
  }

  aplicarReglaAConfiguracion(
    config: IConfiguracion,
    appId: string = environment.ID,
    forzarAplicarTrazas: boolean = false,
  ) {
    if (!config) return;
    this.configuracion = config;
    this.reglaActivaAppId = appId;

    const usuario: any = window.sessionStorage.getItem("validator");
    const isEditingUser = usuario != undefined;

    if (forzarAplicarTrazas || !isEditingUser) {
      const epSelected =
        this.iUser.tipoacceso === 2
          ? config.endpoints?.directorioActivo || config.endpoints?.login || ""
          : config.endpoints?.login || "";
      this.iUser.endpoint = epSelected;
      this.iUserEndpointCtrl.setValue(epSelected);

      if (config.sesion) {
        this.iUser.duraciontiempo = this.convertirSesionAMinutos(
          config.sesion.tiempo,
          config.sesion.unidad,
        );
        this.iUserDuraciontiempoCtrl.setValue(this.iUser.duraciontiempo);
      }
    }

    this.endpointOficinas = config.endpoints?.oficinas || "";
    this.endpointEstados = config.endpoints?.estados || "";

    if (forzarAplicarTrazas || !isEditingUser) {
      this.ntraza = this.getTraza(config.traza?.nivel);
      this.xtraza = this.normalizeTrazaLabel(config.traza?.nivel);
      this.iUser.nivel = this.ntraza;
      this.iUserNivelCtrl.setValue(this.ntraza);
      this.xtrazaCtrl.setValue(this.xtraza);
    }

    this.consultarRegionales();
  }

  precargarReglasEnMemoria() {
    const apps = this.lstAppsParaReglas;
    apps.forEach((app) => {
      const appId = app?.id;
      if (!appId || this.reglasMemoria[appId]) return;

      const xAPI = {} as IAPICore;
      xAPI.funcion = environment.functions.CONSULTAR_CONFIGURACION_APP;
      xAPI.parametros = appId;
      xAPI.valores = {};

      this.apiService.Ejecutar(xAPI).subscribe({
        next: (data) => {
          if (data && data.length > 0) {
            this.reglasMemoria[appId] = data[0];
          }
        },
        error: () => {},
      });
    });
  }

  convertirSesionAMinutos(tiempo: any, unidad?: string): number {
    const val = Number(tiempo);
    if (isNaN(val) || val <= 0) return 5;
    const unit = (unidad || "segundos").toString().toLowerCase().trim();
    switch (unit) {
      case "horas":
      case "hora":
        return Math.max(1, Math.round(val * 60));
      case "minutos":
      case "minuto":
        return Math.max(1, Math.round(val));
      case "segundos":
      case "segundo":
      default:
        return Math.max(1, Math.round(val / 60));
    }
  }

  exportTime(tiemp: string): number {
    let xtime = 0;
    switch (tiemp) {
      case "segundos":
        xtime = 1;
        break;
      case "minutos":
        xtime = 60;
        break;
      case "horas":
        xtime = 3600;
        break;
    }
    return xtime;
  }

  cargarUsuario(usuario: Usuario): IUser {
    // Mapeo de propiedades directas
    this.iUser.cedula = usuario.cedula;
    this.iUser.login = usuario.login;
    this.iUser.nombre = usuario.nombre;
    this.iUser.descripcion = usuario.descripcion;
    this.descripcion = usuario.observaciones;
    this.iUser.correo = usuario.correo;
    this.iUser.telefono = usuario.telefono ?? "";
    this.iUser.estatus = usuario.estatus;
    this.iUser.endpoint = (usuario.endpoint || "").toString().trim();

    // Mapeo de propiedades con nombres diferentes (basado en getUserApp)
    this.iUser.cargo = usuario.cargo;
    this.iUser.oficina = usuario.sucursal;
    this.iUser.regional = usuario.direccion;
    this.iUser.multiplesesion =
      usuario.multiplesesion != undefined ? usuario.multiplesesion : false;

    this.xregional = usuario.direccion;
    this.xoficina = this.normalizeOficinaArray(usuario.sucursal);
    this.multiplesesion =
      usuario.multiplesesion != undefined ? usuario.multiplesesion : false;

    // Selección automática de tipo de acceso verificando tipoacceso y endpoint existente
    const tipoAccesoResuelto = this.resolveTipoAccesoFromUsuario(usuario);
    this.selTipoAcceso(tipoAccesoResuelto);

    // Mapeo de propiedades anidadas en 'firmadigital'
    if (usuario.firmadigital) {
      this.iUser.vigencia = usuario.firmadigital.vigencia;
      this.iUser.duraciontiempo = Number(usuario.firmadigital.duracion ?? 5);
      this.xsesion = usuario.firmadigital.sesion;
      const rawNivel = usuario.firmadigital.nivel;
      this.iUser.nivel = this.getTraza(rawNivel);
      this.ntraza = this.iUser.nivel;
    } else {
      this.iUser.duraciontiempo = 5;
      this.iUser.nivel = 1;
      this.ntraza = 1;
    }

    this.cargarDominio(usuario.Dominio);

    // No se mapea la clave para evitar mostrar el hash. Se debe ingresar una nueva si se desea cambiar.
    this.iUser.clave = "";
    // this.dataUsers = usuario.Aplicacion;
    this.tk_loadProfile(usuario);
    this.syncFormControlsFromUser();

    return this.iUser;
  }

  tk_loadProfile(usuario: Usuario) {
    this.lstUsersApp = [];
    (usuario.Aplicacion || []).forEach((usr) => {
      let url = "";
      let xapp = this.getAplication(usr.id);
      let xprof =
        this.getProfile(usr.perfil) ||
        (usr.Rol
          ? {
              id: usr.Rol.id,
              nombre: usr.perfil,
              descripcion: usr.Rol.descripcion,
              Rol: usr.Rol,
            }
          : undefined);

      if (xapp !== undefined) {
        url = xapp.url;
      } else {
        this.blockEditApp = "false";
      }

      let app = {
        id: usr.id,
        idapp: xapp,
        idper: xprof,
        firmadigital: usuario.firmadigital,
        traza: usuario.Perfil?.traza,
        nombre: usr.nombre,
        perfil: usr.perfil,
        estatus: usr.estatus,
        tiempo: usr.tiempo,
        url: url,
        XPerfil: usuario.Perfil,
      };

      this.lstUsersApp.push(app);
    });
    this.dataUsers = this.lstUsersApp;
    this.rebuildStatusArray();
  }
  selDuracion(e) {
    if (e == 3) {
      this.tiempoduracion = "0";
    }
  }

  onNivelTrazabilidadChange(e: any) {
    const val = typeof e === "object" && e !== null ? e.id : e;
    const nivel = this.getTraza(val);
    this.iUser.nivel = nivel;
    this.ntraza = nivel;
    this.xtraza = this.normalizeTrazaLabel(nivel);
    this.xtrazaCtrl.setValue(this.xtraza);
  }

  onTipoAccesoChange(e: any) {
    const val = typeof e === "object" && e !== null ? e.id : e;
    this.selTipoAcceso(val);
    if (val !== 1) {
      this.abrirModalReglasApp();
    }
  }

  abrirModalReglasApp() {
    if (!this.modalReglasAppRef) return;
    this.actualizarAppsParaReglas();
    this.reglaPreviewAppId = this.reglaActivaAppId || environment.ID;
    this.reglaPreviewAppCtrl.setValue(this.reglaPreviewAppId, {
      emitEvent: false,
    });
    this.onPreviewReglaAppChange(this.reglaPreviewAppId);
    this.modalService.open(this.modalReglasAppRef, {
      centered: true,
      size: "md",
      backdrop: "static",
    });
  }

  onPreviewReglaAppChange(appOrId: any) {
    const rawId =
      typeof appOrId === "object" && appOrId !== null ? appOrId.id : appOrId;
    const targetId = rawId || environment.ID;
    this.reglaPreviewAppId = targetId;

    if (this.reglasMemoria[targetId]) {
      this.reglaPreviewConfig = this.reglasMemoria[targetId];
      return;
    }

    this.reglaPreviewConfig = null;
    this.isLoadingRegla = true;
    const xAPI = {} as IAPICore;
    xAPI.funcion = environment.functions.CONSULTAR_CONFIGURACION_APP;
    xAPI.parametros = targetId;
    xAPI.valores = {};

    this.apiService.Ejecutar(xAPI).subscribe({
      next: (data) => {
        this.isLoadingRegla = false;
        if (data && data.length > 0) {
          this.reglasMemoria[targetId] = data[0];
          this.reglaPreviewConfig = data[0];
        }
      },
      error: () => {
        this.isLoadingRegla = false;
      },
    });
  }

  aplicarReglaSeleccionada(modal: any) {
    if (this.reglaPreviewConfig) {
      this.aplicarReglaAConfiguracion(
        this.reglaPreviewConfig,
        this.reglaPreviewAppId,
        true,
      );
      this.utilservice.AlertMini(
        "top-end",
        "success",
        `Reglas cargadas desde ${this.reglaPreviewAppId}`,
        2500,
      );
    } else {
      this.cargarConfiguracionApp(this.reglaPreviewAppId, true);
    }
    modal.close();
  }

  private resolveTipoAccesoFromUsuario(usuario: any): number {
    const ep = (usuario?.endpoint || "").toString().trim().toLowerCase();
    const rawTipo = (usuario?.tipoacceso ?? "").toString().trim().toUpperCase();

    if (
      ep.startsWith("sdr-ldaps") ||
      ep.startsWith("sdr-ldap") ||
      ep.startsWith("ldaps://") ||
      ep.startsWith("ldap://")
    ) {
      return 2;
    }
    if (ep.startsWith("https") || ep.startsWith("http")) {
      return 3;
    }

    if (rawTipo === "2" || rawTipo.includes("LDAP")) {
      return 2;
    }
    if (rawTipo === "3" || rawTipo === "AD" || rawTipo.includes("ACTIVE DIRECTORY")) {
      return 3;
    }

    // Si existe un endpoint configurado aunque no coincida con prefijos estándar, preservarlo bajo AD (3)
    if (ep.length > 0) {
      return 3;
    }

    return 1;
  }

  selTipoAcceso(e) {
    const val = typeof e === "object" && e !== null ? e.id : e;
    this.iUser.tipoacceso = val;
    if (this.iUserTipoaccesoCtrl && this.iUserTipoaccesoCtrl.value !== val) {
      this.iUserTipoaccesoCtrl.setValue(val, { emitEvent: false });
    }
    switch (val) {
      case 1:
        this.property = true;
        this.ldap = false;
        this.activedirectory = false;
        break;
      case 2:
        this.property = false;
        this.ldap = true;
        this.activedirectory = true;
        break;
      case 3:
        this.property = false;
        this.ldap = true;
        this.activedirectory = false;
        break;
      default:
        this.property = false;
        this.ldap = false;
        this.activedirectory = false;
        break;
    }
    this.syncDisabledStates();
  }

  onFocusedRegional(item) {}

  async CargarListaEndPoint() {
    this.lstEndPoint = [];
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.LISTAR_ENDPOINT;
    this.xAPI.parametros = "";
    await this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        if (data != undefined && data != null) {
          let ends = data[0].usuariosValidos;
          ends.forEach((e) => {
            this.lstEndPoint.push({ name: e.endpoint, id: e.endpoint });
          });

          this.lstEndPoint.push({ name: "Crear Nuevo", id: "CN" });
        } else {
          this.bEndPoint = true;
          if (
            window.sessionStorage.getItem("validator") == undefined &&
            !this.iUser.endpoint
          ) {
            this.iUser.endpoint = "";
          }
        }
      },
      (error) => {
        console.log(error);
      },
    );
  }

  selEndPoint(e) {
    if (this.iUser.endpoint == "CN") {
      this.bEndPoint = true;
      this.iUser.endpoint = "";
    }
  }

  async CargarListaAplicaciones() {
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.CONSULTAR_APLICACIONES;
    this.xAPI.parametros = "";
    await this.apiService.Ejecutar(this.xAPI).subscribe(
      async (data) => {
        const esRoot = this.dominioService.isRoot();
        const raw = Array.isArray(data) ? data : [];
        const filtradas = esRoot
          ? raw
          : this.dominioService.filterByDominio(raw, (e) => e);
        this.lstAplicacion = filtradas.map((e) => {
          e.name = `${e.id}  (${e.nombre})`;
          e.disabled = esRoot ? false : !this.dominioService.canWriteApp(e);
          return e;
        });
        this.actualizarAppsParaReglas();
        this.refrescarAppsDominio();
        this.precargarReglasEnMemoria();

        let usuario: any = window.sessionStorage.getItem("validator");

        if (usuario != undefined) {
          this.usuario = JSON.parse(usuario);
          this.xaplicacion = this.usuario.sistema;
          await this.selPerfil(this.usuario.sistema, true);
          this.usuarioSave = true;
        }
      },
      (error) => {
        console.log(error);
      },
    );
  }

  selPerfil(e: any, isInitialLoad: boolean = false) {
    try {
      const codPerfil =
        typeof e === "object" && e !== null
          ? e.id
          : (e ?? this.xaplicacionCtrl.value);
      this.xaplicacion = codPerfil || "";

      if (!isInitialLoad) {
        this.xperfil = "";
        this.xperfilCtrl.setValue(null);
      }

      if (!codPerfil) {
        this.lstPerfil = [];
        let usuario = window.sessionStorage.getItem("validator");
        if (isInitialLoad && usuario != undefined) {
          this.blockEdit = "disabled";
          this.blockEditApp =
            this.usuario.Aplicacion?.length > 0 ? "disabled" : "false";
          if (!this.bEliminarAllProfile) {
            if (
              this.usuario.endpoint == undefined ||
              this.usuario.endpoint == ""
            ) {
              this.iUser.tipoacceso = 1;
              this.selTipoAcceso(1);
            }
            this.cargarUsuario(this.usuario);
          } else {
            this.blockEditApp = "false";
            this.syncDisabledStates();
          }
        }
        return;
      }

      this.xAPI = {} as IAPICore;
      this.xAPI.funcion = environment.functions.OBTENER_PERFILES_POR_APLICACION;
      this.xAPI.parametros = codPerfil;
      this.apiService.Ejecutar(this.xAPI).subscribe(
        (data) => {
          this.lstPerfil = data != undefined && data != null ? data : [];

          let usuario = window.sessionStorage.getItem("validator");
          if (isInitialLoad && usuario != undefined) {
            this.blockEdit = "disabled";
            this.blockEditApp =
              this.usuario.Aplicacion.length > 0 ? "disabled" : "false";

            if (!this.bEliminarAllProfile) {
              if (
                this.usuario.endpoint == undefined ||
                this.usuario.endpoint == ""
              ) {
                this.iUser.tipoacceso = 1;
                this.selTipoAcceso(1);
              }
              this.cargarUsuario(this.usuario);
            } else {
              this.blockEditApp = "false";
              this.syncDisabledStates();
            }
          }
        },
        (error) => {
          console.log(error);
        },
      );
    } catch (error) {
      console.error("Errores varios: ", error);
    }
  }

  getAplication(id) {
    return this.lstAplicacion.find((item) => item.id == id);
  }

  getProfile(nombre) {
    return this.lstPerfil.find((item) => item.nombre == nombre);
  }

  async getUserApp() {
    this.syncUserFromFormControls();
    let apps: any = {};
    let lstApp: SAplicacion[] = [];

    await this.lstUsersApp.forEach(async (appx) => {
      apps = appx;
      let rol: SRol = {
        id: appx.idper.id,
        descripcion: appx.idper.Rol.descripcion,
        Menu: appx.idper.Rol.Menu,
      };

      let xapps: SAplicacion = {
        autor: appx.idapp.autor,
        id: appx.id,
        nombre: appx.idapp.nombre,
        version: appx.idapp.version,
        url: appx.idapp.url,
        perfil: appx.perfil,
        traza: this.normalizeTrazaLabel(
          appx.XPerfil == undefined ? appx.traza : appx.XPerfil.traza,
        ),
        estatus: appx.estatus,
        comentario: "Generado por sistema",
        tiempo: appx.tiempo,
        Rol: rol,
      };
      lstApp.push(xapps);
    });

    const nivelSeleccionado = this.getTraza(this.iUser.nivel);
    this.usuario.Perfil.id = apps.idper == undefined ? "" : apps.idper.id;
    this.usuario.Perfil.descripcion = apps.perfil;
    this.usuario.Perfil.traza = this.normalizeTrazaLabel(
      apps.traza || nivelSeleccionado,
    );
    this.usuario.cedula = this.iUser.cedula;
    this.usuario.login = this.iUser.login;
    this.usuario.nombre = this.iUser.nombre;
    this.usuario.descripcion = this.iUser.descripcion;
    this.usuario.correo = this.iUser.correo;
    this.usuario.telefono = this.iUser.telefono ?? "";
    this.usuario.cargo = this.iUser.descripcion;
    this.usuario.observaciones = this.descripcion;
    this.usuario.endpoint =
      this.iUser.tipoacceso == 3 || this.iUser.tipoacceso == 2
        ? this.iUser.endpoint
        : "";
    if (Array.isArray(this.xoficina)) {
      this.usuario.sucursal = this.xoficina
        .map((x: any) =>
          typeof x === "object" && x !== null ? x.name || x.id : x,
        )
        .filter(Boolean)
        .join(", ");
    } else {
      this.usuario.sucursal =
        this.xoficina?.name != undefined
          ? this.xoficina.name
          : this.xoficina || "";
    }
    this.usuario.direccion =
      this.xregional.name != undefined ? this.xregional.name : this.xregional;
    this.usuario.estatus = this.iUser.estatus;
    console.log("this.multiplesesion", this.multiplesesion);
    this.usuario.multiplesesion =
      this.multiplesesion.id != undefined
        ? this.multiplesesion.id
        : this.multiplesesion;

    this.usuario.Dominio = this.construirDominio();

    let usuario = window.sessionStorage.getItem("validator");

    if (
      usuario == undefined &&
      !this.usuarioSave &&
      this.blockEdit !== "disabled"
    ) {
      if (this.iUser.clave != "") {
        await this.sha256.hash(this.iUser.clave).then((hash) => {
          this.usuario.clave = hash;
        });
      }
    }

    await this.sha256
      .hash(this.iUser.cedula + this.iUser.login)
      .then((xhash) => {
        this.xsesion = xhash;
      });

    let firma: Firmadigital = {
      vigencia: Number(this.iUser.vigencia),
      duracion: Number(this.iUser.duraciontiempo),
      direccionmac: "",
      direccionip: "",
      tiempo: new Date().toISOString(),
      nivel: nivelSeleccionado,
      sesion: this.xsesion,
    };

    this.usuario.firmadigital = firma;
    if (apps.idapp == undefined) {
      this.usuario.sistema = "App.Consola";
      this.usuario.Aplicacion = [];
    } else {
      this.usuario.sistema = apps.idapp.id;
      this.usuario.Aplicacion = lstApp;
    }
  }

  async agregarAplicacion() {
    let app = {};
    this.xaplicacion = this.xaplicacionCtrl.value || "";
    this.xperfil = this.xperfilCtrl.value || "";
    this.xtraza = this.normalizeTrazaLabel(
      this.xtrazaCtrl.value || this.xtraza || "BAJA",
    );

    if (!this.xaplicacion || !this.xperfil || !this.xtraza) {
      this.utilservice.AlertMini(
        "top-end",
        "error",
        "Debe verificar los campos",
        3000,
      );
      return false;
    }

    if (this.validarSiSeleccion()) {
      this.utilservice.AlertMini(
        "top-end",
        "warning",
        "La aplicación y el perfil seleccionados ya han sido asociados.",
        3000,
      );
      return false;
    }

    const appSel = this.getAplication(this.xaplicacion);
    const perfSel = this.getProfile(this.xperfil);
    if (!appSel || !perfSel) {
      this.utilservice.AlertMini(
        "top-end",
        "error",
        "Aplicación o perfil no válido",
        3000,
      );
      return false;
    }

    app = {
      id: appSel.id,
      idapp: appSel,
      idper: perfSel,
      traza: this.xtraza,
      idtra: this.getTraza(this.xtraza),
      nombre: appSel.nombre,
      url: appSel.url,
      tiempo: new Date().toISOString(),
      perfil: perfSel.nombre,
      estatus: 1,
    };

    this.lstUsersApp = [...this.lstUsersApp, app];
    this.dataUsers = [...this.lstUsersApp];
    this.hasUnsavedChanges = true;
    this.rebuildStatusArray();
    this.xperfil = "";
    this.xperfilCtrl.setValue(null);
    this.cdr.detectChanges();
  }

  /**
   * Valida si la combinación de aplicación y perfil seleccionada ya existe en la lista.
   * @returns {boolean} - Devuelve `true` si ya existe, de lo contrario `false`.
   */
  validarSiSeleccion(): boolean {
    const aplicacionId = this.xaplicacion;
    const perfilNombre = this.xperfil;
    const existe = this.dataUsers.some(
      (item) => item.id === aplicacionId && item.perfil === perfilNombre,
    );

    return existe;
  }

  /**
   * Construye (o reconstruye) el FormArray a partir de dataUsers
   * y suscribe valueChanges para sincronizar dataUsers/lstUsersApp.
   */
  private rebuildStatusArray(): void {
    this.userStatusSub?.unsubscribe();
    this.userStatusArray.clear();
    this.dataUsers.forEach((u: any) => {
      this.userStatusArray.push(new FormControl(u.estatus === 1));
    });
    this.userStatusSub = this.userStatusArray.valueChanges.subscribe(
      (values) => {
        this.hasUnsavedChanges = true;
        values.forEach((val, i) => {
          const numVal = val ? 1 : 0;
          const now = new Date().toISOString();
          if (this.dataUsers[i]) {
            this.dataUsers[i].estatus = numVal;
            this.dataUsers[i].tiempo = now;
          }
          if (this.lstUsersApp[i]) {
            this.lstUsersApp[i].estatus = numVal;
            this.lstUsersApp[i].tiempo = now;
          }
        });
      },
    );
  }

  /**
   * Handles the status change of a user's application access.
   * @param item The user application item that was changed.
   * @param index The index of the item in the dataUsers array.
   *
   * @deprecated La sincronización se maneja automáticamente vía FormArray.valueChanges.
   */
  onStatusChange(item: any, index: number) {
    // Mantenido solo por compatibilidad; el FormArray ya sincroniza.
  }

  quitarElemento(i: number) {
    Swal.fire({
      title: "Eliminar",
      text: "¿Está seguro que desea quitar este perfil de la lista? Recuerde guardar los cambios para que surtan efecto.",
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#3085d6",
      cancelButtonColor: "#C81D11",
      confirmButtonText: "Si, Quitar",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (result.isConfirmed) {
        this.ngZone.run(() => {
          this.lstUsersApp = this.lstUsersApp.filter((_, idx) => idx !== i);
          this.dataUsers = [...this.lstUsersApp];
          this.rebuildStatusArray();
          this.hasUnsavedChanges = true;

          if (this.dataUsers.length === 0) {
            this.blockEditApp = "false";
            this.bEliminarAllProfile = true;
            this.syncDisabledStates();
          }

          this.cdr.markForCheck();
          this.cdr.detectChanges();
          this.utilservice.AlertMini(
            "top-end",
            "info",
            "Perfil quitado en pantalla. Guarde los cambios para aplicar en el servidor.",
            3500,
          );
        });
      }
    });
  }

  verPerfil(profileData: any, modal: any) {
    this.profileData = profileData;
    if (this.profileData?.idper?.Rol?.Menu) {
      this.profileData.idper.Rol.Menu.forEach((menu) => {
        menu.isExpanded = false;
        menu.SubMenu?.forEach((subMenu) => (subMenu.isExpanded = false));
      });
    }
    this.modalService.open(modal, {
      centered: true,
      size: "lg",
      backdrop: false,
      keyboard: false,
      windowClass: "fondo-modal",
      scrollable: true,
    });
  }

  toggleExpand(item: any) {
    item.isExpanded = !item.isExpanded;
  }

  async agregarUsuario(tipo: number) {
    let usuario = window.sessionStorage.getItem("validator");

    if (usuario == undefined) {
      if (this.property) {
        const password = this.iUser.clave;
        const passwordRegex =
          /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,16}$/;

        if (!passwordRegex.test(password)) {
          this.utilservice.AlertMini(
            "top-end",
            "error",
            "La clave no cumple con los requisitos de complejidad. Debe tener entre 8 y 16 caracteres, incluir mayúsculas, minúsculas, números y caracteres especiales (@$!%*?&).",
            8000,
          );
          return;
        }
      }
    }

    await this.getUserApp();

    let texto = tipo == 1 ? "guardar" : "modificar";

    Swal.fire({
      title: "Alerta",
      text: "¿Está seguro que desea " + texto + " el usuario?",
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#3085d6",
      cancelButtonColor: "#C81D11",
      confirmButtonText: "Si, Aceptar",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (result.isConfirmed) {
        this.ok(tipo);
      }
    });
  }

  ok(tipo: number) {
    const loginLimpio = (this.usuario?.login || this.iUserLoginCtrl.value || "")
      .toString()
      .trim();
    if (!loginLimpio) {
      this.utilservice.AlertMini(
        "top-end",
        "error",
        "El campo usuario (login) no puede estar en blanco.",
        3000,
      );
      return;
    }
    this.usuario.login = loginLimpio;
    let fnx = {
      coleccion: environment.colecciones.USUARIO,
      objeto: this.usuario,
      donde: JSON.stringify({ cedula: this.usuario.cedula }),
      driver: environment.driver.PRINCIPAL,
      upsert: true,
    };

    this.apiService.ExecColeccion(fnx).subscribe(
      (data) => {
        this.hasUnsavedChanges = false;
        if (tipo == 2) {
          this.xaplicacion = null;
          this.xperfil = null;
        }

        this.finalizando(tipo);
      },
      (error) => {
        this.utilservice.AlertMini(
          "top-end",
          "error",
          "Error al Guardadar los Datos",
          3000,
        );
      },
    );
  }

  finalizando(tipo: number) {
    let texto = tipo == 1 ? "registrado" : "modificado";
    Swal.fire({
      title: "Aviso",
      text: "Tu usuario ha sido " + texto,
      icon: "success",
      showCancelButton: false,
      confirmButtonColor: "#3085d6",
      confirmButtonText: "Aceptar",
    }).then((result) => {
      if (result.isConfirmed) {
        if (tipo == 2) {
          this.usuarioSave = false;
          this.limpiar();
        } else {
          this.usuarioSave = true;
          this.blockEdit = "disabled";
          this.syncDisabledStates();
        }
      }
    });
  }

  async limpiar() {
    window.sessionStorage.removeItem("validator");
    this.iUser = {
      cedula: "",
      tipoacceso: 1,
      respaldo: 0,
      endpoint: "",
      login: "",
      clave: "",
      encriptamiento: "1",
      nombre: "",
      descripcion: "",
      estatus: 1,
      vigencia: 180,
      correo: "",
      observaciones: "",
      duraciontexto: 1,
      duraciontiempo: 5,
      oficina: "TODAS",
      regional: "TODAS",
      multiplesesion: false,
      cargo: "",
      nivel: 1,
      telefono: "",
    };
    this.xoficina = [{ id: "TODAS", name: "TODAS" }];
    this.xregional = "TODAS";
    this.cargarDominio(null);
    this.descripcion = "";
    this.dataUsers = [];
    this.lstUsersApp = [];

    this.blockEdit = "false";
    this.hasUnsavedChanges = false;
    this.bEliminarAllProfile = false;
    this.userService.iniciarObjeto();
    await this.CargarListaEndPoint();

    this.syncFormControlsFromUser();
    this.ngOnInit();
  }

  onLoginInput() {
    if (!this.isBDV || this.iUser.tipoacceso !== 3) {
      this.loginPrefixError = null;
      return;
    }

    let login = this.iUserLoginCtrl.value || "";
    login = login.toUpperCase();

    let validatedLogin = "";
    this.loginPrefixError = null; // Reset error

    for (let i = 0; i < login.length && i < 7; i++) {
      const char = login[i];

      if (i === 0) {
        // Primer carácter
        if (char === "N" || char === "C") {
          validatedLogin += char;
        } else {
          this.loginPrefixError = "Debe iniciar con NM o CT.";
        }
      } else if (i === 1) {
        // Segundo carácter
        const firstChar = validatedLogin[0];
        if (
          (firstChar === "N" && char === "M") ||
          (firstChar === "C" && char === "T")
        ) {
          validatedLogin += char;
          this.loginPrefixError = null; // Prefijo correcto, limpiar error
        } else if (firstChar === "N" && char !== "M") {
          this.loginPrefixError = "El prefijo debe ser NM.";
        } else if (firstChar === "C" && char !== "T") {
          this.loginPrefixError = "El prefijo debe ser CT.";
        } else {
          // Si el primer caracter fue inválido, no se añade el segundo
        }
      } else {
        // Caracteres del 2 al 6 (índices)
        if (/[0-9]/.test(char)) {
          validatedLogin += char;
        }
        // Si no es un número, simplemente se ignora.
      }
    }

    // Asignar el valor validado de vuelta al modelo
    // Usar setTimeout para evitar problemas con la actualización del ngModel
    setTimeout(() => {
      this.iUserLoginCtrl.setValue(validatedLogin);
      this.iUser.login = validatedLogin;
    }, 0);
  }

  SearchLoginLDAP() {
    if (this.isBDV && this.iUser.tipoacceso == 3) {
      let cod = {
        codUsuario: this.iUser.login,
      };

      let data = {
        url: this.configuracion.endpoints.directorioActivo,
        data: JSON.stringify(cod),
      };

      this.apiService.SendRequestPostAnonimous(data).subscribe(
        (data) => {
          if (data.usuario != null) {
            let usr = data.usuario;
            this.iUser.cedula = usr.cedula;
            this.iUser.nombre = usr.nombres + " " + usr.apellidos;
            this.iUser.descripcion = usr.descCargo;
            this.descripcion = usr.descUnidad;
            this.iUser.correo = usr.correo;
            this.syncFormControlsFromUser();
          } else {
            this.utilservice.AlertMini(
              "top-end",
              "warning",
              "Usuario no se encuentra registrado en el directorio activo",
              3000,
            );
          }
        },
        (error) => {
          this.utilservice.AlertMini("top-end", "warning", error, 3000);
        },
      );
    }
  }

  consultarRegionales() {
    this.dataRegional = [];
    console.log(this.endpointOficinas, this.isBDV);
    if (this.isBDV) {
      this.xAPI = {} as IAPICore;
      this.xAPI.funcion = environment.functions.CONSULTAR_REGIONALES; // Asumiendo que esta es tu función de backend
      this.xAPI.parametros = "";
      this.xAPI.valores = {};

      this.apiService.Ejecutar(this.xAPI).subscribe(
        (data) => {
          this.dataRegional = data.Cuerpo;
        },
        (error) => {
          console.error(
            "Error al cargar la configuración de la aplicación:",
            error,
          );
        },
      );
    } else if (this.endpointOficinas != "") {
      this.xAPI = {} as IAPICore;
      this.xAPI.funcion = this.endpointOficinas; // Asumiendo que esta es tu función de backend
      this.xAPI.parametros = "";
      this.xAPI.valores = {};

      this.apiService.Ejecutar(this.xAPI).subscribe(
        (data) => {
          this.dataRegional =
            data?.Cuerpo && data.Cuerpo.length > 0
              ? data.Cuerpo
              : [{ id: "TODAS", name: "TODAS" }];
        },
        (error) => {
          this.dataRegional = [{ id: "TODAS", name: "TODAS" }];
          console.error(
            "Error al cargar la configuración de la aplicación:",
            error,
          );
        },
      );
    } else {
      this.dataRegional = [{ id: "TODAS", name: "TODAS" }];
      this.dataOficina = [{ id: "TODAS", name: "TODAS" }];
    }
  }

  consultarOficinas(e) {
    // console.log(e)
    this.dataOficina = [];
    if (this.isBDV) {
      this.xAPI = {} as IAPICore;
      this.xAPI.funcion = environment.functions.CONSULTAR_OFICINAS; // Asumiendo que esta es tu función de backend
      this.xAPI.parametros = this.utilservice.zfill(e.id, 2);
      this.xAPI.valores = {};
      this.apiService.Ejecutar(this.xAPI).subscribe(
        (data) => {
          this.dataOficina = data.Cuerpo;
        },
        (error) => {
          console.error(
            "Error al cargar la configuración de la aplicación:",
            error,
          );
        },
      );
    } else if (this.endpointEstados != "") {
      this.xAPI = {} as IAPICore;
      this.xAPI.funcion = this.endpointEstados; // Asumiendo que esta es tu función de backend
      this.xAPI.parametros = `${parseInt(e.id)}`;
      this.xAPI.valores = {};
      this.apiService.Ejecutar(this.xAPI).subscribe(
        (data) => {
          this.dataOficina = data.Cuerpo;
        },
        (error) => {
          console.error(
            "Error al cargar la configuración de la aplicación:",
            error,
          );
        },
      );
    }
  }

  async registrarUsuario() {
    if (!this.validateUserForm()) {
      this.utilservice.AlertMini(
        "top-end",
        "error",
        "Debe completar los campos obligatorios (incluyendo un usuario/login válido).",
        3000,
      );
      return;
    }
    await this.getUserApp();
    let texto = "registrar";
    Swal.fire({
      title: "Alerta",
      text: "¿Está seguro que desea " + texto + " un usuario?",
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: "#3085d6",
      cancelButtonColor: "#C81D11",
      confirmButtonText: "Si, Aceptar",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (result.isConfirmed) {
        this.ok(1);
      }
    });
  }

  validateUserForm(): boolean {
    if (!this.dominioValido) return false;
    if (!(this.iUserLoginCtrl.value || "").toString().trim()) return false;
    if (!(this.iUserCedulaCtrl.value || "").toString().trim()) return false;
    if (!(this.iUserNombreCtrl.value || "").toString().trim()) return false;
    if (!(this.iUserDescripcionCtrl.value || "").toString().trim()) return false;
    if (!(this.iUserCorreoCtrl.value || "").toString().trim()) return false;
    if (!(this.descripcionCtrl.value || "").toString().trim()) return false;
    return true;
  }

  validateEmail() {
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (
      this.iUserCorreoCtrl.value &&
      this.iUserCorreoCtrl.value.trim() !== ""
    ) {
      this.isEmailInvalid = !emailRegex.test(this.iUserCorreoCtrl.value);
    } else {
      this.isEmailInvalid = false;
    }
  }

  /**
   * Check Password Strength
   * @param password
   */
  checkPasswordStrength(password: string): void {
    let result = 0;
    if (password) {
      if (password.length >= 8) result += 20;
      if (password.match(/[A-Z]/)) result += 20;
      if (password.match(/[a-z]/)) result += 20;
      if (password.match(/[0-9]/)) result += 20;
      if (password.match(/[@$!%*?&]/)) result += 20;
    }

    this.passwordStrengthWidth = result;

    if (result < 40) {
      this.passwordStrengthLabel = "Débil";
      this.passwordStrengthColor = "bg-danger";
    } else if (result < 80) {
      this.passwordStrengthLabel = "Media";
      this.passwordStrengthColor = "bg-warning";
    } else if (result === 100) {
      this.passwordStrengthLabel = "Fuerte";
      this.passwordStrengthColor = "bg-success";
    } else {
      this.passwordStrengthLabel = "Buena";
      this.passwordStrengthColor = "bg-info";
    }
  }

  validatePassword() {
    const passwordRegex =
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,16}$/;

    if (
      this.iUserClaveCtrl.value &&
      !passwordRegex.test(this.iUserClaveCtrl.value)
    ) {
      this.isPasswordInvalid = true;
      this.utilservice.AlertMini(
        "top-end",
        "error",
        "La clave no cumple con los requisitos. Debe tener entre 8 y 16 caracteres, incluir mayúsculas, minúsculas, números y caracteres especiales (@$!%*?&).",
        5000,
      );
    } else {
      this.isPasswordInvalid = false;
    }
  }

  consultarCedula() {
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.CONSULTAR_CEDULA;
    this.xAPI.parametros = this.iUserCedulaCtrl.value;
    this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        if (data != null) {
          if (data.length > 0) {
            this.utilservice.AlertMini(
              "top-end",
              "warning",
              "Cédula ya se encuentra registrado",
              3000,
            );
            this.iUserCedulaCtrl.setValue("");
            this.iUser.cedula = "";
          }
        }
      },
      (error) => {
        console.log(error);
      },
    );
  }

  consultarLogin() {
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.CONSULTAR_LOGIN;
    this.xAPI.parametros = this.iUserLoginCtrl.value;
    this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        if (data != null) {
          if (data.length > 0) {
            this.utilservice.AlertMini(
              "top-end",
              "warning",
              "Login ya se encuentra registrado",
              3000,
            );
            this.iUserLoginCtrl.setValue("");
            this.iUser.login = "";
          }
        }
      },
      (error) => {
        console.log(error);
      },
    );
  }

  getTraza(id: any): number {
    if (typeof id === "number") {
      if (id >= 1 && id <= 3) return id;
      return 1;
    }
    const raw = (id || "").toString().toUpperCase().trim();
    if (raw.includes("ALTO") || raw.includes("ALTA") || raw === "3") return 3;
    if (raw.includes("MEDIO") || raw.includes("MEDIA") || raw === "2") return 2;
    return 1;
  }

  normalizeTrazaLabel(val: any): string {
    const raw = (val || "").toString().toUpperCase().trim();
    if (raw.includes("ALTA") || raw.includes("ALTO") || raw === "3")
      return "ALTA";
    if (raw.includes("MEDIA") || raw.includes("MEDIO") || raw === "2")
      return "MEDIA";
    return "BAJA";
  }

  private normalizeOficinaArray(val: any): any[] {
    if (!val) return [];
    if (Array.isArray(val)) {
      return val.map((item) =>
        typeof item === "string" ? { id: item, name: item } : item,
      );
    }
    if (typeof val === "string") {
      return val
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => ({ id: s, name: s }));
    }
    if (typeof val === "object") {
      return [val];
    }
    return [];
  }

  private syncDisabledStates(): void {
    const isEditing =
      this.blockEdit === "disabled" ||
      this.usuarioSave ||
      window.sessionStorage.getItem("validator") != undefined;

    if (isEditing) {
      this.iUserClaveCtrl.disable({ emitEvent: false });
      this.iUserLoginCtrl.disable({ emitEvent: false });
      this.iUserTipoaccesoCtrl.disable({ emitEvent: false });
    } else {
      this.iUserClaveCtrl.enable({ emitEvent: false });
      this.iUserLoginCtrl.enable({ emitEvent: false });
      this.iUserTipoaccesoCtrl.enable({ emitEvent: false });
    }

    if (this.ldap) {
      this.iUserVigenciaCtrl.disable({ emitEvent: false });
    } else {
      this.iUserVigenciaCtrl.enable({ emitEvent: false });
    }

    if (this.blockEditApp === "disabled") {
      this.xaplicacionCtrl.disable({ emitEvent: false });
    } else {
      this.xaplicacionCtrl.enable({ emitEvent: false });
    }

    this.iUserEndpointCtrl.disable({ emitEvent: false });
  }

  adjustDuracion(delta: number): void {
    const current = Number(this.iUserDuraciontiempoCtrl.value || 5);
    const next = Math.max(1, Math.min(1440, current + delta));
    this.iUserDuraciontiempoCtrl.setValue(next);
    this.iUser.duraciontiempo = next;
  }

  onDuracionInput(): void {
    const raw = Number(this.iUserDuraciontiempoCtrl.value);
    if (isNaN(raw) || raw < 1) {
      this.iUserDuraciontiempoCtrl.setValue(1, { emitEvent: false });
      this.iUser.duraciontiempo = 1;
    } else if (raw > 1440) {
      this.iUserDuraciontiempoCtrl.setValue(1440, { emitEvent: false });
      this.iUser.duraciontiempo = 1440;
    } else {
      this.iUser.duraciontiempo = Math.round(raw);
    }
  }

  get duracionFormattedHelper(): string {
    const mins = Number(this.iUserDuraciontiempoCtrl.value || 0);
    if (mins <= 0) return "0 min";
    if (mins < 60) return `${mins} min`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }

  get vigenciaFechaEstimada(): Date {
    const days = Number(this.iUserVigenciaCtrl.value || 180);
    const date = new Date();
    date.setDate(date.getDate() + days);
    return date;
  }

  get phoneDigitsCount(): number {
    return (this.iUserTelNumeroCtrl.value || "").replace(/\D/g, "").length;
  }

  onPhoneInput(event?: any): void {
    let digits = (this.iUserTelNumeroCtrl.value || "").replace(/\D/g, "");
    if (digits.length === 11 && digits.startsWith("0")) {
      const pastedCode = digits.slice(0, 4);
      const exists = this.codigosTelefono.some((c) => c.id === pastedCode);
      if (!exists) {
        this.codigosTelefono = [
          ...this.codigosTelefono,
          { id: pastedCode, name: pastedCode },
        ];
      }
      this.iUserTelCodigoCtrl.setValue(pastedCode, { emitEvent: false });
      digits = digits.slice(4);
    }
    const raw = digits.slice(0, 7);
    let formatted = raw;
    if (raw.length > 3) {
      formatted = `${raw.slice(0, 3)}-${raw.slice(3)}`;
    }
    this.iUserTelNumeroCtrl.setValue(formatted, { emitEvent: false });
    const cod = this.iUserTelCodigoCtrl.value || "0412";
    this.iUser.telefono = formatted ? `(${cod}) ${formatted}` : "";
  }

  private parseTelefono(rawTel: string): { codigo: string; numero: string } {
    if (!rawTel) return { codigo: "0412", numero: "" };
    const digits = rawTel.replace(/\D/g, "");
    if (digits.length >= 4) {
      const possibleCode = digits.slice(0, 4);
      const rest = digits.slice(4, 11);
      const formattedRest =
        rest.length > 3 ? `${rest.slice(0, 3)}-${rest.slice(3)}` : rest;
      return { codigo: possibleCode, numero: formattedRest };
    }
    return { codigo: "0412", numero: digits };
  }

  syncFormControlsFromUser(): void {
    this.iUserTipoaccesoCtrl.setValue(this.iUser.tipoacceso);
    this.iUserRespaldoCtrl.setValue(this.iUser.respaldo);
    this.iUserEndpointCtrl.setValue(this.iUser.endpoint ?? "");
    this.iUserLoginCtrl.setValue(this.iUser.login ?? "");
    this.iUserClaveCtrl.setValue(this.iUser.clave ?? "");

    this.syncDisabledStates();

    this.iUserEncriptamientoCtrl.setValue(this.iUser.encriptamiento ?? "");
    this.iUserCedulaCtrl.setValue(this.iUser.cedula ?? "");
    this.iUserNombreCtrl.setValue(this.iUser.nombre ?? "");
    this.iUserDescripcionCtrl.setValue(
      this.iUser.cargo ?? this.iUser.descripcion ?? "",
    );
    this.iUserEstatusCtrl.setValue(this.iUser.estatus);
    this.iUserVigenciaCtrl.setValue(this.iUser.vigencia);
    this.iUserCorreoCtrl.setValue(this.iUser.correo ?? "");
    this.iUserNivelCtrl.setValue(this.getTraza(this.iUser.nivel));
    this.descripcionCtrl.setValue(this.descripcion ?? "");
    this.iUserDuraciontextoCtrl.setValue(this.iUser.duraciontexto);
    this.iUserDuraciontiempoCtrl.setValue(this.iUser.duraciontiempo);
    this.xregionalCtrl.setValue(this.xregional);
    this.xoficinaCtrl.setValue(this.normalizeOficinaArray(this.xoficina));

    const parsedTel = this.parseTelefono(this.iUser.telefono ?? "");
    this.iUserTelCodigoCtrl.setValue(parsedTel.codigo);
    this.iUserTelNumeroCtrl.setValue(parsedTel.numero);

    this.multiplesesionCtrl.setValue(this.multiplesesion);
    this.xaplicacionCtrl.setValue(this.xaplicacion);
    this.xperfilCtrl.setValue(this.xperfil);
    this.xtrazaCtrl.setValue(this.normalizeTrazaLabel(this.xtraza));
  }

  syncUserFromFormControls(): void {
    this.iUser.tipoacceso = this.iUserTipoaccesoCtrl.value;
    this.iUser.respaldo = this.iUserRespaldoCtrl.value;
    this.iUser.endpoint = this.iUserEndpointCtrl.value;
    this.iUser.login = this.iUserLoginCtrl.value;
    this.iUser.clave = this.iUserClaveCtrl.value;
    this.iUser.encriptamiento = this.iUserEncriptamientoCtrl.value;
    this.iUser.cedula = this.iUserCedulaCtrl.value;
    this.iUser.nombre = this.iUserNombreCtrl.value;
    this.iUser.descripcion = this.iUserDescripcionCtrl.value;
    this.iUser.estatus = this.iUserEstatusCtrl.value;
    this.iUser.vigencia = this.iUserVigenciaCtrl.value;
    this.iUser.correo = this.iUserCorreoCtrl.value;
    this.iUser.nivel = this.getTraza(this.iUserNivelCtrl.value);
    this.ntraza = this.iUser.nivel;
    this.descripcion = this.descripcionCtrl.value;
    this.iUser.duraciontexto = this.iUserDuraciontextoCtrl.value;
    this.iUser.duraciontiempo = this.iUserDuraciontiempoCtrl.value;
    this.xregional = this.xregionalCtrl.value;
    this.xoficina = this.normalizeOficinaArray(this.xoficinaCtrl.value);

    const telNum = (this.iUserTelNumeroCtrl.value || "").trim();
    const telCodRaw: any = this.iUserTelCodigoCtrl.value;
    const telCod =
      typeof telCodRaw === "object" && telCodRaw !== null
        ? telCodRaw.id || telCodRaw.name
        : telCodRaw || "0412";
    this.iUser.telefono = telNum ? `(${telCod}) ${telNum}` : "";

    this.multiplesesion = this.multiplesesionCtrl.value;
    this.xaplicacion = this.xaplicacionCtrl.value;
    this.xperfil = this.xperfilCtrl.value;
    this.xtraza = this.normalizeTrazaLabel(this.xtrazaCtrl.value);
  }

  @HostListener("window:beforeunload", ["$event"])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges) {
      event.preventDefault();
      event.returnValue = "";
    }
  }

  async canDeactivate(): Promise<boolean> {
    if (!this.hasUnsavedChanges) {
      return true;
    }

    const result = await Swal.fire({
      title: "Cambios sin guardar",
      text: "Ha realizado cambios en los perfiles en pantalla. ¿Desea guardar los cambios antes de salir para que surtan efecto?",
      icon: "warning",
      showDenyButton: true,
      showCancelButton: false,
      confirmButtonText: "Guardar y salir",
      denyButtonText: "Salir sin guardar",
    });

    if (result.isConfirmed) {
      await this.getUserApp();
      return await new Promise<boolean>((resolve) => {
        const fnx = {
          coleccion: environment.colecciones.USUARIO,
          objeto: this.usuario,
          donde: JSON.stringify({ cedula: this.usuario.cedula }),
          driver: environment.driver.PRINCIPAL,
          upsert: true,
        };
        this.apiService.ExecColeccion(fnx).subscribe({
          next: () => {
            this.hasUnsavedChanges = false;
            this.utilservice.AlertMini(
              "top-end",
              "success",
              "Cambios guardados exitosamente",
              2500,
            );
            resolve(true);
          },
          error: () => {
            this.utilservice.AlertMini(
              "top-end",
              "error",
              "Error al guardar los cambios",
              3000,
            );
            resolve(false);
          },
        });
      });
    }

    if (result.isDenied) {
      this.hasUnsavedChanges = false;
      return true;
    }

    return false;
  }

  ngOnDestroy(): void {
    this.userStatusSub?.unsubscribe();
    window.sessionStorage.removeItem("validator");
  }
}
