import {
  ChangeDetectorRef,
  Component,
  OnInit,
  TemplateRef,
  ViewChild,
  ViewEncapsulation,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { Router, RouterModule } from "@angular/router";
import { NgbModal, NgbModalConfig, NgbModule } from "@ng-bootstrap/ng-bootstrap";
import { NgSelectModule } from "@ng-select/ng-select";
import { CodemirrorModule } from "@ctrl/ngx-codemirror";
import 'app/shared/codemirror-setup';
import { SandraHelpDotComponent } from "app/layout/components/sandra-help-dot/sandra-help-dot.component";
import { SandraSkeletonComponent } from "app/shared/components/sandra-skeleton/sandra-skeleton.component";
import Swal from "sweetalert2";

import {
  ApiService,
  ForensicAddItemRequest,
  ForensicDeleteItemRequest,
  ForensicElemento,
  ForensicFileSummary,
  ForensicListResponse,
  ForensicReadResponse,
} from "@services/apicore/api.service";

export interface ForensicQuickSearchOption {
  id: string;
  label: string;
  sublabel: string;
  archivo: string;
  categoria: string;
  queryFilter?: string;
  kind: "file" | "rule";
}

export interface ForensicPreset {
  id: string;
  nombre: string;
  categoria: "waf_rules" | "cors_whitelist" | "csp_policies";
  tipo: string;
  valor: string;
  descripcion: string;
  ruta_url?: string;
}

@Component({
  selector: "app-forensic-explorer",
  templateUrl: "./forensic-explorer.component.html",
  styleUrls: ["./forensic-explorer.component.scss"],
  encapsulation: ViewEncapsulation.None,
  providers: [NgbModalConfig, NgbModal],
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    NgbModule,
    NgSelectModule,
    CodemirrorModule,
    SandraHelpDotComponent,
    SandraSkeletonComponent,
  ],
})
export class ForensicExplorerComponent implements OnInit {
  @ViewChild("ModalAddForensicItem") modalAddItemTpl!: TemplateRef<any>;
  @ViewChild("ModalCreateForensicFile") modalCreateFileTpl!: TemplateRef<any>;

  // Estado del listado general y monitor WAF
  public isLoadingList = false;
  public isLoadingFile = false;
  public isReloadingWaf = false;
  public isSavingFile = false;
  public isMutatingItem = false;

  public listResponse: ForensicListResponse | null = null;
  public archivos: ForensicFileSummary[] = [];
  public archivosFiltrados: ForensicFileSummary[] = [];
  public wafStatus: any = null;

  // Filtros del explorador de archivos
  public categoriaActiva: "todos" | "waf" | "cors" | "csp" | "ibs" | "json" = "todos";
  public filtroArchivosTexto = "";

  // Políticas IBS (forensic/ibs_allowlist.json y forensic/ibs_rbac.json)
  public readonly ibsProtocolsCatalog: string[] = [
    "ebcdic_echo",
    "tcp_only",
    "tls_handshake",
    "ftp",
    "sftp",
    "ssh",
    "telnet",
    "postgres",
    "mysql",
    "mongodb",
    "mssql",
    "oracle",
    "db_driver",
  ];
  public readonly ibsRbacRoleKeys: Array<"observador" | "operador_noc" | "editor_reglas" | "administrador"> = [
    "observador",
    "operador_noc",
    "editor_reglas",
    "administrador",
  ];
  public ibsAllowlistForm = {
    enforce: true,
    block_metadata_ips: true,
    allow_loopback: false,
    allow_private_ips: false,
    allowed_hosts_text: "",
    allowed_cidrs_text: "",
    allowed_ports_text: "",
    allowed_protocols: [] as string[],
  };
  public ibsRbacForm = {
    enforce: true,
    audit_only: false,
    domain_system_id: "sandra.app.consola",
    dominio_acceso_map: {
      SOLO_LECTURA: "observador",
      DELEGADO: "operador_noc",
      LECTURA_ESCRITURA: "editor_reglas",
    },
    roles: {
      observador: { users_text: "", profiles_text: "Observador, Auditor", app_roles_text: "observador" },
      operador_noc: { users_text: "", profiles_text: "Operador NOC, Operador", app_roles_text: "operador_noc" },
      editor_reglas: { users_text: "", profiles_text: "Editor IBS, Programador", app_roles_text: "editor_reglas" },
      administrador: { users_text: "root, xterm", profiles_text: "Administrador", app_roles_text: "administrador" },
    } as Record<string, { users_text: string; profiles_text: string; app_roles_text: string }>,
    updated_at: "",
  };

  // Autocompletador global de inteligencia (archivos + muestras de reglas)
  public globalSearchOptions: ForensicQuickSearchOption[] = [];
  public globalSearchSelected: string | null = null;

  // Archivo seleccionado y detalle
  public selectedFileName = "";
  public selectedFile: ForensicReadResponse | null = null;
  public vistaInspector: "visual" | "codigo" = "visual";

  // Filtros y paginación interna de elementos del archivo
  public filtroReglaTexto = "";
  public filtroTipoRegla = "";
  public elementosFiltrados: ForensicElemento[] = [];
  public elementosPaginados: ForensicElemento[] = [];
  public page = 1;
  public pageSize = 12;

  // Editor de código fuente
  public editorContent = "";
  public editorOriginalContent = "";
  public editorDirty = false;
  public codeMirrorOptions: any = {
    lineNumbers: true,
    theme: "default",
    mode: "text/plain",
    lineWrapping: true,
    tabSize: 2,
  };

