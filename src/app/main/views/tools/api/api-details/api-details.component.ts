import {
  ChangeDetectorRef,
  Component,
  OnInit,
  OnDestroy,
  ViewEncapsulation,
} from "@angular/core";
import { DomSanitizer, SafeHtml } from "@angular/platform-browser";
import { ActivatedRoute, Router, RouterModule } from "@angular/router";
import { NgbModal, NgbModule } from "@ng-bootstrap/ng-bootstrap";
import { ApiService, IAPICore } from "@services/apicore/api.service";
import { UtilService } from "@services/util/util.service";
import JSONFormatter from "json-formatter-js";
import Swal from "sweetalert2";
import { CommonModule } from "@angular/common";
import { FormControl, FormsModule, ReactiveFormsModule } from "@angular/forms";
import { Subject } from "rxjs";
import { takeUntil } from "rxjs/operators";
import { CoreDirectivesModule } from "@core/directives/directives";
import { CorePipesModule } from "@core/pipes/pipes.module";
import { NgSelectModule } from "@ng-select/ng-select";
import { CodemirrorModule } from "@ctrl/ngx-codemirror";
import 'app/shared/codemirror-setup';
import { ContentHeaderComponent } from "app/layout/components/content-header/content-header.component";
import { environment } from "environments/environment";
import { DominioService } from "@services/seguridad/dominio.service";
import { SandraMarkdownPipe } from "app/shared/pipes/sandra-markdown.pipe";
import { marked } from "marked";

export type CodeLangId = "ts" | "php" | "java" | "go" | "flutter" | "curl" | "postman";

export interface CodeLangOption {
  id: CodeLangId;
  label: string;
  shortLabel: string;
  badge: string;
  ext: string;
  subtitle: string;
}

interface ExtractedApiField {
  name: string;
  rawType: string;
  sampleValue: any;
  section?: string;
}