  // Estado Modal: Agregar Ítem / Regla
  public addItemForm = {
    tipo: "bloquear",
    valor: "",
    proyecto: "",
    ruta_url: "",
    default_api: "",
    modoBatch: false,
    batchTexto: "",
  };
  public selectedPresetId: string | null = null;
  public regexValidationError = "";

  // Estado Modal: Nuevo Archivo Forense
  public createFileForm = {
    nombreBase: "",
    extension: ".rules" as ".rules" | ".txt" | ".json",
    activo: true,
    modo: "combinar" as "combinar" | "reemplazar",
    contenidoInicial: "",
  };

  // Catálogo inteligente de plantillas OWASP / CORS / CSP para autocompletador
  public readonly forensicPresets: ForensicPreset[] = [
    {
      id: "waf-sqli-union",
      nombre: "SQL Injection · UNION SELECT",
      categoria: "waf_rules",
      tipo: "regex",
      valor: "(?i)\\bunion\\b\\s+\\b(all\\s+)?select\\b",
      descripcion: "Bloquea intentos clásicos de inyección SQL UNION SELECT",
    },
    {
      id: "waf-sqli-or",
      nombre: "SQL Injection · Tautología OR 1=1",
      categoria: "waf_rules",
      tipo: "regex",
      valor: "(?i)('|\\\")\\s*or\\s+['\\\"]?\\d+['\\\"]?\\s*=\\s*['\\\"]?\\d+",
      descripcion: "Detecta evasión de login mediante tautologías SQL",
    },
    {
      id: "waf-xss-script",
      nombre: "XSS · Etiqueta <script> y eventos JS",
      categoria: "waf_rules",
      tipo: "regex",
      valor: "(?i)<\\s*script\\b|on(error|load|click|mouseover)\\s*=",
      descripcion: "Intercepta payloads de Cross-Site Scripting en parámetros",
    },
    {
      id: "waf-path-traversal",
      nombre: "Path Traversal · ../ y /etc/passwd",
      categoria: "waf_rules",
      tipo: "regex",
      valor: "(?i)(\\.\\./|\\.\\.\\\\|/etc/passwd|/proc/self)",
      descripcion: "Previene lectura arbitraria de archivos del sistema",
    },
    {
      id: "waf-env-probe",
      nombre: "Sondeo Sensible · .env / .git / wp-login",
      categoria: "waf_rules",
      tipo: "bloquear",
      valor: ".env",
      descripcion: "Bloqueo exacto de rutas de exposición de secretos",
    },
    {
      id: "waf-ssrf-metadata",
      nombre: "SSRF Cloud · Metadata AWS/GCP 169.254.169.254",
      categoria: "waf_rules",
      tipo: "bloquear",
      valor: "169.254.169.254",
      descripcion: "Bloquea llamadas SSRF hacia metadatos de nube",
    },
    {
      id: "waf-cmd-injection",
      nombre: "Command Injection · Pipes & Subshells",
      categoria: "waf_rules",
      tipo: "regex",
      valor: "(?i)(;|\\|\\||&&)\\s*(cat|wget|curl|bash|sh|nc|python)\\b",
      descripcion: "Intercepta ejecución encadenada de comandos del SO",
    },
    {
      id: "cors-local-4200",
      nombre: "Desarrollo Angular · localhost:4200",
      categoria: "cors_whitelist",
      tipo: "origen",
      valor: "http://localhost:4200",
      descripcion: "Permite solicitudes CORS desde entorno local Angular",
    },
    {
      id: "cors-https-prod",
      nombre: "Producción HTTPS · Dominio corporativo",
      categoria: "cors_whitelist",
      tipo: "origen",
      valor: "https://app.midominio.com",
      descripcion: "Plantilla de origen seguro HTTPS para producción",
    },
    {
      id: "csp-angular-strict",
      nombre: "CSP Angular SPA Estándar",
      categoria: "csp_policies",
      tipo: "proyecto",
      valor:
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' wss: https:;",
      ruta_url: "/app",
      descripcion: "Política balanceada para aplicaciones SPA Angular con WebSockets",
    },
    {
      id: "csp-api-strict",
      nombre: "CSP API Zero-Surface (default-src 'none')",
      categoria: "csp_policies",
      tipo: "default_api",
      valor: "default-src 'none'; frame-ancestors 'none'; base-uri 'none';",
      descripcion: "Aislamiento total recomendado para respuestas JSON de APIs",
    },
  ];

  constructor(
    private apiService: ApiService,
    private modalService: NgbModal,
    private router: Router,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.cargarArchivosForenses(true);
  }

  // =========================================================================
  // Carga y Navegación del Explorador Forense
  // =========================================================================

  cargarArchivosForenses(autoSelectFirst = false): void {
    this.isLoadingList = true;
    this.apiService.ForensicList({ muestra: 6 }).subscribe({
      next: (resp) => {
        this.listResponse = resp;
        this.archivos = resp?.archivos || [];
        this.wafStatus = resp?.waf_status || null;
        this.construirAutocompletadorGlobal();
        this.aplicarFiltroArchivos();
        this.isLoadingList = false;

        if (this.selectedFileName) {
          const existe = this.archivos.some(
            (a) => a.nombre === this.selectedFileName,
          );
          if (existe) {
            this.seleccionarArchivo(this.selectedFileName, false);
          } else if (this.archivos.length > 0) {
            this.seleccionarArchivo(this.archivos[0].nombre, false);
          } else {
            this.selectedFileName = "";
            this.selectedFile = null;
          }
        } else if (autoSelectFirst && this.archivos.length > 0) {
          this.seleccionarArchivo(this.archivos[0].nombre, false);
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingList = false;
        this.notificarError(
          "No se pudo consultar el directorio forense",
          err?.error?.msj || err?.error?.error || err?.message,
        );
        this.cdr.detectChanges();
      },
    });
  }

  seleccionarArchivo(nombre: string, resetFilters = true): void {
    if (!nombre) return;
    this.selectedFileName = nombre;
    this.isLoadingFile = true;

    if (resetFilters) {
      this.filtroReglaTexto = "";
      this.filtroTipoRegla = "";
      this.page = 1;
    }

    this.apiService.ForensicRead(nombre).subscribe({
      next: (resp) => {
        this.selectedFile = resp;
        if (resp?.waf_status) {
          this.wafStatus = resp.waf_status;
        }
        this.editorContent = resp?.contenido ?? "";
        this.editorOriginalContent = this.editorContent;
        this.editorDirty = false;
        this.actualizarModoCodeMirror(resp);
        this.parseIbsPolicyFromContent(nombre, this.editorContent);
        this.aplicarFiltroElementos();
        this.isLoadingFile = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingFile = false;
        this.notificarError(
          `Error al leer ${nombre}`,
          err?.error?.msj || err?.error?.error || err?.message,
        );
        this.cdr.detectChanges();
      },
    });
  }

  actualizarModoCodeMirror(file: ForensicReadResponse | null): void {
    const isJson =
      file?.extension?.toLowerCase() === ".json" ||
      file?.categoria === "cors_whitelist" ||
      file?.categoria === "csp_policies";
    this.codeMirrorOptions = {
      ...this.codeMirrorOptions,
      mode: isJson ? { name: "javascript", json: true } : "text/plain",
    };
  }

  // =========================================================================
  // Filtros, Categorías y Autocompletador Global
  // =========================================================================

  cambiarCategoria(cat: "todos" | "waf" | "cors" | "csp" | "ibs" | "json"): void {
    this.categoriaActiva = cat;
    this.aplicarFiltroArchivos();
  }

  public isIbsPolicyFileName(nombre?: string): boolean {
    const n = (nombre || "").toLowerCase();
    return n === "ibs_allowlist.json" || n === "ibs_rbac.json";
  }

  public get isIbsAllowlistFile(): boolean {
    return (this.selectedFile?.nombre || "").toLowerCase() === "ibs_allowlist.json";
  }

  public get isIbsRbacFile(): boolean {
    return (this.selectedFile?.nombre || "").toLowerCase() === "ibs_rbac.json";
  }

  aplicarFiltroArchivos(): void {
    const q = (this.filtroArchivosTexto || "").trim().toLowerCase();
    this.archivosFiltrados = this.archivos.filter((a) => {
      if (this.categoriaActiva === "waf" && a.categoria !== "waf_rules") {
        return false;
      }
      if (this.categoriaActiva === "cors" && a.categoria !== "cors_whitelist") {
        return false;
      }
      if (this.categoriaActiva === "csp" && a.categoria !== "csp_policies") {
        return false;
      }
      if (this.categoriaActiva === "ibs" && !this.isIbsPolicyFileName(a.nombre)) {
        return false;
      }
      if (
        this.categoriaActiva === "json" &&
        a.extension?.toLowerCase() !== ".json"
      ) {
        return false;
      }
      if (!q) return true;
      const inName = a.nombre.toLowerCase().includes(q);
      const inCat = (a.categoria || "").toLowerCase().includes(q);
      const inSample = (a.muestra || []).some(
        (m) =>
          (m.valor || "").toLowerCase().includes(q) ||
          (m.clave || "").toLowerCase().includes(q),
      );
      return inName || inCat || inSample;
    });
  }

  construirAutocompletadorGlobal(): void {
    const options: ForensicQuickSearchOption[] = [];
    for (const file of this.archivos) {
      options.push({
        id: `file::${file.nombre}`,
        label: file.nombre,
        sublabel: `${this.etiquetaCategoria(file.categoria)} · ${file.total_elementos} elementos · ${file.peso_humano}`,
        archivo: file.nombre,
        categoria: file.categoria,
        kind: "file",
      });
      if (file.muestra && file.muestra.length > 0) {
        for (const item of file.muestra) {
          const val = item.clave ? `${item.clave}: ${item.valor}` : item.valor;
          if (!val) continue;
          options.push({
            id: `rule::${file.nombre}::${item.linea || 0}::${val}`,
            label: val.length > 72 ? val.slice(0, 72) + "…" : val,
            sublabel: `${file.nombre} · ${item.tipo}`,
            archivo: file.nombre,
            categoria: file.categoria,
            queryFilter: item.clave || item.valor,
            kind: "rule",
          });
        }
      }
    }
    this.globalSearchOptions = options;
  }

  onGlobalSearchSelect(optionId: string | null): void {
    if (!optionId) return;
    const found = this.globalSearchOptions.find((o) => o.id === optionId);
    if (!found) return;

    this.categoriaActiva = "todos";
    this.aplicarFiltroArchivos();
    this.vistaInspector = "visual";

    if (found.archivo !== this.selectedFileName) {
      this.selectedFileName = found.archivo;
      this.isLoadingFile = true;
      this.apiService.ForensicRead(found.archivo).subscribe({
        next: (resp) => {
          this.selectedFile = resp;
          this.editorContent = resp?.contenido ?? "";
          this.editorOriginalContent = this.editorContent;
          this.editorDirty = false;
          this.actualizarModoCodeMirror(resp);
          this.filtroReglaTexto = found.queryFilter || "";
          this.filtroTipoRegla = "";
          this.page = 1;
          this.aplicarFiltroElementos();
          this.isLoadingFile = false;
          this.globalSearchSelected = null;
          this.cdr.detectChanges();
        },
        error: () => {
          this.isLoadingFile = false;
          this.globalSearchSelected = null;
          this.cdr.detectChanges();
        },
      });
    } else {
      this.filtroReglaTexto = found.queryFilter || "";
      this.page = 1;
      this.aplicarFiltroElementos();
      this.globalSearchSelected = null;
    }
  }

  aplicarFiltroElementos(): void {
    const lista = this.selectedFile?.elementos || [];
    const q = (this.filtroReglaTexto || "").trim().toLowerCase();
    const tipo = (this.filtroTipoRegla || "").trim().toLowerCase();

    this.elementosFiltrados = lista.filter((el) => {
      if (tipo && (el.tipo || "").toLowerCase() !== tipo) {
        return false;
      }
      if (!q) return true;
      return (
        (el.valor || "").toLowerCase().includes(q) ||
        (el.clave || "").toLowerCase().includes(q) ||
        (el.ruta_url || "").toLowerCase().includes(q) ||
        (el.tipo || "").toLowerCase().includes(q) ||
        String(el.linea || "").includes(q)
      );
    });

    const maxPage = Math.max(
      1,
      Math.ceil(this.elementosFiltrados.length / this.pageSize),
    );
    if (this.page > maxPage) {
      this.page = 1;
    }
    this.actualizarPaginacionElementos();
  }

  actualizarPaginacionElementos(): void {
    const start = (this.page - 1) * this.pageSize;
    this.elementosPaginados = this.elementosFiltrados.slice(
      start,
      start + this.pageSize,
    );
  }

  // =========================================================================
  // Acciones en Caliente: Recarga WAF, Toggle Activo/Modo, Guardar Código
  // =========================================================================

  recargarWafEnCaliente(): void {
    this.isReloadingWaf = true;
    this.apiService.ForensicReload().subscribe({
      next: (resp) => {
        this.isReloadingWaf = false;
        if (resp?.waf_status) {
          this.wafStatus = resp.waf_status;
        }
        this.notificarExito(
          resp?.msj || "Motor WAF, CORS y CSP recargados en caliente",
        );
        this.cargarArchivosForenses(false);
      },
      error: (err) => {
        this.isReloadingWaf = false;
        this.notificarError(
          "Error al recargar motor forense",
          err?.error?.msj || err?.error?.error || err?.message,
        );
        this.cdr.detectChanges();
      },
    });
  }

  toggleArchivoActivo(): void {
    if (!this.selectedFile || this.selectedFile.categoria !== "waf_rules") {
      return;
    }
    const nuevoEstado = !this.selectedFile.activo;
    this.isSavingFile = true;
    this.apiService
      .ForensicEdit(this.selectedFile.nombre, { activo: nuevoEstado })
      .subscribe({
        next: (resp) => {
          this.isSavingFile = false;
          this.notificarExito(
            `${this.selectedFile?.nombre}: ${nuevoEstado ? "Activado" : "Desactivado"} en caliente`,
          );
          if (resp?.waf_status) this.wafStatus = resp.waf_status;
          this.cargarArchivosForenses(false);
        },
        error: (err) => {
          this.isSavingFile = false;
          this.notificarError(
            "No se pudo cambiar el estado activo",
            err?.error?.msj || err?.error?.error || err?.message,
          );
          this.cdr.detectChanges();
        },
      });
  }

  cambiarModoWaf(nuevoModo: "combinar" | "reemplazar"): void {
    if (
      !this.selectedFile ||
      this.selectedFile.categoria !== "waf_rules" ||
      this.selectedFile.modo === nuevoModo
    ) {
      return;
    }
    this.isSavingFile = true;
    this.apiService
      .ForensicEdit(this.selectedFile.nombre, { modo: nuevoModo })
      .subscribe({
        next: (resp) => {
          this.isSavingFile = false;
          this.notificarExito(
            `Modo actualizado a "${nuevoModo}" con recarga en caliente`,
          );
          if (resp?.waf_status) this.wafStatus = resp.waf_status;
          this.cargarArchivosForenses(false);
        },
        error: (err) => {
          this.isSavingFile = false;
          this.notificarError(
            "No se pudo cambiar el modo de evaluación",
            err?.error?.msj || err?.error?.error || err?.message,
          );
          this.cdr.detectChanges();
        },
      });
  }

  onEditorContentChange(val: string): void {
    this.editorContent = val;
    this.editorDirty = this.editorContent !== this.editorOriginalContent;
  }

  restaurarCodigoEditor(): void {
    this.editorContent = this.editorOriginalContent;
    this.editorDirty = false;
  }

  guardarCodigoEnCaliente(): void {
    if (!this.selectedFile) return;
    this.isSavingFile = true;
    this.apiService
      .ForensicEdit(this.selectedFile.nombre, {
        contenido: this.editorContent,
      })
      .subscribe({
        next: (resp) => {
          this.isSavingFile = false;
          this.editorOriginalContent = this.editorContent;
          this.editorDirty = false;
          if (resp?.waf_status) this.wafStatus = resp.waf_status;
          this.notificarExito(
            resp?.msj ||
              `Archivo ${this.selectedFile?.nombre} validado y recargado en caliente`,
          );
          this.cargarArchivosForenses(false);
        },
        error: (err) => {
          this.isSavingFile = false;
          this.notificarError(
            "Error de validación o guardado",
            err?.error?.msj || err?.error?.error || err?.message,
          );
          this.cdr.detectChanges();
        },
      });
  }

  // =========================================================================
  // Modal: Agregar Regla / Origen CORS / Política CSP
  // =========================================================================

  abrirModalAgregarItem(): void {
    if (!this.selectedFile) return;
    const cat = this.selectedFile.categoria;
    this.selectedPresetId = null;
    this.regexValidationError = "";
    this.addItemForm = {
      tipo:
        cat === "cors_whitelist"
          ? "origen"
          : cat === "csp_policies"
            ? "proyecto"
            : "bloquear",
      valor: "",
      proyecto: "",
      ruta_url: "",
      default_api: "",
      modoBatch: false,
      batchTexto: "",
    };
    this.modalService.open(this.modalAddItemTpl, {
      centered: true,
      size: "lg",
      backdrop: "static",
      windowClass: "forensic-modal-window",
    });
  }

  private presetsCache = new Map<string, ForensicPreset[]>();

  // Referencia estable por categoría: un getter con filter() devolvía un array nuevo
  // en cada ciclo y ng-select perdía la selección dentro del modal.
  get presetsParaArchivoActual(): ForensicPreset[] {
    const cat = this.selectedFile?.categoria;
    if (!cat) return [];
    let lista = this.presetsCache.get(cat);
    if (!lista) {
      lista = this.forensicPresets.filter((p) => p.categoria === cat);
      this.presetsCache.set(cat, lista);
    }
    return lista;
  }

  aplicarPreset(presetId: string | null): void {
    if (!presetId) return;
    const preset = this.forensicPresets.find((p) => p.id === presetId);
    if (!preset) return;
    this.addItemForm.tipo = preset.tipo;
    if (preset.tipo === "default_api") {
      this.addItemForm.default_api = preset.valor;
      this.addItemForm.valor = preset.valor;
    } else {
      this.addItemForm.valor = preset.valor;
    }
    if (preset.ruta_url) {
      this.addItemForm.ruta_url = preset.ruta_url;
    }
    this.validarRegexEnVivo();
  }

  validarRegexEnVivo(): void {
    this.regexValidationError = "";
    if (
      this.selectedFile?.categoria === "waf_rules" &&
      this.addItemForm.tipo === "regex" &&
      this.addItemForm.valor.trim()
    ) {
      try {
        // Quitamos bandera Go (?i) para validar la sintaxis base en JS
        const cleaned = this.addItemForm.valor
          .trim()
          .replace(/^\(\?[imsU-]+\)/, "");
        new RegExp(cleaned);
      } catch (e: any) {
        this.regexValidationError =
          "Sintaxis regex potencialmente inválida: " + (e?.message || "");
      }
    }
  }

  guardarNuevoItem(modalRef: any): void {
    if (!this.selectedFile) return;
    const cat = this.selectedFile.categoria;
    const payload: ForensicAddItemRequest = {};

    if (cat === "waf_rules") {
      if (this.addItemForm.modoBatch) {
        const lines = (this.addItemForm.batchTexto || "")
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0 && !l.startsWith("#"));
        if (lines.length === 0) {
          this.notificarError("Lista vacía", "Ingresa al menos una regla por línea.");
          return;
        }
        payload.items = lines.map((line) => ({
          tipo: this.addItemForm.tipo,
          valor: line,
        }));
      } else {
        if (!this.addItemForm.valor.trim()) {
          this.notificarError("Campo requerido", "Ingresa el patrón o valor a bloquear.");
          return;
        }
        payload.tipo = this.addItemForm.tipo;
        payload.valor = this.addItemForm.valor.trim();
      }
    } else if (cat === "cors_whitelist") {
      if (this.addItemForm.modoBatch) {
        const lines = (this.addItemForm.batchTexto || "")
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => l.length > 0);
        if (lines.length === 0) {
          this.notificarError("Lista vacía", "Ingresa al menos un origen CORS.");
          return;
        }
        payload.items = lines.map((valor) => ({ tipo: "origen", valor }));
      } else {
        if (!this.addItemForm.valor.trim()) {
          this.notificarError("Campo requerido", "Ingresa el origen CORS (ej. https://app.ejemplo.com).");
          return;
        }
        payload.tipo = "origen";
        payload.valor = this.addItemForm.valor.trim();
      }
    } else if (cat === "csp_policies") {
      if (this.addItemForm.tipo === "default_api") {
        const policy = (
          this.addItemForm.default_api || this.addItemForm.valor
        ).trim();
        if (!policy) {
          this.notificarError("Campo requerido", "Ingresa la directiva CSP para default_api.");
          return;
        }
        payload.default_api = policy;
      } else {
        if (!this.addItemForm.proyecto.trim() || !this.addItemForm.valor.trim()) {
          this.notificarError(
            "Campos requeridos",
            "Especifica el nombre del proyecto y su política CSP.",
          );
          return;
        }
        payload.proyecto = this.addItemForm.proyecto.trim();
        payload.ruta_url = this.addItemForm.ruta_url.trim();
        payload.valor = this.addItemForm.valor.trim();
      }
    } else {
      if (!this.addItemForm.valor.trim()) {
        this.notificarError("Campo requerido", "Ingresa el valor del elemento.");
        return;
      }
      payload.valor = this.addItemForm.valor.trim();
    }