@Component({
  selector: "app-api-details",
  templateUrl: "./api-details.component.html",
  styleUrls: ["./api-details.component.scss"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "ecommerce-application" },
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    CoreDirectivesModule,
    CorePipesModule,
    NgbModule,
    NgSelectModule,
    CodemirrorModule,
    ContentHeaderComponent,
    SandraMarkdownPipe,
  ],
})
export class ApiDetailsComponent implements OnInit, OnDestroy {
  private _unsubscribeAll = new Subject<void>();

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
    traza: false,
    columnas: "",
    prefijo: "",
  };

  public apiPromover: IAPICore = {
    funcion: "",
    entorno: "",
  };

  public contentHeader: object;
  public rutaURL: string = "";
  public xentorno: string = "";
  public resultado: any;
  public xresultado: any;

  public activeSection: "resumen" | "esquema" | "laboratorio" | "codigo" = "resumen";
  public isLoadingApi: boolean = false;
  public apiLoadError: string = "";
  public rawApiResponseJson: string = "";
  public mostrarRespuestaCruda: boolean = false;
  public isExecuting: boolean = false;
  public executionTimeMs: number | null = null;

  // Lazy Autocomplete Switcher for Driver APIs
  public driverApis: any[] = [];
  public isLoadingDriverApis: boolean = false;
  public driverApisLoaded: boolean = false;
  public quickSwitchApiCtrl = new FormControl<any>(null);

  public codeTypeJsCtrl = new FormControl("");
  get codeTypeJs(): string {
    return this.codeTypeJsCtrl.value || "";
  }
  public highlightedCodeLines: SafeHtml[] = [];

  public selectedCodeLang: CodeLangId = "ts";
  public readonly codeLangOptions: CodeLangOption[] = [
    {
      id: "ts",
      label: "TypeScript / Angular",
      shortLabel: "TypeScript",
      badge: "TS",
      ext: "service.ts",
      subtitle: "ApiService + IAPICore (Angular)",
    },
    {
      id: "php",
      label: "PHP",
      shortLabel: "PHP",
      badge: "PHP",
      ext: "Client.php",
      subtitle: "Cliente HTTP cURL + DTO",
    },
    {
      id: "java",
      label: "Java",
      shortLabel: "Java",
      badge: "JAVA",
      ext: "Client.java",
      subtitle: "Java 11+ HttpClient + DTO",
    },
    {
      id: "go",
      label: "Go",
      shortLabel: "Go",
      badge: "GO",
      ext: "client.go",
      subtitle: "net/http + Structs JSON",
    },
    {
      id: "flutter",
      label: "Flutter / Dart",
      shortLabel: "Flutter",
      badge: "DART",
      ext: "service.dart",
      subtitle: "package:http + crypto HMAC",
    },
    {
      id: "curl",
      label: "cURL (Bash)",
      shortLabel: "cURL",
      badge: "SH",
      ext: "request.sh",
      subtitle: "Bash + OpenSSL HMAC-SHA256",
    },
    {
      id: "postman",
      label: "Postman (Guía + Script)",
      shortLabel: "Postman",
      badge: "PM",
      ext: "postman.md",
      subtitle: "Pre-request Script CryptoJS",
    },
  ];

  get activeCodeLangOption(): CodeLangOption {
    return (
      this.codeLangOptions.find((l) => l.id === this.selectedCodeLang) ||
      this.codeLangOptions[0]
    );
  }

  get fullEndpointUrl(): string {
    const base = (environment.apiUrl || "https://localhost").replace(/\/+$/, "");
    const path = this.xentorno || `${environment.API}crud:${environment.publicAppId}`;
    return `${base}${path.startsWith("/") ? path : "/" + path}`;
  }

  get activeApiHash(): string {
    const path = String(this.xentorno || "");
    const idx = path.indexOf("crud:");
    if (idx !== -1) {
      return path.slice(idx + 5).split(/[?#]/)[0].trim() || environment.publicAppId;
    }
    return environment.publicAppId;
  }

  get activeCodeFilename(): string {
    const fn = this.xAPI?.funcion || this.rutaURL || "sandra_api";
    const pascal = this.toPascalCase(fn);
    const snake = this.toSnakeCase(fn);
    switch (this.selectedCodeLang) {
      case "php":
        return `${pascal}Client.php`;
      case "java":
        return `${pascal}Client.java`;
      case "go":
        return `${snake}_client.go`;
      case "flutter":
        return `${snake}_service.dart`;
      case "curl":
        return `${snake}.sh`;
      case "postman":
        return `${snake}_postman.md`;
      default:
        return `${snake}.service.ts`;
    }
  }

  public xparametroCtrl = new FormControl("");
  get xparametro(): string {
    return this.xparametroCtrl.value || "";
  }

  public valoresCtrl = new FormControl("{\n  \n}");
  get valores(): string {
    return this.valoresCtrl.value || "";
  }

  public codeMirrorOptions: any = {
    lineNumbers: true,
    theme: "idea",
    mode: "javascript",
    lineWrapping: true,
  };

  public data: any;
  public urlControl = "";
  public driversAPP = "";
  public url = "";
  public parsedEntradas: any = null;

  public UpdateAPI = {};

  constructor(
    private rutaActiva: ActivatedRoute,
    private router: Router,
    private apiService: ApiService,
    private modalService: NgbModal,
    private utilservice: UtilService,
    private cdr: ChangeDetectorRef,
    private sanitizer: DomSanitizer,
    public dominioService: DominioService,
  ) {}

  get canWriteDominio(): boolean {
    return this.dominioService.canWriteApp(
      this.url || this.xAPI?.aplicacion,
      "GESTION_API",
    );
  }

  ngOnInit(): void {
    this.rutaActiva.params
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe((params) => {
        this.rutaURL = params["id"] || "";
        this.urlControl = params["ruta"] || "";
        this.initRouteContext();
      });
  }

  ngOnDestroy(): void {
    this._unsubscribeAll.next();
    this._unsubscribeAll.complete();
  }

  private initRouteContext(): void {
    let urlPath = "";
    if (this.urlControl) {
      try {
        const valor = atob(this.urlControl).split("|");
        this.driversAPP = valor[0] || "";
        this.url = valor[1] || "";
        urlPath = "/" + this.url;
      } catch (e) {
        urlPath = "";
      }
    }

    if (this.url && !this.dominioService.canAccessApp(this.url, "GESTION_API")) {
      this.utilservice.AlertMini(
        "top-end",
        "warning",
        "Tu dominio no autoriza acceso a la gestión de APIs de esta aplicación.",
        3200,
      );
      this.router.navigate(["/tools/applications"]);
      return;
    }

    this.contentHeader = {
      headerTitle: "Detalle API REST",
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
            name: this.url || "Api",
            isLink: true,
            link: "/tools/applications" + urlPath,
          },
          {
            name: this.driversAPP || "Catálogo",
            isLink: true,
            link: "/tools/applications/api-list/" + this.urlControl,
          },
          {
            name: this.rutaURL,
            isLink: false,
          },
        ],
      },
    };

    this.ConsultarAPI(this.rutaURL);
  }

  setSection(sec: "resumen" | "esquema" | "laboratorio" | "codigo"): void {
    this.activeSection = sec;
    this.cdr.detectChanges();

    if (sec === "resumen" || sec === "esquema") {
      setTimeout(() => this.renderEntradasJson(), 50);
    } else if (sec === "laboratorio") {
      this.prepareLabContext();
      if (this.xresultado) {
        setTimeout(() => this.renderResultadoJson("xrs-inline"), 50);
      }
    } else if (sec === "codigo") {
      this.generateCodeSnippet();
    }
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
    if (typeof data === "object" && (data.funcion || data.Funcion || data._id)) {
      return [data];
    }
    return [];
  }

  ConsultarAPI(api: string): void {
    if (!api) return;
    this.isLoadingApi = true;
    this.apiLoadError = "";
    this.rawApiResponseJson = "";
    this.mostrarRespuestaCruda = false;

    // Preservar siempre el nombre de función de la ruta para evitar enlaces rotos (update-api//...)
    this.xAPI = {
      ...this.xAPI,
      funcion: api,
    };

    const apiConnect = {
      funcion: environment.functions.LISTAR_APIS_ID,
      parametros: api,
    };
    this.apiService.Ejecutar(apiConnect).subscribe({
      next: (data) => {
        this.isLoadingApi = false;
        const lista = this.extraerListaRespuesta(data);
        if (lista.length > 0) {
          this.xAPI = { ...lista[0], funcion: lista[0].funcion || api };
        } else {
          const serverMsg =
            (data && typeof data === "object" && (data.msj || data.Mensaje || data.mensaje || data.error)) ||
            "El servidor devolvió una respuesta vacía o con formato no reconocido para esta función.";
          this.apiLoadError = `No se pudieron cargar los datos de "${api}" desde ${environment.functions.LISTAR_APIS_ID}: ${serverMsg}`;
          try {
            this.rawApiResponseJson = JSON.stringify(data ?? { detalle: "Respuesta vacía" }, null, 2);
          } catch {
            this.rawApiResponseJson = String(data);
          }
          // Asegurar que xAPI.funcion nunca quede vacío
          this.xAPI.funcion = api;
        }

        const apiPrefix = this.xAPI?.entorno === "produccion" ? "/v1/" : "/devel/";
        const endpointHash = this.xAPI?.id || (this.xAPI as any)?.hash || environment.publicAppId;
        this.xentorno = `${apiPrefix}api/crud:${endpointHash}`;
        this.data = this.xAPI;

        // Parse JSON string if needed
        let entradasData: any = this.xAPI?.entradas;
        if (typeof entradasData === "string" && entradasData.trim()) {
          try {
            entradasData = JSON.parse(entradasData);
          } catch (e) {
            entradasData = { raw: this.xAPI.entradas };
          }
        } else if (!entradasData) {
          entradasData = { info: "Esta API no define parámetros de entrada estructurados." };
        }
        this.parsedEntradas = entradasData;

        this.generateCodeSnippet();
        this.cdr.detectChanges();

        setTimeout(() => {
          this.renderEntradasJson();
        }, 60);
      },
      error: (error) => {
        this.isLoadingApi = false;
        const status = error?.status ? `HTTP ${error.status}` : "Error de red";
        const msg = error?.error?.Mensaje || error?.error?.msj || error?.message || "Error al consultar la API";
        this.apiLoadError = `Fallo al consultar "${api}" (${status}): ${msg}`;
        try {
          this.rawApiResponseJson = JSON.stringify(error?.error || error, null, 2);
        } catch {
          this.rawApiResponseJson = String(msg);
        }
        this.xAPI.funcion = api;
        console.error("Error en ConsultarAPI:", error);
        this.cdr.detectChanges();
      },
    });
  }

  private renderEntradasJson(): void {
    const targets = ["xrsx", "xrsx-schema"];
    targets.forEach((id) => {
      const container = document.getElementById(id);
      if (container && this.parsedEntradas) {
        container.innerHTML = "";
        const formatter = new JSONFormatter(this.parsedEntradas, 2, {
          theme: "dark",
        });
        container.appendChild(formatter.render());
      }
    });
  }

  private renderResultadoJson(targetId: string): void {
    const container = document.getElementById(targetId);
    if (container && this.xresultado !== undefined) {
      container.innerHTML = "";
      const formatter = new JSONFormatter(this.xresultado, 2);
      container.appendChild(formatter.render());
    }
  }

  private prepareLabContext(): void {
    const apiPrefix = this.xAPI?.entorno === "produccion" ? "/v1/" : "/devel/";
    const endpointHash = this.xAPI?.id || (this.xAPI as any)?.hash || environment.publicAppId;
    this.xentorno = `${apiPrefix}api/crud:${endpointHash}`;
    this.data = this.xAPI;
  }

  limpiarResultadoLab(): void {
    this.xresultado = null;
    this.executionTimeMs = null;
    ["xrs", "xrs-inline"].forEach((id) => {
      const container = document.getElementById(id);
      if (container) container.innerHTML = "";
    });
    this.cdr.detectChanges();
  }

  setCodeLang(lang: CodeLangId): void {
    this.selectedCodeLang = lang;
    this.generateCodeSnippet();
    this.cdr.detectChanges();
  }

  descargarCodigoEjemplo(): void {
    const code = this.codeTypeJs;
    if (!code) {
      this.utilservice.AlertMini("top-end", "warning", "No hay código para descargar", 2000);
      return;
    }
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = this.activeCodeFilename;
    link.click();
    window.URL.revokeObjectURL(url);
  }

  private toPascalCase(str: string): string {
    const cleaned = (str || "SandraApi").replace(/[^a-zA-Z0-9]+/g, " ").trim();
    if (!cleaned) return "SandraApi";
    const pascal = cleaned
      .split(/\s+/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join("");
    return /^[0-9]/.test(pascal) ? `Api${pascal}` : pascal;
  }

  private toCamelCase(str: string): string {
    const pascal = this.toPascalCase(str);
    return pascal.charAt(0).toLowerCase() + pascal.slice(1);
  }

  private toSnakeCase(str: string): string {
    const cleaned = (str || "sandra_api")
      .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .toLowerCase();
    return cleaned || "sandra_api";
  }

  private sampleValueForType(rawType: string, defaultVal?: any): any {
    if (defaultVal !== undefined && defaultVal !== null && defaultVal !== "") {
      return defaultVal;
    }
    const t = (rawType || "string").toLowerCase();
    if (t === "int" || t === "integer" || t === "number") return 1;
    if (t === "dbl" || t === "double" || t === "float") return 10.5;
    if (t === "boo" || t === "bool" || t === "boolean") return true;
    if (t === "date" || t === "orcdt") return "2026-01-15";
    return "valor_ejemplo";
  }

  private extractInputFields(): ExtractedApiField[] {
    const fields: ExtractedApiField[] = [];
    const seen = new Set<string>();
    const pushField = (name: string, rawType: string, sample: any, section?: string) => {
      const cleanName = (name || "").trim();
      if (!cleanName || seen.has(cleanName)) return;
      seen.add(cleanName);
      fields.push({
        name: cleanName,
        rawType: (rawType || "string").toLowerCase(),
        sampleValue: this.sampleValueForType(rawType, sample),
        section,
      });
    };

    // 1. Intentar extraer desde el JSON del laboratorio si el usuario colocó un objeto válido
    const labRaw = (this.valores || "").trim();
    if (labRaw && labRaw !== "{}" && labRaw !== "{\n  \n}") {
      try {
        const parsedLab = JSON.parse(labRaw);
        if (parsedLab && typeof parsedLab === "object" && !Array.isArray(parsedLab)) {
          Object.entries(parsedLab).forEach(([k, v]) => {
            const inferred =
              typeof v === "boolean"
                ? "boo"
                : typeof v === "number"
                  ? Number.isInteger(v)
                    ? "int"
                    : "dbl"
                  : "string";
            pushField(k, inferred, v);
          });
          if (fields.length > 0) return fields;
        }
      } catch {
        // Ignorar si no es JSON válido
      }
    }

    // 2. Extraer desde xAPI.entradas (soportando DML $values/$set/$where, array legacy o plano)
    const src = this.parsedEntradas;
    if (!src || (typeof src === "object" && "info" in src && Object.keys(src).length === 1)) {
      return fields;
    }

    if (Array.isArray(src)) {
      src.forEach((group: any) => {
        if (Array.isArray(group?.entradas)) {
          group.entradas.forEach((e: any) => {
            pushField(e.alias || e.campo || e.nombre, e.tipo || "string", e.defecto);
          });
        } else if (group?.alias || group?.campo) {
          pushField(group.alias || group.campo, group.tipo || "string", group.defecto);
        }
      });
    } else if (typeof src === "object") {
      const dmlKeys = ["$values", "$set", "$where"];
      const hasDml = dmlKeys.some((k) => Array.isArray(src[k]));
      if (hasDml) {
        dmlKeys.forEach((section) => {
          if (Array.isArray(src[section])) {
            src[section].forEach((item: any) => {
              pushField(
                item.alias || item.campo || item.nombre,
                item.tipo || "string",
                item.defecto,
                section,
              );
            });
          }
        });
      } else {
        Object.entries(src).forEach(([k, v]) => {
          if (k === "raw") return;
          const inferred =
            typeof v === "boolean"
              ? "boo"
              : typeof v === "number"
                ? Number.isInteger(v)
                  ? "int"
                  : "dbl"
                : "string";
          pushField(k, inferred, v);
        });
      }
    }

    return fields;
  }

  private mapType(rawType: string, lang: CodeLangId): string {
    const t = (rawType || "string").toLowerCase();
    const isInt = t === "int" || t === "integer";
    const isDbl = t === "dbl" || t === "double" || t === "float";
    const isBool = t === "boo" || t === "bool" || t === "boolean";

    switch (lang) {
      case "ts":
        if (isInt || isDbl) return "number";
        if (isBool) return "boolean";
        return "string";
      case "php":
        if (isInt) return "int";
        if (isDbl) return "float";
        if (isBool) return "bool";
        return "string";
      case "java":
        if (isInt) return "Integer";
        if (isDbl) return "Double";
        if (isBool) return "Boolean";
        return "String";
      case "go":
        if (isInt) return "int";
        if (isDbl) return "float64";
        if (isBool) return "bool";
        return "string";
      case "flutter":
        if (isInt) return "int";
        if (isDbl) return "double";
        if (isBool) return "bool";
        return "String";
    }
  }

  private formatLiteral(val: any, lang: CodeLangId): string {
    if (typeof val === "boolean") return val ? "true" : "false";
    if (typeof val === "number") return String(val);
    const escaped = String(val ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    if (lang === "ts" || lang === "php" || lang === "flutter") {
      const sq = String(val ?? "").replace(/\\/g, "\\\\").replace(/'/g, "\\'");
      return `'${sq}'`;
    }
    return `"${escaped}"`;
  }

  private generateCodeSnippet(): void {
    const fn = this.xAPI?.funcion || this.rutaURL || "MI_FUNCION_API";
    const drv = this.xAPI?.driver || this.driversAPP || "MGDBA";
    const col = this.xAPI?.coleccion || "";
    const entorno = this.xAPI?.entorno || "desarrollo";
    const parametros = this.xparametro || "";
    const fullUrl = this.fullEndpointUrl;
    const fields = this.extractInputFields();

    let snippet = "";
    switch (this.selectedCodeLang) {
      case "php":
        snippet = this.buildPhpSnippet(fn, drv, col, entorno, parametros, fullUrl, fields);
        break;
      case "java":
        snippet = this.buildJavaSnippet(fn, drv, col, entorno, parametros, fullUrl, fields);
        break;
      case "go":
        snippet = this.buildGoSnippet(fn, drv, col, entorno, parametros, fullUrl, fields);
        break;
      case "flutter":
        snippet = this.buildFlutterSnippet(fn, drv, col, entorno, parametros, fullUrl, fields);
        break;
      case "curl":
        snippet = this.buildCurlSnippet(fn, drv, col, entorno, parametros, fullUrl, fields);
        break;
      case "postman":
        snippet = this.buildPostmanSnippet(fn, drv, col, entorno, parametros, fullUrl, fields);
        break;
      case "ts":
      default:
        snippet = this.buildTypeScriptSnippet(fn, drv, col, entorno, parametros, fullUrl, fields);
        break;
    }

    this.codeTypeJsCtrl.setValue(snippet, { emitEvent: false });
    this.highlightedCodeLines = this.buildHighlightedLines(snippet, this.selectedCodeLang);
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  private buildHighlightedLines(code: string, lang: CodeLangId): SafeHtml[] {
    const normalized = (code || "").replace(/\r\n/g, "\n").replace(/\t/g, "  ");
    const lines = normalized.split("\n");
    let inBlockComment = false;

    const kwSet = new Set([
      "import", "export", "from", "class", "interface", "type", "extends", "implements",
      "public", "private", "protected", "readonly", "static", "final", "const", "let", "var",
      "function", "func", "return", "async", "await", "new", "try", "catch", "throw", "throws",
      "if", "else", "for", "switch", "case", "break", "default", "package", "struct", "defer",
      "required", "void", "declare", "namespace", "use", "strict_types", "echo", "print_r",
      "<?php", "=>",
    ]);

    const typeSet = new Set([
      "IAPICore", "IAPICoreRequest", "ApiService", "Observable", "HttpClient", "HttpRequest",
      "HttpResponse", "ObjectMapper", "Duration", "URI", "String", "Integer", "Double", "Boolean",
      "Map", "LinkedHashMap", "Object", "Exception", "RuntimeException", "Throwable",
      "Future", "Record", "Promise", "Context", "SandraApiClient", "SandraClient", "SandraApiService",
      "string", "number", "boolean", "any", "int", "float", "float64", "bool", "byte", "error", "dynamic",
    ]);

    const boolNullSet = new Set(["true", "false", "null", "nil", "undefined", "this", "self"]);

    // Tokenizador en una sola pasada (sin colisiones de reemplazos)
    const tokenRegex =
      /(\/\/.*$|\/\*[\s\S]*?\*\/|^\s*\*.*$|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|@[A-Za-z_]\w*|\$[A-Za-z_]\w*|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b|<\?php)/gm;

    return lines.map((rawLine) => {
      if (!rawLine.length) {
        return this.sanitizer.bypassSecurityTrustHtml("&nbsp;");
      }

      const trimmed = rawLine.trim();
      if (inBlockComment) {
        const endIdx = rawLine.indexOf("*/");
        if (endIdx !== -1) {
          inBlockComment = false;
        }
        return this.sanitizer.bypassSecurityTrustHtml(
          `<span class="tok-comment">${this.escapeHtml(rawLine)}</span>`,
        );
      }

      if (trimmed.startsWith("/*") && !trimmed.includes("*/")) {
        inBlockComment = true;
        return this.sanitizer.bypassSecurityTrustHtml(
          `<span class="tok-comment">${this.escapeHtml(rawLine)}</span>`,
        );
      }

      let out = "";
      let lastIndex = 0;
      tokenRegex.lastIndex = 0;
      let match: RegExpExecArray | null;

      while ((match = tokenRegex.exec(rawLine)) !== null) {
        const idx = match.index;
        const tok = match[0];

        if (idx > lastIndex) {
          out += this.escapeHtml(rawLine.slice(lastIndex, idx));
        }

        const esc = this.escapeHtml(tok);
        if (tok.startsWith("//") || tok.startsWith("/*") || /^\s*\*/.test(tok)) {
          out += `<span class="tok-comment">${esc}</span>`;
        } else if (tok.startsWith("'") || tok.startsWith('"') || tok.startsWith("`")) {
          out += `<span class="tok-string">${esc}</span>`;
        } else if (tok.startsWith("@")) {
          out += `<span class="tok-decorator">${esc}</span>`;
        } else if (tok.startsWith("$") && lang === "php") {
          out += `<span class="tok-var">${esc}</span>`;
        } else if (/^\d/.test(tok)) {
          out += `<span class="tok-number">${esc}</span>`;
        } else if (boolNullSet.has(tok)) {
          out += `<span class="tok-literal">${esc}</span>`;
        } else if (kwSet.has(tok)) {
          out += `<span class="tok-keyword">${esc}</span>`;
        } else if (typeSet.has(tok) || (/^[A-Z][A-Za-z0-9_]*$/.test(tok) && tok.length > 1)) {
          out += `<span class="tok-type">${esc}</span>`;
        } else {
          out += esc;
        }

        lastIndex = idx + tok.length;
      }

      if (lastIndex < rawLine.length) {
        out += this.escapeHtml(rawLine.slice(lastIndex));
      }

      return this.sanitizer.bypassSecurityTrustHtml(out || "&nbsp;");
    });
  }

  private buildTypeScriptSnippet(
    fn: string,
    drv: string,
    col: string,
    entorno: string,
    parametros: string,
    fullUrl: string,
    fields: ExtractedApiField[],
  ): string {
    const pascal = this.toPascalCase(fn);
    const camel = this.toCamelCase(fn);

    const interfaceBody =
      fields.length > 0
        ? fields
            .map(
              (f) =>
                `  ${f.name}?: ${this.mapType(f.rawType, "ts")};${f.section ? ` // ${f.section}` : ""}`,
            )
            .join("\n")
        : `  // Esta API no define campos obligatorios en entradas\n  [clave: string]: any;`;

    const sampleObj =
      fields.length > 0
        ? `{\n${fields.map((f) => `  ${f.name}: ${this.formatLiteral(f.sampleValue, "ts")},`).join("\n")}\n}`
        : `{}`;

    return `/**
 * ============================================================================
 * Sandra Core · Ejemplo Autónomo en TypeScript / Angular (HttpClient + HMAC)
 * Endpoint: POST ${fullUrl}
 * Función : ${fn}  |  Driver: ${drv}  |  Entorno: ${entorno.toUpperCase()}
 * ============================================================================
 */
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, from, switchMap } from 'rxjs';

export interface IAPICore {
  funcion: string;
  parametros?: string;
  valores?: string;
  coleccion?: string;
  driver?: string;
  entorno?: string;
  retorna?: boolean;
}

// 1. Interface de entrada tipada para la función ${fn}
export interface I${pascal}Payload {
${interfaceBody}
}

// 2. Servicio autónomo con firma dinámica HMAC-SHA256 (sin dependencias internas)
@Injectable({ providedIn: 'root' })
export class ${pascal}Service {
  private readonly endpointUrl = '${fullUrl}';
  private readonly apiHash = '${this.activeApiHash}';

  constructor(private readonly http: HttpClient) {}

  private async firmarHmacSha256(mensaje: string, secretHash: string): Promise<string> {
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      enc.encode(secretHash),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const sigBuffer = await crypto.subtle.sign('HMAC', key, enc.encode(mensaje));
    return Array.from(new Uint8Array(sigBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  ejecutar${pascal}(
    jwtToken: string,
    payload: I${pascal}Payload = {},
    parametros: string = '${parametros}'
  ): Observable<any> {
    if (!jwtToken?.trim() || !this.apiHash?.trim()) {
      throw new Error('jwtToken y Web-Api-Key (apiHash) son obligatorios.');
    }

    const xAPI: IAPICore = {
      funcion: '${fn}',
      parametros,
      valores: Object.keys(payload).length > 0 ? JSON.stringify(payload) : '',${col ? `\n      coleccion: '${col}',` : ""}
      driver: '${drv}',
      entorno: '${entorno}',
      retorna: ${Boolean(this.xAPI?.retorna)},
    };

    const rawBody = JSON.stringify(xAPI);
    const ts = Date.now().toString();

    return from(this.firmarHmacSha256(rawBody + ts, this.apiHash)).pipe(
      switchMap((signature) => {
        const headers = new HttpHeaders({
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: \`Bearer \${jwtToken}\`,
          'Web-Api-Key': this.apiHash,
          'X-Timestamp': ts,
          'X-Signature': signature,
        });
        return this.http.post<any>(this.endpointUrl, rawBody, { headers });
      })
    );
  }
}

// 3. Uso en un Componente Angular
const jwt = sessionStorage.getItem('token') || 'TU_TOKEN_JWT_AQUI';
const ${camel}Payload: I${pascal}Payload = ${sampleObj};

this.${camel}Service.ejecutar${pascal}(jwt, ${camel}Payload, '${parametros}').subscribe({
  next: (response) => {
    console.log('Respuesta ${fn}:', response);
  },
  error: (err) => {
    console.error('Error ejecutando ${fn}:', err);
  },
});`;
  }

  private buildPhpSnippet(
    fn: string,
    drv: string,
    col: string,
    entorno: string,
    parametros: string,
    fullUrl: string,
    fields: ExtractedApiField[],
  ): string {
    const pascal = this.toPascalCase(fn);

    const dtoProps =
      fields.length > 0
        ? fields
            .map(
              (f) =>
                `        public ?${this.mapType(f.rawType, "php")} $${this.toCamelCase(f.name)} = ${this.formatLiteral(f.sampleValue, "php")},`,
            )
            .join("\n")
        : `        public array $extra = [],`;

    const dtoToArray =
      fields.length > 0
        ? fields
            .map((f) => `            '${f.name}' => $this->${this.toCamelCase(f.name)},`)
            .join("\n")
        : `            ...$this->extra,`;

    return `<?php
/**
 * ============================================================================
 * Sandra Core · Ejemplo de Consumo en PHP 8.1+ (cURL)
 * Endpoint: POST ${fullUrl}
 * Función : ${fn}  |  Driver: ${drv}  |  Entorno: ${entorno.toUpperCase()}
 * ============================================================================
 */
declare(strict_types=1);

// 1. DTO de entrada para la función ${fn}
final class ${pascal}Payload
{
    public function __construct(
${dtoProps}
    ) {}

    public function toArray(): array
    {
        return [
${dtoToArray}
        ];
    }
}

// 2. Cliente reutilizable para Sandra Core (contrato IAPICore + Firma HMAC-SHA256)
final class SandraApiClient
{
    public function __construct(
        private readonly string $endpointUrl,
        private readonly string $bearerToken,
        private readonly string $apiHash = '${this.activeApiHash}',
    ) {
        if (trim($this->bearerToken) === '' || trim($this->apiHash) === '') {
            throw new InvalidArgumentException('Token JWT y Web-Api-Key (HASH) son obligatorios.');
        }
    }

    public function ejecutar(array $xAPI): array
    {
        $jsonBody = json_encode($xAPI, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
        $timestampMs = (string) round(microtime(true) * 1000);
        $signature = hash_hmac('sha256', $jsonBody . $timestampMs, $this->apiHash);

        $ch = curl_init($this->endpointUrl);
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 30,
            CURLOPT_HTTPHEADER     => [
                'Content-Type: application/json',
                'Accept: application/json',
                'Authorization: Bearer ' . $this->bearerToken,
                'Web-Api-Key: ' . $this->apiHash,
                'X-Timestamp: ' . $timestampMs,
                'X-Signature: ' . $signature,
            ],
            CURLOPT_POSTFIELDS     => $jsonBody,
        ]);

        $rawBody = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlErr = curl_error($ch);
        curl_close($ch);

        if ($curlErr !== '') {
            throw new RuntimeException("Error cURL Sandra Core: {$curlErr}");
        }
        if ($httpCode < 200 || $httpCode >= 300) {
            throw new RuntimeException("HTTP {$httpCode} en Sandra Core: {$rawBody}");
        }

        return json_decode((string) $rawBody, true, 512, JSON_THROW_ON_ERROR);
    }
}

// 3. Ejemplo de consumo organizado
$client = new SandraApiClient(
    endpointUrl: '${fullUrl}',
    bearerToken: $_ENV['SANDRA_JWT_TOKEN'] ?? 'TU_TOKEN_JWT_AQUI',
);

$payload = new ${pascal}Payload();
$valoresArray = $payload->toArray();

$xAPI = [
    'funcion'    => '${fn}',
    'parametros' => '${parametros}',
    'valores'    => !empty($valoresArray) ? json_encode($valoresArray, JSON_UNESCAPED_UNICODE) : '',${col ? `\n    'coleccion'  => '${col}',` : ""}
    'driver'     => '${drv}',
    'entorno'    => '${entorno}',
    'retorna'    => ${this.xAPI?.retorna ? "true" : "false"},
];

try {
    $respuesta = $client->ejecutar($xAPI);
    print_r($respuesta);
} catch (Throwable $e) {
    error_log('Error ejecutando ${fn}: ' . $e->getMessage());
}`;
  }

  private buildJavaSnippet(
    fn: string,
    drv: string,
    col: string,
    entorno: string,
    parametros: string,
    fullUrl: string,
    fields: ExtractedApiField[],
  ): string {
    const pascal = this.toPascalCase(fn);

    const payloadFields =
      fields.length > 0
        ? fields
            .map(
              (f) =>
                `        public ${this.mapType(f.rawType, "java")} ${this.toCamelCase(f.name)} = ${this.formatLiteral(f.sampleValue, "java")};`,
            )
            .join("\n")
        : `        // Sin parámetros estructurados en entradas`;

    const payloadJsonBuilder =
      fields.length > 0
        ? fields
            .map((f, idx) => {
              const comma = idx < fields.length - 1 ? "," : "";
              const isStr = this.mapType(f.rawType, "java") === "String";
              const fieldVar = this.toCamelCase(f.name);
              return isStr
                ? `                "\\"${f.name}\\":\\"" + ${fieldVar} + "\\"${comma}"`
                : `                "\\"${f.name}\\":" + ${fieldVar} + "${comma}"`;
            })
            .join(" +\n")
        : `                ""`;

    return `/**
 * ============================================================================
 * Sandra Core · Ejemplo de Consumo en Java 11+ (java.net.http.HttpClient)
 * Endpoint: POST ${fullUrl}
 * Función : ${fn}  |  Driver: ${drv}  |  Entorno: ${entorno.toUpperCase()}
 * ============================================================================
 */
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

public class ${pascal}Client {

    private static final String ENDPOINT_URL = "${fullUrl}";
    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(15))
            .build();

    // 1. DTO de entrada para ${fn}
    public static class ${pascal}Payload {
${payloadFields}

        public String toJson() {
            return "{" +
${payloadJsonBuilder} +
                "}";
        }
    }

    // 2. Contrato IAPICore de Sandra Core
    public static class IAPICore {
        public String funcion = "${fn}";
        public String parametros = "${parametros}";
        public String valores = "";${col ? `\n        public String coleccion = "${col}";` : ""}
        public String driver = "${drv}";
        public String entorno = "${entorno}";
        public boolean retorna = ${Boolean(this.xAPI?.retorna)};

        public String toJson() {
            String escapedValores = valores.replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"");
            return "{" +
                "\\"funcion\\":\\"" + funcion + "\\"," +
                "\\"parametros\\":\\"" + parametros + "\\"," +
                "\\"valores\\":\\"" + escapedValores + "\\"," +${col ? `\n                "\\"coleccion\\":\\"" + coleccion + "\\"," +` : ""}
                "\\"driver\\":\\"" + driver + "\\"," +
                "\\"entorno\\":\\"" + entorno + "\\"," +
                "\\"retorna\\":" + retorna +
                "}";
        }
    }

    // 3. Método reutilizable de ejecución POST con Bearer Token
    public String ejecutar(IAPICore xAPI, String bearerToken) throws Exception {
        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(ENDPOINT_URL))
                .timeout(Duration.ofSeconds(30))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + bearerToken)
                .POST(HttpRequest.BodyPublishers.ofString(xAPI.toJson()))
                .build();

        HttpResponse<String> response = httpClient.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new RuntimeException("HTTP " + response.statusCode() + ": " + response.body());
        }
        return response.body();
    }

    // 4. Ejemplo de uso
    public static void main(String[] args) throws Exception {
        String jwtToken = System.getenv().getOrDefault("SANDRA_JWT_TOKEN", "TU_TOKEN_JWT_AQUI");

        ${pascal}Payload payload = new ${pascal}Payload();
        IAPICore xAPI = new IAPICore();
        xAPI.valores = ${fields.length > 0 ? "payload.toJson()" : '""'};

        ${pascal}Client client = new ${pascal}Client();
        String respuestaJson = client.ejecutar(xAPI, jwtToken);
        System.out.println("Respuesta ${fn}: " + respuestaJson);
    }
}`;
  }

  private buildGoSnippet(
    fn: string,
    drv: string,
    col: string,
    entorno: string,
    parametros: string,
    fullUrl: string,
    fields: ExtractedApiField[],
  ): string {
    const pascal = this.toPascalCase(fn);

    const payloadStructFields =
      fields.length > 0
        ? fields
            .map(
              (f) =>
                `\t${this.toPascalCase(f.name)} ${this.mapType(f.rawType, "go")} \`json:"${f.name},omitempty"\``,
            )
            .join("\n")
        : `\t// Sin campos estructurados definidos en entradas`;

    const payloadInit =
      fields.length > 0
        ? `{\n${fields.map((f) => `\t\t${this.toPascalCase(f.name)}: ${this.formatLiteral(f.sampleValue, "go")},`).join("\n")}\n\t}`
        : `{}`;

    return `// ============================================================================
// Sandra Core · Ejemplo de Consumo en Go (net/http + encoding/json)
// Endpoint: POST ${fullUrl}
// Función : ${fn}  |  Driver: ${drv}  |  Entorno: ${entorno.toUpperCase()}
// ============================================================================
package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strconv"
	"time"
)

// 1. Contrato estándar IAPICore de Sandra Core
type IAPICore struct {
	Funcion    string \`json:"funcion"\`
	Parametros string \`json:"parametros"\`
	Valores    string \`json:"valores"\`${col ? `\n\tColeccion  string \`json:"coleccion,omitempty"\`` : ""}
	Driver     string \`json:"driver,omitempty"\`
	Entorno    string \`json:"entorno,omitempty"\`
	Retorna    bool   \`json:"retorna,omitempty"\`
}

// 2. Payload tipado para la función ${fn}
type ${pascal}Payload struct {
${payloadStructFields}
}

// 3. Función cliente reutilizable con contexto, Bearer JWT y firma HMAC-SHA256
func EjecutarSandraAPI(ctx context.Context, endpointURL, token, apiHash string, reqBody IAPICore) ([]byte, error) {
	if token == "" || apiHash == "" {
		return nil, fmt.Errorf("token JWT y Web-Api-Key (apiHash) son obligatorios")
	}
	raw, err := json.Marshal(reqBody)
	if err != nil {
		return nil, fmt.Errorf("error serializando IAPICore: %w", err)
	}

	ts := strconv.FormatInt(time.Now().UnixMilli(), 10)
	mac := hmac.New(sha256.New, []byte(apiHash))
	mac.Write([]byte(string(raw) + ts))
	sig := hex.EncodeToString(mac.Sum(nil))

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpointURL, bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Web-Api-Key", apiHash)
	req.Header.Set("X-Timestamp", ts)
	req.Header.Set("X-Signature", sig)

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("HTTP %d en Sandra Core: %s", resp.StatusCode, string(body))
	}
	return body, nil
}

// 4. Ejemplo de consumo
func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	token := os.Getenv("SANDRA_JWT_TOKEN")
	if token == "" {
		token = "TU_TOKEN_JWT_AQUI"
	}

	payload := ${pascal}Payload${payloadInit}
	valoresBytes, _ := json.Marshal(payload)

	xAPI := IAPICore{
		Funcion:    "${fn}",
		Parametros: "${parametros}",
		Valores:    ${fields.length > 0 ? "string(valoresBytes)" : '""'},${col ? `\n\t\tColeccion:  "${col}",` : ""}
		Driver:     "${drv}",
		Entorno:    "${entorno}",
		Retorna:    ${Boolean(this.xAPI?.retorna)},
	}

	apiHash := os.Getenv("SANDRA_API_HASH")
	if apiHash == "" {
		apiHash = "${this.activeApiHash}"
	}

	data, err := EjecutarSandraAPI(ctx, "${fullUrl}", token, apiHash, xAPI)
	if err != nil {
		panic(err)
	}
	fmt.Printf("Respuesta ${fn}:\\n%s\\n", string(data))
}`;
  }

  private buildFlutterSnippet(
    fn: string,
    drv: string,
    col: string,
    entorno: string,
    parametros: string,
    fullUrl: string,
    fields: ExtractedApiField[],
  ): string {
    const pascal = this.toPascalCase(fn);

    const dartFields =
      fields.length > 0
        ? fields
            .map(
              (f) =>
                `  final ${this.mapType(f.rawType, "flutter")}? ${this.toCamelCase(f.name)};`,
            )
            .join("\n")
        : `  final Map<String, dynamic> extra;`;

    const dartCtorParams =
      fields.length > 0
        ? fields
            .map((f) => `    this.${this.toCamelCase(f.name)},`)
            .join("\n")
        : `    this.extra = const {},`;

    const dartToJson =
      fields.length > 0
        ? fields
            .map((f) => `      if (${this.toCamelCase(f.name)} != null) '${f.name}': ${this.toCamelCase(f.name)},`)
            .join("\n")
        : `      ...extra,`;

    const dartSampleInit =
      fields.length > 0
        ? `(\n${fields.map((f) => `    ${this.toCamelCase(f.name)}: ${this.formatLiteral(f.sampleValue, "flutter")},`).join("\n")}\n  )`
        : `()`;

    return `/// ============================================================================
/// Sandra Core · Ejemplo de Consumo en Flutter / Dart (package:http)
/// Endpoint: POST ${fullUrl}
/// Función : ${fn}  |  Driver: ${drv}  |  Entorno: ${entorno.toUpperCase()}
/// ============================================================================
import 'dart:convert';
import 'package:crypto/crypto.dart';
import 'package:http/http.dart' as http;

// 1. Modelo estándar IAPICore (contrato Sandra Core)
class IAPICore {
  final String funcion;
  final String parametros;
  final String valores;${col ? "\n  final String? coleccion;" : ""}
  final String? driver;
  final String? entorno;
  final bool retorna;

  const IAPICore({
    required this.funcion,
    this.parametros = '',
    this.valores = '',${col ? "\n    this.coleccion," : ""}
    this.driver,
    this.entorno,
    this.retorna = false,
  });

  Map<String, dynamic> toJson() => {
        'funcion': funcion,
        'parametros': parametros,
        'valores': valores,${col ? "\n        if (coleccion != null) 'coleccion': coleccion," : ""}
        if (driver != null) 'driver': driver,
        if (entorno != null) 'entorno': entorno,
        'retorna': retorna,
      };
}

// 2. Modelo tipado de entrada para ${fn}
class ${pascal}Payload {
${dartFields}

  const ${pascal}Payload({
${dartCtorParams}
  });

  Map<String, dynamic> toJson() => {
${dartToJson}
      };
}

// 3. Servicio Sandra Core para Flutter (con firma dinámica HMAC-SHA256)
class SandraApiService {
  final String endpointUrl;
  final String bearerToken;
  final String apiHash;

  const SandraApiService({
    this.endpointUrl = '${fullUrl}',
    required this.bearerToken,
    this.apiHash = '${this.activeApiHash}',
  });

  Future<dynamic> ejecutar(IAPICore xApi) async {
    if (bearerToken.trim().isEmpty || apiHash.trim().isEmpty) {
      throw ArgumentError('bearerToken y apiHash (Web-Api-Key) son obligatorios.');
    }

    final bodyJson = jsonEncode(xApi.toJson());
    final ts = DateTime.now().millisecondsSinceEpoch.toString();
    final hmac = Hmac(sha256, utf8.encode(apiHash));
    final sig = hmac.convert(utf8.encode('\$bodyJson\$ts')).toString();

    final response = await http.post(
      Uri.parse(endpointUrl),
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': 'Bearer \$bearerToken',
        'Web-Api-Key': apiHash,
        'X-Timestamp': ts,
        'X-Signature': sig,
      },
      body: bodyJson,
    );

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw Exception('HTTP \${response.statusCode}: \${response.body}');
    }
    return jsonDecode(response.body);
  }
}

// 4. Ejemplo de consumo en un Widget / Provider / BLoC
Future<void> consumir${pascal}(String jwtToken) async {
  final service = SandraApiService(bearerToken: jwtToken);
  final payload = ${pascal}Payload${dartSampleInit};
  final payloadMap = payload.toJson();

  final xApi = IAPICore(
    funcion: '${fn}',
    parametros: '${parametros}',
    valores: payloadMap.isNotEmpty ? jsonEncode(payloadMap) : '',${col ? `\n    coleccion: '${col}',` : ""}
    driver: '${drv}',
    entorno: '${entorno}',
    retorna: ${Boolean(this.xAPI?.retorna)},
  );

  try {
    final data = await service.ejecutar(xApi);
    print('Respuesta ${fn}: $data');
  } catch (e) {
    print('Error ejecutando ${fn}: $e');
  }
}`;
  }

  private buildCurlSnippet(
    fn: string,
    drv: string,
    col: string,
    entorno: string,
    parametros: string,
    fullUrl: string,
    fields: ExtractedApiField[],
  ): string {
    const hash = this.activeApiHash;
    const sampleValores: Record<string, any> = {};
    fields.forEach((f) => {
      sampleValores[f.name] = f.sampleValue;
    });
    const bodyObj: any = {
      funcion: fn,
      parametros,
      ...(Object.keys(sampleValores).length > 0 ? { valores: JSON.stringify(sampleValores) } : {}),
      ...(col ? { coleccion: col } : {}),
      driver: drv,
      entorno,
    };
    const rawJson = JSON.stringify(bodyObj);

    return `#!/usr/bin/env bash
# ============================================================================
# Sandra Core · cURL (Bash) con firma dinámica HMAC-SHA256
# Endpoint: POST ${fullUrl}
# Función : ${fn}  |  Driver: ${drv}  |  Entorno: ${entorno.toUpperCase()}
# ============================================================================
: "\${JWT:?exporta tu bearer en JWT}"   # export JWT="eyJ..."

HASH='${hash}'
BODY='${rawJson}'
TS="$(date +%s000)"   # 13 dígitos (ms)

SIGNATURE="$(printf '%s' "\${BODY}\${TS}" | openssl dgst -sha256 -hmac "\${HASH}" | awk '{print $NF}')"

curl -sS -i -X POST "${fullUrl}" \\
  -H "Authorization: Bearer \${JWT}" \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json" \\
  -H "Web-Api-Key: \${HASH}" \\
  -H "X-Timestamp: \${TS}" \\
  -H "X-Signature: \${SIGNATURE}" \\
  --data-raw "\${BODY}"`;
  }

  private buildPostmanSnippet(
    fn: string,
    drv: string,
    col: string,
    entorno: string,
    parametros: string,
    fullUrl: string,
    fields: ExtractedApiField[],
  ): string {
    const hash = this.activeApiHash;
    const sampleValores: Record<string, any> = {};
    fields.forEach((f) => {
      sampleValores[f.name] = f.sampleValue;
    });
    const bodyObj: any = {
      funcion: fn,
      parametros,
      ...(Object.keys(sampleValores).length > 0 ? { valores: JSON.stringify(sampleValores) } : {}),
      ...(col ? { coleccion: col } : {}),
      driver: drv,
      entorno,
    };
    const rawJson = JSON.stringify(bodyObj);

    return `# Guía Postman · ${fn} (Firma HMAC Dinámica)

1. Crear petición:
   - Método: POST
   - URL   : ${fullUrl}

2. Authorization:
   - Type  : Bearer Token
   - Token : <tu_jwt_de_sesion>

3. Body (raw -> JSON):
${rawJson}

4. Scripts -> Pre-request (CryptoJS nativo en Postman):
const HASH = '${hash}';
const ts = Date.now().toString();
const body = pm.request.body.raw || '';
const sig = CryptoJS.HmacSHA256(body + ts, HASH).toString(CryptoJS.enc.Hex);

pm.request.headers.upsert({ key: 'Web-Api-Key', value: HASH });
pm.request.headers.upsert({ key: 'X-Timestamp', value: ts });
pm.request.headers.upsert({ key: 'X-Signature', value: sig });

5. SSL en localhost:
   - Settings -> General -> Desactivar "SSL certificate verification" si usas certificado autofirmado.
   - Verifica en Postman Console (Ctrl+Alt+C / Cmd+Option+C) que Web-Api-Key, X-Timestamp y X-Signature viajaron.`;
  }

  public descargarDescripcionMd(): void {
    const text = String(this.xAPI?.descripcion || "").trim();
    if (!text) {
      this.utilservice.AlertMini("top-end", "info", "No hay descripción registrada para descargar.", 2000);
      return;
    }
    const fn = this.xAPI?.funcion || this.rutaURL || "descripcion_api";
    const snake = this.toSnakeCase(fn);
    const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${snake}_descripcion.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  }

  public abrirModalDescripcionMd(modal: any): void {
    this.modalService.open(modal, {
      centered: true,
      size: "xl",
      backdrop: "static",
      keyboard: true,
      windowClass: "fondo-modal modal-pastel-card modal-md-fullscreen",
    });
  }

  private stripMarkdownInline(text: string): string {
    return String(text || "")
      .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, "[Imagen: $1]")
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/__([^_]+)__/g, "$1")
      .replace(/\*([^*]+)\*/g, "$1")
      .replace(/_([^_]+)_/g, "$1")
      .replace(/~~([^~]+)~~/g, "$1")
      .trim();
  }

  public async generarPdfDescripcion(): Promise<void> {
    const raw = String(this.xAPI?.descripcion || "").replace(/\r\n?/g, "\n").trim();
    if (!raw) {
      this.utilservice.AlertMini("top-end", "info", "No hay descripción registrada para exportar a PDF.", 2000);
      return;
    }

    const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
      import("jspdf"),
      import("jspdf-autotable"),
    ]);

    const fn = this.xAPI?.funcion || this.rutaURL || "descripcion_api";
    const drv = (this.xAPI?.driver || this.driversAPP || "N/A").toUpperCase();
    const env = (this.xAPI?.entorno || "DESARROLLO").toUpperCase();
    const ver = this.xAPI?.version || "1.0.0";
    const snake = this.toSnakeCase(fn);

    const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const margin = 15;
    const contentW = pageW - margin * 2;
    let y = 16;

    const ensureSpace = (needed: number) => {
      if (y + needed > pageH - 16) {
        doc.addPage();
        y = 16;
      }
    };

    // Cabecera corporativa
    doc.setFillColor(110, 95, 168);
    doc.roundedRect(margin, y, contentW, 20, 2.5, 2.5, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(`DOCUMENTACIÓN FUNCIONAL • ${fn}`, margin + 5, y + 8);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text(`Driver: ${drv}   |   Entorno: ${env}   |   Versión: v${ver}`, margin + 5, y + 14.5);
    y += 27;

    const tokens = marked.lexer(raw);
    for (const tok of tokens as any[]) {
      if (tok.type === "space") {
        y += 2;
        continue;
      }

      if (tok.type === "heading") {
        const size = tok.depth === 1 ? 14 : tok.depth === 2 ? 12 : 10.5;
        ensureSpace(10);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(size);
        doc.setTextColor(45, 55, 72);
        const lines = doc.splitTextToSize(this.stripMarkdownInline(tok.text), contentW);
        doc.text(lines, margin, y);
        y += lines.length * (size * 0.45) + 3;
        continue;
      }

      if (tok.type === "paragraph" || tok.type === "text") {
        const clean = this.stripMarkdownInline(tok.text || "");
        if (!clean) continue;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9.5);
        doc.setTextColor(51, 65, 85);
        const lines = doc.splitTextToSize(clean, contentW);
        ensureSpace(lines.length * 4.8 + 3);
        doc.text(lines, margin, y);
        y += lines.length * 4.8 + 2.5;
        continue;
      }

      if (tok.type === "list") {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(9.5);
        doc.setTextColor(51, 65, 85);
        const items = tok.items || [];
        items.forEach((item: any, idx: number) => {
          const prefix = tok.ordered ? `${idx + 1}. ` : "• ";
          const clean = this.stripMarkdownInline(item.text || "");
          const lines = doc.splitTextToSize(`${prefix}${clean}`, contentW - 4);
          ensureSpace(lines.length * 4.6 + 2);
          doc.text(lines, margin + 3, y);
          y += lines.length * 4.6 + 1.5;
        });
        y += 2;
        continue;
      }

      if (tok.type === "table") {
        const head = [(tok.header || []).map((h: any) => this.stripMarkdownInline(h.text || ""))];
        const body = (tok.rows || []).map((row: any[]) =>
          row.map((cell: any) => this.stripMarkdownInline(cell.text || ""))
        );
        ensureSpace(18);
        autoTable(doc, {
          startY: y,
          head,
          body,
          margin: { left: margin, right: margin },
          styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [51, 65, 85] },
          headStyles: { fillColor: [110, 95, 168], textColor: [255, 255, 255], fontStyle: "bold" },
          alternateRowStyles: { fillColor: [250, 249, 253] },
        });
        y = ((doc as any).lastAutoTable?.finalY || y) + 5;
        continue;
      }

      if (tok.type === "code") {
        const lines = doc.splitTextToSize(String(tok.text || ""), contentW - 6);
        const boxH = lines.length * 4.2 + 5;
        ensureSpace(boxH + 4);
        doc.setFillColor(241, 245, 249);
        doc.roundedRect(margin, y - 3, contentW, boxH, 1.5, 1.5, "F");
        doc.setFont("courier", "normal");
        doc.setFontSize(8.2);
        doc.setTextColor(30, 41, 59);
        doc.text(lines, margin + 3, y + 1);
        y += boxH + 2;
        continue;
      }

      if (tok.type === "blockquote") {
        const clean = this.stripMarkdownInline(tok.text || "");
        const lines = doc.splitTextToSize(clean, contentW - 7);
        const boxH = lines.length * 4.6 + 2;
        ensureSpace(boxH + 3);
        doc.setDrawColor(115, 103, 240);
        doc.setLineWidth(0.9);
        doc.line(margin + 1, y - 2.5, margin + 1, y + boxH - 3.5);
        doc.setFont("helvetica", "italic");
        doc.setFontSize(9.2);
        doc.setTextColor(100, 116, 139);
        doc.text(lines, margin + 5, y);
        y += boxH + 2.5;
        continue;
      }

      if (tok.type === "hr") {
        ensureSpace(6);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.4);
        doc.line(margin, y, pageW - margin, y);
        y += 5;
      }
    }

    const totalPages = doc.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(148, 163, 184);
      doc.text(`Sandra Server L7 • ${fn}`, margin, pageH - 8);
      doc.text(`Página ${i} de ${totalPages}`, pageW - margin, pageH - 8, { align: "right" });
    }

    doc.save(`${snake}_documentacion.pdf`);
  }

  public exportarManualDesarrollador(): void {
    const fn = this.xAPI?.funcion || this.rutaURL || "MI_FUNCION_API";
    const drv = this.xAPI?.driver || this.driversAPP || "MGDBA";
    const col = this.xAPI?.coleccion || "";
    const entorno = this.xAPI?.entorno || "desarrollo";
    const parametros = this.xparametro || "";
    const fullUrl = this.fullEndpointUrl;
    const hash = this.activeApiHash;
    const fields = this.extractInputFields();
    const snake = this.toSnakeCase(fn);

    const md = [
      `# Manual de Integración API · ${fn}`,
      ``,
      `> Generado desde **Sandra Consola L7** para desarrolladores.`,
      ``,
      `## 1. Ficha Técnica del Endpoint`,
      `- **Método:** \`POST\``,
      `- **URL:** \`${fullUrl}\``,
      `- **Función:** \`${fn}\``,
      `- **Driver:** \`${drv}\` | **Entorno:** \`${entorno}\``,
      col ? `- **Colección:** \`${col}\`` : `- **Parámetros:** \`${parametros || 'N/A'}\``,
      `- **Web-Api-Key (HASH):** \`${hash}\``,
      ``,
      `## 2. Seguridad y Firma Dinámica HMAC-SHA256`,
      `Toda petición requiere autenticación **Bearer JWT** y las siguientes cabeceras firmadas antes de cada envío:`,
      `- \`Authorization\`: \`Bearer <JWT>\``,
      `- \`Content-Type\`: \`application/json\``,
      `- \`Web-Api-Key\`: \`${hash}\``,
      `- \`X-Timestamp\`: Epoch en milisegundos (13 dígitos, ej. \`Date.now().toString()\`)`,
      `- \`X-Signature\`: \`HMAC_SHA256(rawBody + X-Timestamp, "${hash}")\` en hexadecimal minúsculas`,
      ``,
      `## 3. Guía Paso a Paso en Postman`,
      `\`\`\`markdown`,
      this.buildPostmanSnippet(fn, drv, col, entorno, parametros, fullUrl, fields),
      `\`\`\``,
      ``,
      `## 4. cURL (Bash)`,
      `\`\`\`bash`,
      this.buildCurlSnippet(fn, drv, col, entorno, parametros, fullUrl, fields),
      `\`\`\``,
      ``,
      `## 5. TypeScript / Angular`,
      `\`\`\`typescript`,
      this.buildTypeScriptSnippet(fn, drv, col, entorno, parametros, fullUrl, fields),
      `\`\`\``,
      ``,
      `## 6. PHP 8.1+ (cURL)`,
      `\`\`\`php`,
      this.buildPhpSnippet(fn, drv, col, entorno, parametros, fullUrl, fields),
      `\`\`\``,
      ``,
      `## 7. Go (net/http)`,
      `\`\`\`go`,
      this.buildGoSnippet(fn, drv, col, entorno, parametros, fullUrl, fields),
      `\`\`\``,
      ``,
      `## 8. Flutter / Dart`,
      `\`\`\`dart`,
      this.buildFlutterSnippet(fn, drv, col, entorno, parametros, fullUrl, fields),
      `\`\`\``,
      ``,
    ].join("\n");

    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `manual_${snake}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
    this.utilservice.AlertMini("top-end", "success", `Manual exportado: manual_${snake}.md`, 2500);
  }

  cargarPlantillaEntrada(): void {
    if (!this.parsedEntradas) return;
    try {
      const formatted = JSON.stringify(this.parsedEntradas, null, 2);
      this.valoresCtrl.setValue(formatted);
      this.utilservice.AlertMini("top-end", "info", "Mapa de entrada cargado en el editor", 2000);
    } catch (e) {
      // ignore
    }
  }

  formatearPayloadJson(): void {
    const raw = (this.valores || "").trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      this.valoresCtrl.setValue(JSON.stringify(parsed, null, 2));
    } catch (e) {
      this.utilservice.AlertMini("top-end", "warning", "El JSON ingresado no tiene un formato válido", 2500);
    }
  }

  /**
   * Carga lazy de las APIs del mismo driver solo cuando el usuario abre el selector de salto rápido
   */
  ensureDriverApisLoaded(): void {
    if (this.driverApisLoaded || this.isLoadingDriverApis || !this.driversAPP) {
      return;
    }
    this.isLoadingDriverApis = true;
    const req: IAPICore = {
      funcion: "_SYS_R_ListarApis",
      parametros: this.driversAPP,
      valores: "",
    };
    this.apiService.Ejecutar(req).subscribe({
      next: (data) => {
        this.isLoadingDriverApis = false;
        this.driverApisLoaded = true;
        if (Array.isArray(data)) {
          this.driverApis = data.map((e: any) => ({
            ...e,
            descripcion: e.descripcion ?? "",
            searchKey: `${e.funcion || ""} ${e.descripcion || ""} ${e.tipo || ""} ${e.entorno || ""}`.toLowerCase(),
          }));
        } else {
          this.driverApis = [];
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.isLoadingDriverApis = false;
        this.cdr.detectChanges();
      },
    });
  }

  customApiSearchFn = (term: string, item: any): boolean => {
    if (!term) return true;
    const q = term.toLowerCase().trim();
    if (item.searchKey) return item.searchKey.includes(q);
    return (
      (item.funcion || "").toLowerCase().includes(q) ||
      (item.descripcion || "").toLowerCase().includes(q)
    );
  };

  onQuickSwitchApi(item: any): void {
    if (!item || !item.funcion) return;
    this.quickSwitchApiCtrl.setValue(null, { emitEvent: false });
    this.router.navigate([
      "/tools/applications/api-details",
      item.funcion,
      this.urlControl,
    ]);
  }

  ModalProbar(modal: any, data: any): void {
    this.prepareLabContext();
    this.data = data || this.xAPI;
    this.generateCodeSnippet();
    this.modalService.open(modal, {
      centered: true,
      size: "xl",
      backdrop: false,
      keyboard: false,
      windowClass: "fondo-modal modal-pastel-card",
    });
  }

  async promover(entorno: string, funcion: string, _accion?: string) {
    await Swal.fire({
      title: "¿Está seguro de promover esta API?",
      html: `<strong class="text-danger">${funcion}</strong><br>Pasará al entorno de <strong>${entorno.toUpperCase()}</strong>`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#334155",
      cancelButtonColor: "#94a3b8",
      confirmButtonText: "Sí, Promover",
      cancelButtonText: "Cancelar",
    }).then((result) => {
      if (result.isConfirmed) {
        this.PromoverAPI(funcion, entorno);
      }
    });
  }

  ejecutarApi(): void {
    this.isExecuting = true;
    this.executionTimeMs = null;
    const startTime = performance.now();

    const payloadReq: IAPICore = {
      ...(this.data || this.xAPI),
      parametros: this.xparametro,
      valores: this.valores,
    };

    this.generateCodeSnippet();

    this.apiService.Ejecutar(payloadReq).subscribe({
      next: (data) => {
        this.isExecuting = false;
        this.executionTimeMs = Math.round(performance.now() - startTime);
        if (data !== null) {
          this.utilservice.AlertMini("top-end", "success", "Consulta ejecutada con éxito", 2500);
          this.xresultado = data;
          this.cdr.detectChanges();
          setTimeout(() => {
            this.renderResultadoJson("xrs");
            this.renderResultadoJson("xrs-inline");
          }, 30);
        } else {
          this.xresultado = null;
          this.utilservice.AlertMini("top-end", "warning", "La API respondió NULL", 3000);
          this.cdr.detectChanges();
        }
      },
      error: (error) => {
        this.isExecuting = false;
        this.executionTimeMs = Math.round(performance.now() - startTime);
        this.xresultado = error;
        this.cdr.detectChanges();
        setTimeout(() => {
          this.renderResultadoJson("xrs");
          this.renderResultadoJson("xrs-inline");
        }, 30);
      },
    });
  }

  PromoverAPI(funcion: string, entorno: string): void {
    this.apiPromover.entorno = entorno;
    this.apiPromover.funcion = funcion;
    const jsonG: any = {
      coleccion: "apicore",
      relacional: false,
      tipo: "INSERTAR",
      entorno: entorno,
      valores: this.apiPromover,
    };
    const sApi = "crud";
    this.apiService.Guardar(jsonG, sApi).subscribe({
      next: (data) => {
        this.ConsultarAPI(this.rutaURL);
        const id =
          data?.UpsertedID != null
            ? "registrada código: " + data.UpsertedID
            : "actualizada";
        this.utilservice.AlertMini("top-end", "success", `Tu API ha sido ${id}`, 3000);
      },
      error: () => {
        this.utilservice.AlertMini("top-end", "error", "Falló la conexión con el API", 3000);
      },
    });
  }

  exportResultadoJSON(): void {
    if (!this.xresultado) {
      this.utilservice.AlertMini("top-end", "warning", "No hay datos para exportar", 3000);
      return;
    }

    const filename = `export_api_${this.xAPI.funcion || this.xAPI.id}_${new Date().getTime()}.json`;
    const jsonContent = JSON.stringify(this.xresultado, null, 2);
    const dataUri = "data:application/json;charset=utf-8," + encodeURIComponent(jsonContent);

    if (window.parent && window !== window.parent) {
      window.parent.postMessage(
        {
          type: "OPEN_TXT",
          payload: {
            fileName: filename,
            data: dataUri,
          },
        },
        "*",
      );
      this.utilservice.AlertMini("top-end", "info", "Exportando JSON vía Puente...", 2000);
    } else {
      const blob = new Blob([jsonContent], { type: "application/json" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      window.URL.revokeObjectURL(url);
    }
  }

  copiarEntradasJson(): void {
    const content = this.parsedEntradas
      ? JSON.stringify(this.parsedEntradas, null, 2)
      : "";
    this.copyToClipboard(content);
  }

  copyToClipboard(text?: string): void {
    const content =
      text || (this.xresultado ? JSON.stringify(this.xresultado, null, 2) : "");
    if (!content) {
      this.utilservice.AlertMini("top-end", "warning", "Nada que copiar", 2000);
      return;
    }

    navigator.clipboard
      .writeText(content)
      .then(() => {
        this.utilservice.AlertMini("top-end", "success", "Copiado al portapapeles", 2000);
      })
      .catch((err) => {
        console.error("Error al copiar:", err);
        this.utilservice.AlertMini("top-end", "error", "Error al copiar", 2000);
      });
  }

  getDbIcon(engine: string): string {
    const d = (engine || "").toLowerCase();
    if (d.includes("mariadb")) return "assets/images/icons/db/mariadb.svg";
    if (d.includes("mysql")) return "assets/images/icons/db/mysql.svg";
    if (d.includes("postgres") || d.includes("pgsql"))
      return "assets/images/icons/db/postgres.svg";
    if (d.includes("mongo") || d.includes("mgdba"))
      return "assets/images/icons/db/mongodb.svg";
    if (d.includes("couch")) return "assets/images/icons/db/couchdb.svg";
    if (d.includes("rethink")) return "assets/images/icons/db/rethinkdb.svg";
    if (d.includes("sqlserver") || d.includes("mssql"))
      return "assets/images/icons/db/sqlserver.svg";
    return "assets/images/icons/db/database.svg";
  }

  getDbMatteClass(engine: string): string {
    const d = (engine || "").toLowerCase();
    if (d.includes("mariadb")) return "db-matte-mariadb";
    if (d.includes("mysql")) return "db-matte-mysql";
    if (d.includes("postgres") || d.includes("pgsql"))
      return "db-matte-postgres";
    if (d.includes("mongo") || d.includes("mgdba")) return "db-matte-mongodb";
    if (d.includes("couch")) return "db-matte-couchdb";
    if (d.includes("rethink")) return "db-matte-rethinkdb";
    if (d.includes("sqlserver") || d.includes("mssql"))
      return "db-matte-sqlserver";
    return "db-matte-neutral";
  }
}