    this.isMutatingItem = true;
    this.apiService.ForensicAddItem(this.selectedFile.nombre, payload).subscribe({
      next: (resp) => {
        this.isMutatingItem = false;
        modalRef.close();
        if (resp?.waf_status) this.wafStatus = resp.waf_status;
        this.notificarExito(
          resp?.msj || "Elemento agregado y aplicado en caliente",
        );
        this.cargarArchivosForenses(false);
      },
      error: (err) => {
        this.isMutatingItem = false;
        this.notificarError(
          "No se pudo agregar el elemento",
          err?.error?.msj || err?.error?.error || err?.message,
        );
        this.cdr.detectChanges();
      },
    });
  }

  eliminarElemento(item: ForensicElemento): void {
    if (!this.selectedFile) return;
    const etiqueta = item.clave ? `${item.clave} (${item.valor})` : item.valor;

    Swal.fire({
      title: "¿Eliminar elemento forense?",
      html: `<div class="text-left" style="font-size:0.9rem;">
        <p class="mb-2">Se eliminará en caliente de <strong>${this.escapeHtml(this.selectedFile.nombre)}</strong>:</p>
        <code style="display:block;padding:8px 10px;background:#f4f2fb;border-radius:8px;color:#5b537d;word-break:break-all;">${this.escapeHtml(etiqueta)}</code>
      </div>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#c4546b",
      cancelButtonColor: "#8c85a6",
    }).then((result) => {
      if (!result.isConfirmed || !this.selectedFile) return;

      const payload: ForensicDeleteItemRequest = {};
      if (this.selectedFile.categoria === "csp_policies" && item.clave) {
        payload.proyecto = item.clave;
      } else if (this.selectedFile.categoria === "waf_rules" && item.linea) {
        payload.linea = item.linea;
      } else {
        payload.tipo = item.tipo;
        payload.valor = item.valor;
      }

      this.isMutatingItem = true;
      this.apiService
        .ForensicDeleteItem(this.selectedFile.nombre, payload)
        .subscribe({
          next: (resp) => {
            this.isMutatingItem = false;
            if (resp?.waf_status) this.wafStatus = resp.waf_status;
            this.notificarExito(
              resp?.msj || "Elemento eliminado y WAF recargado",
            );
            this.cargarArchivosForenses(false);
          },
          error: (err) => {
            this.isMutatingItem = false;
            this.notificarError(
              "Error al eliminar elemento",
              err?.error?.msj || err?.error?.error || err?.message,
            );
            this.cdr.detectChanges();
          },
        });
    });
  }

  // =========================================================================
  // Modal: Crear y Eliminar Archivo Forense
  // =========================================================================

  abrirModalCrearArchivo(): void {
    this.createFileForm = {
      nombreBase: "",
      extension: ".rules",
      activo: true,
      modo: "combinar",
      contenidoInicial: "",
    };
    this.actualizarPlantillaNuevoArchivo();
    this.modalService.open(this.modalCreateFileTpl, {
      centered: true,
      size: "lg",
      backdrop: "static",
      windowClass: "forensic-modal-window",
    });
  }

  actualizarPlantillaNuevoArchivo(): void {
    if (this.createFileForm.extension === ".json") {
      this.createFileForm.contenidoInicial = JSON.stringify(
        {
          descripcion: "Política forense personalizada",
          items: [],
        },
        null,
        2,
      );
    } else {
      const activoStr = this.createFileForm.activo ? "si" : "no";
      this.createFileForm.contenidoInicial = `# Archivo de reglas WAF generado desde Consola Sandra
activo: ${activoStr}
modo: ${this.createFileForm.modo}

# Ejemplos:
# bloquear: .env
# regex: (?i)\\bunion\\b\\s+\\bselect\\b
`;
    }
  }

  crearArchivoForense(modalRef: any): void {
    const rawName = (this.createFileForm.nombreBase || "")
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, "");
    if (!rawName) {
      this.notificarError(
        "Nombre inválido",
        "Usa solo letras, números, guiones o puntos (ej. custom_sqli).",
      );
      return;
    }

    const fullName = rawName.endsWith(this.createFileForm.extension)
      ? rawName
      : `${rawName}${this.createFileForm.extension}`;

    this.isSavingFile = true;
    this.apiService
      .ForensicEdit(fullName, {
        contenido: this.createFileForm.contenidoInicial,
      })
      .subscribe({
        next: (resp) => {
          this.isSavingFile = false;
          modalRef.close();
          if (resp?.waf_status) this.wafStatus = resp.waf_status;
          this.notificarExito(
            resp?.msj || `Archivo ${fullName} creado y cargado en caliente`,
          );
          this.selectedFileName = fullName;
          this.cargarArchivosForenses(false);
        },
        error: (err) => {
          this.isSavingFile = false;
          this.notificarError(
            "No se pudo crear el archivo",
            err?.error?.msj || err?.error?.error || err?.message,
          );
          this.cdr.detectChanges();
        },
      });
  }

  eliminarArchivoActual(): void {
    if (!this.selectedFile || this.esArchivoProtegido(this.selectedFile)) {
      return;
    }
    const nombre = this.selectedFile.nombre;
    Swal.fire({
      title: `¿Eliminar ${nombre}?`,
      text: "El archivo será removido de ./forensic/ y el motor WAF se recargará en caliente.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Sí, eliminar archivo",
      cancelButtonText: "Cancelar",
      confirmButtonColor: "#c4546b",
      cancelButtonColor: "#8c85a6",
    }).then((result) => {
      if (!result.isConfirmed) return;
      this.isSavingFile = true;
      this.apiService.ForensicDeleteFile(nombre).subscribe({
        next: (resp) => {
          this.isSavingFile = false;
          if (resp?.waf_status) this.wafStatus = resp.waf_status;
          this.notificarExito(resp?.msj || `Archivo ${nombre} eliminado`);
          this.selectedFileName = "";
          this.selectedFile = null;
          this.cargarArchivosForenses(true);
        },
        error: (err) => {
          this.isSavingFile = false;
          this.notificarError(
            "No se pudo eliminar el archivo",
            err?.error?.msj || err?.error?.error || err?.message,
          );
          this.cdr.detectChanges();
        },
      });
    });
  }

  // =========================================================================
  // Utilidades y Métricas del Monitor
  // =========================================================================

  get totalElementosGlobales(): number {
    return this.archivos.reduce((acc, f) => acc + (f.total_elementos || 0), 0);
  }

  get conteoPorCategoria(): Record<string, number> {
    const res: Record<string, number> = {
      todos: this.archivos.length,
      waf: 0,
      cors: 0,
      csp: 0,
      ibs: 0,
      json: 0,
    };
    for (const a of this.archivos) {
      if (a.categoria === "waf_rules") res.waf++;
      if (a.categoria === "cors_whitelist") res.cors++;
      if (a.categoria === "csp_policies") res.csp++;
      if (this.isIbsPolicyFileName(a.nombre)) res.ibs++;
      if (a.extension?.toLowerCase() === ".json") res.json++;
    }
    return res;
  }

  private splitCsv(val: string): string[] {
    return (val || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }

  private parseIbsPolicyFromContent(nombre: string, raw: string): void {
    const lower = (nombre || "").toLowerCase();
    if (lower !== "ibs_allowlist.json" && lower !== "ibs_rbac.json") return;
    try {
      const data = JSON.parse(raw || "{}");
      if (lower === "ibs_allowlist.json") {
        this.ibsAllowlistForm = {
          enforce: data?.enforce !== false,
          block_metadata_ips: data?.block_metadata_ips !== false,
          allow_loopback: Boolean(data?.allow_loopback),
          allow_private_ips: Boolean(data?.allow_private_ips),
          allowed_hosts_text: Array.isArray(data?.allowed_hosts) ? data.allowed_hosts.join(", ") : "",
          allowed_cidrs_text: Array.isArray(data?.allowed_cidrs) ? data.allowed_cidrs.join(", ") : "",
          allowed_ports_text: Array.isArray(data?.allowed_ports) ? data.allowed_ports.join(", ") : "",
          allowed_protocols: Array.isArray(data?.allowed_protocols) ? [...data.allowed_protocols] : [],
        };
      } else {
        const rolesSrc = data?.roles || {};
        const rolesOut: Record<string, { users_text: string; profiles_text: string; app_roles_text: string }> = {};
        for (const rk of this.ibsRbacRoleKeys) {
          const r = rolesSrc[rk] || {};
          rolesOut[rk] = {
            users_text: Array.isArray(r.users) ? r.users.join(", ") : "",
            profiles_text: Array.isArray(r.profiles) ? r.profiles.join(", ") : "",
            app_roles_text: Array.isArray(r.app_roles) ? r.app_roles.join(", ") : "",
          };
        }
        this.ibsRbacForm = {
          enforce: data?.enforce !== false,
          audit_only: Boolean(data?.audit_only),
          domain_system_id: String(data?.domain_system_id || "sandra.app.consola"),
          dominio_acceso_map: {
            SOLO_LECTURA: data?.dominio_acceso_map?.SOLO_LECTURA || "observador",
            DELEGADO: data?.dominio_acceso_map?.DELEGADO || "operador_noc",
            LECTURA_ESCRITURA: data?.dominio_acceso_map?.LECTURA_ESCRITURA || "editor_reglas",
          },
          roles: rolesOut,
          updated_at: String(data?.updated_at || ""),
        };
      }
    } catch {
      // Si el JSON aún tiene errores sintácticos, el editor de código permite corregirlo
    }
  }

  public toggleIbsProtocol(proto: string): void {
    const idx = this.ibsAllowlistForm.allowed_protocols.indexOf(proto);
    if (idx >= 0) {
      this.ibsAllowlistForm.allowed_protocols.splice(idx, 1);
    } else {
      this.ibsAllowlistForm.allowed_protocols.push(proto);
    }
  }

  public guardarIbsAllowlist(): void {
    const payload = {
      enforce: Boolean(this.ibsAllowlistForm.enforce),
      block_metadata_ips: Boolean(this.ibsAllowlistForm.block_metadata_ips),
      allow_loopback: Boolean(this.ibsAllowlistForm.allow_loopback),
      allow_private_ips: Boolean(this.ibsAllowlistForm.allow_private_ips),
      allowed_hosts: this.splitCsv(this.ibsAllowlistForm.allowed_hosts_text),
      allowed_cidrs: this.splitCsv(this.ibsAllowlistForm.allowed_cidrs_text),
      allowed_ports: this.splitCsv(this.ibsAllowlistForm.allowed_ports_text),
      allowed_protocols: [...this.ibsAllowlistForm.allowed_protocols],
    };
    const json = JSON.stringify(payload, null, 2);
    this.isSavingFile = true;
    this.apiService.ForensicEdit("ibs_allowlist.json", { contenido: json }).subscribe({
      next: (resp) => {
        this.isSavingFile = false;
        this.editorContent = json;
        this.editorOriginalContent = json;
        this.editorDirty = false;
        if (resp?.waf_status) this.wafStatus = resp.waf_status;
        this.notificarExito(resp?.msj || "Política ibs_allowlist.json guardada y aplicada en caliente");
        this.cargarArchivosForenses(false);
      },
      error: (err) => {
        this.isSavingFile = false;
        this.notificarError("Error al guardar ibs_allowlist.json", err?.error?.msj || err?.error?.error || err?.message);
        this.cdr.detectChanges();
      },
    });
  }

  public guardarIbsRbac(): void {
    const rolesPayload: Record<string, any> = {};
    for (const rk of this.ibsRbacRoleKeys) {
      const r = this.ibsRbacForm.roles[rk] || { users_text: "", profiles_text: "", app_roles_text: "" };
      rolesPayload[rk] = {
        users: this.splitCsv(r.users_text),
        profiles: this.splitCsv(r.profiles_text),
        app_roles: this.splitCsv(r.app_roles_text),
      };
    }
    const payload = {
      enforce: Boolean(this.ibsRbacForm.enforce),
      audit_only: Boolean(this.ibsRbacForm.audit_only),
      domain_system_id: (this.ibsRbacForm.domain_system_id || "sandra.app.consola").trim(),
      dominio_acceso_map: { ...this.ibsRbacForm.dominio_acceso_map },
      roles: rolesPayload,
      updated_at: new Date().toISOString(),
    };
    const json = JSON.stringify(payload, null, 2);
    this.isSavingFile = true;
    this.apiService.ForensicEdit("ibs_rbac.json", { contenido: json }).subscribe({
      next: (resp) => {
        this.isSavingFile = false;
        this.ibsRbacForm.updated_at = payload.updated_at;
        this.editorContent = json;
        this.editorOriginalContent = json;
        this.editorDirty = false;
        if (resp?.waf_status) this.wafStatus = resp.waf_status;
        this.notificarExito(resp?.msj || "Política ibs_rbac.json guardada y aplicada en caliente");
        this.cargarArchivosForenses(false);
      },
      error: (err) => {
        this.isSavingFile = false;
        this.notificarError("Error al guardar ibs_rbac.json", err?.error?.msj || err?.error?.error || err?.message);
        this.cdr.detectChanges();
      },
    });
  }

  public aplicarPlantillaIbsEnCrear(tipo: "allowlist" | "rbac"): void {
    this.createFileForm.extension = ".json";
    if (tipo === "allowlist") {
      this.createFileForm.nombreBase = "ibs_allowlist.json";
      this.createFileForm.contenidoInicial = JSON.stringify(
        {
          enforce: true,
          block_metadata_ips: true,
          allow_loopback: false,
          allow_private_ips: false,
          allowed_hosts: ["10.112.2.50", "as400.bdt.com.ve"],
          allowed_cidrs: ["10.112.0.0/16"],
          allowed_ports: ["21", "22", "23", "1433", "1521", "3306", "5432", "9001-9060", "27017"],
          allowed_protocols: [
            "ebcdic_echo",
            "tcp_only",
            "tls_handshake",
            "ftp",
            "sftp",
            "telnet",
            "postgres",
            "mysql",
            "mongodb",
            "mssql",
            "oracle",
            "db_driver",
          ],
        },
        null,
        2,
      );
    } else {
      this.createFileForm.nombreBase = "ibs_rbac.json";
      this.createFileForm.contenidoInicial = JSON.stringify(
        {
          enforce: true,
          audit_only: false,
          domain_system_id: "sandra.app.consola",
          dominio_acceso_map: {
            SOLO_LECTURA: "observador",
            DELEGADO: "operador_noc",
            LECTURA_ESCRITURA: "editor_reglas",
          },
          roles: {
            observador: { users: [], profiles: ["Observador", "Auditor"], app_roles: ["observador"] },
            operador_noc: { users: [], profiles: ["Operador NOC", "Operador"], app_roles: ["operador_noc"] },
            editor_reglas: { users: [], profiles: ["Editor IBS", "Programador"], app_roles: ["editor_reglas"] },
            administrador: { users: ["root", "xterm"], profiles: ["Administrador"], app_roles: ["administrador"] },
          },
          updated_at: new Date().toISOString(),
        },
        null,
        2,
      );
    }
  }

  public irAMonitorIbs(): void {
    this.router.navigate(["/tools/ibs-monitor"]);
  }

  get tiposReglaDisponibles(): string[] {
    const set = new Set<string>();
    for (const el of this.selectedFile?.elementos || []) {
      if (el.tipo) set.add(el.tipo);
    }
    return Array.from(set);
  }

  get editorLineCount(): number {
    if (!this.editorContent) return 0;
    return this.editorContent.split(/\r?\n/).length;
  }

  get editorCharCount(): number {
    return (this.editorContent || "").length;
  }

  esArchivoProtegido(
    file: ForensicFileSummary | ForensicReadResponse | null,
  ): boolean {
    if (!file) return true;
    if (file.protegido) return true;
    return (
      file.nombre === "cors_whitelist.json" ||
      file.nombre === "csp_policies.json"
    );
  }

  etiquetaCategoria(cat: string): string {
    switch (cat) {
      case "waf_rules":
        return "Reglas WAF";
      case "cors_whitelist":
        return "CORS Whitelist";
      case "csp_policies":
        return "Cartilla CSP";
      default:
        return "Personalizado";
    }
  }

  iconoCategoria(cat: string): string {
    switch (cat) {
      case "waf_rules":
        return "shield";
      case "cors_whitelist":
        return "globe";
      case "csp_policies":
        return "lock";
      default:
        return "file-text";
    }
  }

  copiarTexto(texto: string): void {
    if (!texto) return;
    navigator.clipboard?.writeText(texto).then(() => {
      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: "Copiado al portapapeles",
        showConfirmButton: false,
        timer: 1600,
      });
    });
  }

  private notificarExito(titulo: string): void {
    Swal.fire({
      toast: true,
      position: "top-end",
      icon: "success",
      title: titulo,
      showConfirmButton: false,
      timer: 2600,
      timerProgressBar: true,
    });
  }

  private notificarError(titulo: string, detalle?: string): void {
    Swal.fire({
      icon: "error",
      title: titulo,
      text: detalle || "Verifica la conexión con el núcleo Sandra.",
      confirmButtonColor: "#6e5fa8",
    });
  }

  private escapeHtml(str: string): string {
    return (str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
}
