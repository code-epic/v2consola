# Graph Report - v2consola  (2026-12-08)

## Corpus Check
- 233 files · ~350,986 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 3823 nodes · 8572 edges · 212 communities (62 shown, 150 thin omitted)
- Extraction: 92% EXTRACTED · 8% INFERRED · 0% AMBIGUOUS · INFERRED: 671 edges (avg confidence: 0.86)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- @angular/common
- UtilService
- @angular/core
- FunctionsComponent
- ProfileComponent
- ApiService
- IbsMonitorComponent
- ApiComponent
- ListComponent
- .AlertMini()
- RegisterApiComponent
- LogsComponent
- api.component.ts
- api.service.ts
- ApiDetailsComponent
- TrazaComponent
- UserListComponent
- index-change.md
- IssuesComponent
- ForensicExplorerComponent
- TaskMonitorComponent
- dependencies
- directives.ts
- compilerOptions
- ConnectionsComponent
- MonitoreoComponent
- SandraGuideService
- CommunicationsComponent
- NavbarBookmarkComponent
- ApiMonitorComponent
- ibs-monitor.component.ts
- CoreSidebarComponent
- login.service.ts
- ForumsComponent
- 1. Evidencia encontrada en el código
- package.json
- devDependencies
- EventComponent
- SensoresComponent
- WorkflowComponent
- ApplicationsComponent
- IBSServiceHealth
- AuthLoginV1Component
- ErrorHandlerService
- IniConfigComponent
- UserComponent
- QueryLogComponent
- NavbarComponent
- .ExecFnx()
- RoleComponent
- LoginService
- ApiCacheComponent
- ApiListComponent
- workflow.component.ts
- RecognitionToolsComponent
- ServerDiagnosticsComponent
- RuleComponent
- .cargarSaludIBS()
- v2consola/README.md
- AuthorizationComponent
- GitHubIssuesService
- InstallComponent
- ApplicationsService
- BinnacleApplicationsComponent
- getHttpOptions()
- CoreMenuService
- .lstRed()
- HorizontalLayoutComponent
- IssueStatusService
- options
- ChatroomComponent
- .CargarListaConexiones()
- .inicializarFormulario()
- TaskMonitorComponent (2)
- SandraPrivilegeDirective
- schematics
- VerticalMenuComponent
- SessionService
- CoreCardComponent
- SystemInfoComponent
- BinnacleComponent
- CoreMenuVerticalCollapsibleComponent
- architect
- scripts
- AppComponent
- content.component.ts
- AsistenteVirtualComponent
- rol.service.ts
- UserService
- CoreMenuHorizontalCollapsibleComponent
- IdleService
- FileService
- TerminalComponent
- UpgradeComponent
- WsSandraService
- production
- CoreTouchspinComponent
- vuexy
- Contenido inicial — Sandra UI Consola
- LicenseBunkerComponent
- AuthRegisterV1Component
- AuthResetPasswordV1Component
- LogoutComponent
- ConciliationComponent
- ErrorType
- PushService
- user.service.ts
- 3.1 Conexiones
- RippleEffectDirective
- ScrollTopComponent
- MenuComponent
- NotificationsService
- AppTokenRecord
- .agregarAplicacion()
- Flujo de Trabajo Obligatorio
- angular.json
- ErrorModalComponent
- HomeComponent
- AuthForgotPasswordV1Component
- .constructor()
- .recalcularGraficaEcgUnificada()
- SandraMongoPipeComponent
- CoreLoadingScreenService
- AuthInterceptorService
- ConnectionStatus
- Experto en Ingeniería de Software y Seguridad
- build.js
- test.ts
- sql-format.pipe.ts
- ErrorComponent
- NotAuthorizedComponent
- CoreCardSnippetComponent
- CoreModule
- install.service.ts
- Ela (Consola Angular)
- author
- terminal.component.ts
- BreadcrumbComponent
- CompresionService
- UpdateComponent
- FeatherIconDirective
- rules
- build
- CrontabComponent
- ReportesComponent
- IncidenciasComponent
- SafePipe
- AuthOnlyGuard
- outputPath
- FuncionesService
- @angular/animations
- @angular/compiler@^22.0.0
- angular-file-uploader
- @angular/localize@^22.0.0
- @angular/service-worker
- angular-shepherd@11.0.0
- apexcharts@^3.35.3
- axios@^1.6.7
- bootstrap@^4.6.1
- bs-stepper
- canvg@^4.0.1
- chartjs-plugin-datalabels@^2.2.0
- crypto-md5@^1.0.0
- @ctrl/ngx-csv@4.0.0
- @ctrl/ngx-rightclick@4.0.0
- flatpickr@^4.6.13
- @fullcalendar/daygrid@^5.11.0
- @fullcalendar/timegrid@^5.11.0
- katex@0.13.11
- marked
- ng2-file-upload@1.4.0
- ngx-mask@16.2.6
- ngx-quill@^25.0.3
- @popperjs/core@^2.11.5
- qrcode
- @sweetalert2/ngx-sweetalert2@^11.0.0
- @types/xterm@^2.0.3
- xlsx@^0.18.5
- @xterm/xterm@^5.5.0
- init-workspace.sh
- validate-boundaries.sh
- colors.const.ts
- main/i18n/en.ts
- main/i18n/es.ts
- environment.prod.ts
- strip-maps.sh

## God Nodes (most connected - your core abstractions)
1. `ApiService` - 208 edges
2. `@angular/core` - 182 edges
3. `IbsMonitorComponent` - 149 edges
4. `@angular/common` - 101 edges
5. `FunctionsComponent` - 91 edges
6. `UtilService` - 87 edges
7. `@angular/router` - 84 edges
8. `InstallComponent` - 84 edges
9. `UserComponent` - 80 edges
10. `ConnectionsComponent` - 79 edges

## Surprising Connections (you probably didn't know these)
- `5.2 Dependencias críticas con el backend` --references--> `WsocketsService`  [INFERRED]
  angular/code-epic.io/v2consola/docs/contenido-inicial-consola-seguridad.md → angular/code-epic.io/v2consola/src/@services/websockets/wsockets.service.ts
- `Regla de Gobernanza: @arquitecto-global (PGAM-EB / Sandra Core L7)` --references--> `IAPICore`  [INFERRED]
  angular/code-epic.io/v2consola/.agent/rules/arquitecto-global.md → angular/code-epic.io/v2consola/src/@services/apicore/api.service.ts
- `1. Evidencia encontrada en el código` --references--> `ApplicationsModule`  [INFERRED]
  angular/code-epic.io/v2consola/docs/contenido-inicial-consola-seguridad.md → angular/code-epic.io/v2consola/src/app/main/views/applications/applications.module.ts
- `1. Evidencia encontrada en el código` --references--> `GithubModule`  [INFERRED]
  angular/code-epic.io/v2consola/docs/contenido-inicial-consola-seguridad.md → angular/code-epic.io/v2consola/src/app/main/views/github/github.module.ts
- `1. Evidencia encontrada en el código` --references--> `SoporteModule`  [INFERRED]
  angular/code-epic.io/v2consola/docs/contenido-inicial-consola-seguridad.md → angular/code-epic.io/v2consola/src/app/main/views/soporte/soporte.module.ts

## Import Cycles
- 2-file cycle: `angular/code-epic.io/v2consola/src/@core/components/core-sidebar/core-sidebar.component.ts -> angular/code-epic.io/v2consola/src/@core/components/core-sidebar/core-sidebar.service.ts -> angular/code-epic.io/v2consola/src/@core/components/core-sidebar/core-sidebar.component.ts`
- 2-file cycle: `angular/code-epic.io/v2consola/src/@services/util/sandra-guide.service.ts -> angular/code-epic.io/v2consola/src/@services/util/sandra-module-guides.data.ts -> angular/code-epic.io/v2consola/src/@services/util/sandra-guide.service.ts`

## Communities (212 total, 150 thin omitted)

### Community 0 - "@angular/common"
Cohesion: 0.05
Nodes (49): appRoutes, ContentModule, Breadcrumb, BreadcrumbModule, ContentHeaderModule, ErrorModalModule, NavbarModule, notification (+41 more)

### Community 1 - "UtilService"
Cohesion: 0.05
Nodes (51): ContentHeader, ContentHeaderComponent, SandraHelpDotComponent, GitOpTelemetryState, IAplicacionSchema, IMenuItem, IPrivilegioMenu, IRolSchema (+43 more)

### Community 2 - "@angular/core"
Cohesion: 0.05
Nodes (26): FooterComponent, FooterModule, HorizontalMenuModule, VerticalMenuModule, Change, BS_BREAKPOINTS, resolveBreakpoint(), MaintenanceComponent (+18 more)

### Community 6 - "IbsMonitorComponent"
Cohesion: 0.04
Nodes (3): IbsMonitorComponent, IBSAlertEvent, IBSTargetConfig

### Community 8 - "ListComponent"
Cohesion: 0.06
Nodes (11): ListComponent, AppDiskInfo, GitCommitInfo, ACTION_TRANSLATIONS, analizarProgresoGit(), GitProgressSample, LINE_REPLACEMENTS, STAGE_TRANSLATIONS (+3 more)

### Community 11 - "LogsComponent"
Cohesion: 0.06
Nodes (3): LogsComponent, LogFileInfo, LogStreamRow

### Community 12 - "api.component.ts"
Cohesion: 0.07
Nodes (21): ApplicationsModule, routes, IActividad, IAplicacionBitacora, IFuncion, ILog, IMetodoBitacora, IUsuarioBitacora (+13 more)

### Community 13 - "api.service.ts"
Cohesion: 0.05
Nodes (47): ForensicPreset, ForensicQuickSearchOption, TaskProcessRow, AccesoUsuarioResumen, AccionMenu, AddModulo, AddSubMenu, AgregarAccion (+39 more)

### Community 17 - "index-change.md"
Cohesion: 0.04
Nodes (40): Fortalecimiento de la Seguridad, Mejoras en UI/UX, Seguridad y Funcionalidad, Nuevas Funcionalidades y Capacidades, Refinamiento de la Experiencia de Usuario (UI/UX), Fortalecimiento de la Seguridad de la Plataforma, Mejoras Clave en Seguridad y Experiencia de Usuario, Nuevas Capacidades y Mejoras de Estabilidad, Refinamiento de la Experiencia de Usuario (UI/UX) (+32 more)

### Community 19 - "ForensicExplorerComponent"
Cohesion: 0.09
Nodes (4): ForensicExplorerComponent, ForensicElemento, ForensicFileSummary, ForensicReadResponse

### Community 21 - "dependencies"
Cohesion: 0.04
Nodes (46): dependencies, @angular/cdk@^22.0.0, @angular/common@^22.0.0, @angular/core@^22.0.0, @angular/forms@^22.0.0, @angular/platform-browser@^22.0.0, @angular/router@^22.0.0, chart.js@^4.5.1 (+38 more)

### Community 22 - "directives.ts"
Cohesion: 0.09
Nodes (17): coreConfig, LogLevel, ParsedLogEntry, SreAlertItem, TrafficLight, Client, NetworkMessage, menu (+9 more)

### Community 23 - "compilerOptions"
Cohesion: 0.05
Nodes (41): compilerOptions, outDir, types, extends, files, include, compilerOptions, outDir (+33 more)

### Community 24 - "ConnectionsComponent"
Cohesion: 0.06
Nodes (3): ConnectionsComponent, puntajeActividad(), ConexionActivaInfo

### Community 26 - "SandraGuideService"
Cohesion: 0.09
Nodes (9): SandraGuideModalComponent, GuideTone, SandraGuidePoint, SandraGuideService, SandraGuideState, SandraGuideTopic, SANDRA_MODULE_GUIDES, SandraModuleGuide (+1 more)

### Community 28 - "NavbarBookmarkComponent"
Cohesion: 0.08
Nodes (3): NavbarBookmarkComponent, NavbarSearchComponent, SearchService

### Community 30 - "ibs-monitor.component.ts"
Cohesion: 0.07
Nodes (22): IbsAudioService, IBSSignalLevel, IBSSoundPack, ToneStep, DEFAULT_BASE_PROFILE, IBSDashboardProfile, IBSDensity, IBSDownAssertion (+14 more)

### Community 32 - "login.service.ts"
Cohesion: 0.09
Nodes (22): IEcosystemNode, aplicacion, environment, IComunicaciones, ICaptchaSolution, IChallengeResponse, Aplicacion, Firmadigital (+14 more)

### Community 34 - "1. Evidencia encontrada en el código"
Cohesion: 0.07
Nodes (15): 1. Evidencia encontrada en el código, 4. Ficha técnica resumida, 6. Mapa rápido de rutas (para la lámina), AppModule, HomeModule, PagesModule, BovedaModule, CommunicationModule (+7 more)

### Community 35 - "package.json"
Cohesion: 0.06
Nodes (35): contributors, copyright, animate.css@4.1.1, @circlon/angular-tree-component@11.0.4, crypto-js@^4.1.1, lodash@4.17.21, ng2-nouislider@1.8.3, ng-recaptcha@^10.0.0 (+27 more)

### Community 36 - "devDependencies"
Cohesion: 0.06
Nodes (35): devDependencies, @angular/build@^22.0.1, @angular/cli@^22.0.0, @angular/compiler-cli@^22.0.0, @angular-devkit/build-angular@^22.0.0, @angular/language-service@^22.0.0, jasmine-core@^5.1.0, karma@^6.4.2 (+27 more)

### Community 43 - "ErrorHandlerService"
Cohesion: 0.13
Nodes (6): ErrorHandlerService, AppError, ConnectionState, ErrorState, ToastAction, ToastNotification

### Community 44 - "IniConfigComponent"
Cohesion: 0.11
Nodes (5): IniConfigComponent, INIKeyInfo, INIListResponse, INISectionReadResponse, INISectionSummary

### Community 53 - "workflow.component.ts"
Cohesion: 0.08
Nodes (22): FsmArc, FsmGraphAnalysis, FsmNode, FsmStateSegment, FsmStatusItem, FsmTraceStep, MapaRedRow, PetriDiagramLayout (+14 more)

### Community 55 - "ServerDiagnosticsComponent"
Cohesion: 0.14
Nodes (6): ServerDiagnosticsComponent, DiagnosticoComandoEstado, DiagnosticoComandosResponse, DiagnosticoRedScanResponse, DiagnosticoSistemaResponse, DiagnosticoURLCheckResultado

### Community 58 - "v2consola/README.md"
Cohesion: 0.08
Nodes (24): Autenticación Robusta (MFA), Bitácora (Logging y Trazabilidad), Cifrado y Protección de Datos, Comunicaciones, Conexiones, Ecosistema Tecnológico, Extras - Tesis, Inteligencia Artificial y Soporte (+16 more)

### Community 60 - "GitHubIssuesService"
Cohesion: 0.16
Nodes (3): GitHubIssuesService, Issue, RawIssue

### Community 61 - "InstallComponent"
Cohesion: 0.11
Nodes (3): InstallComponent, ArchivoBackupInfo, ProcesoBackupInfo

### Community 62 - "ApplicationsService"
Cohesion: 0.18
Nodes (3): ApplicationsService, Application, RawApplication

### Community 64 - "getHttpOptions()"
Cohesion: 0.13
Nodes (4): getHttpOptions(), ComunicacionesService, ComunicationsService, ConexionesService

### Community 65 - "CoreMenuService"
Cohesion: 0.12
Nodes (3): HorizontalMenuComponent, CoreMenuComponent, CoreMenuService

### Community 66 - ".lstRed()"
Cohesion: 0.14
Nodes (3): dfs(), overlapsAny(), placeTransitionFree()

### Community 67 - "HorizontalLayoutComponent"
Cohesion: 0.12
Nodes (5): HorizontalLayoutComponent, HorizontalLayoutModule, LayoutModule, VerticalLayoutComponent, VerticalLayoutModule

### Community 70 - "options"
Cohesion: 0.15
Nodes (17): options, allowedCommonJsDependencies, assets, browser, index, karmaConfig, main, optimization (+9 more)

### Community 73 - ".inicializarFormulario()"
Cohesion: 0.17
Nodes (5): nombreDbSeguroValidator(), puertoValidoValidator(), sinCaracteresPeligrososValidator(), surlSeguroValidator(), usuarioSeguroValidator()

### Community 76 - "schematics"
Cohesion: 0.13
Nodes (15): schematics, type, typeSeparator, typeSeparator, typeSeparator, typeSeparator, typeSeparator, type (+7 more)

### Community 86 - "architect"
Cohesion: 0.18
Nodes (12): extract-i18n, serve, test, builder, options, buildTarget, proxyConfig, builder (+4 more)

### Community 87 - "scripts"
Cohesion: 0.17
Nodes (12): scripts, build, build:prod, build:prod-stats, build-stats, bundle-analyzer, e2e, lint (+4 more)

### Community 89 - "content.component.ts"
Cohesion: 0.26
Nodes (4): ContentComponent, fadeIn, fadeInLeft, zoomIn

### Community 92 - "rol.service.ts"
Cohesion: 0.17
Nodes (9): SubMenu, Aplicacion, IPerfil, IRol, IUser, Menu, Privilegios, RolService (+1 more)

### Community 101 - "production"
Cohesion: 0.20
Nodes (10): production, aot, baseHref, budgets, buildTarget, extractLicenses, fileReplacements, optimization (+2 more)

### Community 105 - "vuexy"
Cohesion: 0.22
Nodes (9): vuexy, style, type, @schematics/angular:component, prefix, projectType, root, schematics (+1 more)

### Community 106 - "Contenido inicial — Sandra UI Consola"
Cohesion: 0.22
Nodes (8): 2. Concepto: la consola como cara visible de Sandra Server, 5.1 Hitos, 5.2 Dependencias críticas con el backend, 5.3 Consideraciones de RBAC/seguridad visibles en la IU, 5.4 Validaciones a realizar con el equipo de seguridad, 5. Plan de trabajo para la integración institucional (perspectiva consola), 7. Cierre sugerido para la presentación, Contenido inicial — Sandra UI Consola

### Community 114 - "ErrorType"
Cohesion: 0.22
Nodes (9): ErrorType, API_REQUEST, AUTHENTICATION, DATA_PROCESSING, DATA_VALIDATION, NETWORK_TIMEOUT, PERMISSION, UNKNOWN (+1 more)

### Community 116 - "user.service.ts"
Cohesion: 0.22
Nodes (8): AplicacionAgrupada, Firmadigital, Perfil, SAplicacion, SMenu, SPrivilegios, SRol, SSubMenu

### Community 117 - "3.1 Conexiones"
Cohesion: 0.25
Nodes (6): 3.1 Conexiones, 3.2 Herramientas, 3.3 Seguridad, 3.4 Bóveda, 3. Contenido técnico de los cuatro primeros menús, Propuesta de estructura inicial (sin código nuevo)

### Community 118 - "RippleEffectDirective"
Cohesion: 0.25
Nodes (3): node-waves@0.7.6, RippleEffectDirective, node-waves

### Community 126 - "Flujo de Trabajo Obligatorio"
Cohesion: 0.29
Nodes (6): 1. Evaluación de Impacto y Perímetro, 2. Scaffolding Automatizado de Módulos, 3. Estándar de Marcas (`@antigravity:*`), 4. Auditoría de Límites y Seguridad (`validate-boundaries.sh`), Flujo de Trabajo Obligatorio, Skill: @arquitecto-global (Enterprise Military Architect & Monorepo Controller)

### Community 127 - "angular.json"
Cohesion: 0.29
Nodes (6): cli, analytics, newProjectRoot, projects, $schema, version

### Community 133 - ".recalcularGraficaEcgUnificada()"
Cohesion: 0.38
Nodes (3): buildCardiacSeriesPath(), xOf(), yOf()

### Community 137 - "ConnectionStatus"
Cohesion: 0.29
Nodes (7): ConnectionStatus, CONNECTED, CONNECTING, DISCONNECTED, ERROR, POSSIBLE_CERT_ERROR, RECONNECTING

### Community 138 - "Experto en Ingeniería de Software y Seguridad"
Cohesion: 0.33
Nodes (5): 1. Idioma y Comunicación, 2. Pila Tecnológica (Stack), 3. Principios de Ingeniería de Software, Experto en Ingeniería de Software y Seguridad, Instrucciones Específicas

### Community 139 - "build.js"
Cohesion: 0.33
Nodes (4): buildDateTime, environmentFileContent, environmentProdFileContent, fs

### Community 140 - "test.ts"
Cohesion: 0.33
Nodes (5): @angular/platform-browser-dynamic@^22.0.0, zone.js@0.15.1, context, @angular/platform-browser-dynamic, zone.js

### Community 141 - "sql-format.pipe.ts"
Cohesion: 0.33
Nodes (3): sql-formatter@^13.0.4, SqlFormatPipe, sql-formatter

### Community 149 - "install.service.ts"
Cohesion: 0.33
Nodes (3): IAApi, InstallService, SSB_IAplicacion

### Community 150 - "Ela (Consola Angular)"
Cohesion: 0.40
Nodes (4): Ela (Consola Angular), Skill: ela-console, Skill: rtk, Console Angular (spec)

### Community 151 - "author"
Cohesion: 0.40
Nodes (5): author, github, Instagram, name, url

### Community 152 - "terminal.component.ts"
Cohesion: 0.40
Nodes (4): xterm@^5.3.0, @xterm/addon-fit@^0.10.0, xterm, @xterm/addon-fit

### Community 162 - "rules"
Cohesion: 0.40
Nodes (4): extends, rules, component-selector, directive-selector

### Community 163 - "build"
Cohesion: 0.50
Nodes (4): build, builder, configurations, defaultConfiguration

### Community 171 - "outputPath"
Cohesion: 0.67
Nodes (3): outputPath, base, browser

## Knowledge Gaps
- **17 isolated node(s):** `WEBSOCKET_CONNECTION`, `API_REQUEST`, `DATA_PROCESSING`, `NETWORK_TIMEOUT`, `AUTHENTICATION` (+12 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1409 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **150 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `IAPICore` connect `UtilService` to `@angular/common`, `@angular/core`, `FunctionsComponent`, `ProfileComponent`, `ApiService`, `ApiComponent`, `ListComponent`, `.AlertMini()`, `RegisterApiComponent`, `api.component.ts`, `api.service.ts`, `ApiDetailsComponent`, `TrazaComponent`, `UserListComponent`, `ConnectionsComponent`, `CommunicationsComponent`, `login.service.ts`, `EventComponent`, `SensoresComponent`, `WorkflowComponent`, `ApplicationsComponent`, `UserComponent`, `NavbarComponent`, `.ExecFnx()`, `RoleComponent`, `LoginService`, `ApiListComponent`, `workflow.component.ts`, `RuleComponent`, `AuthorizationComponent`, `InstallComponent`, `BinnacleApplicationsComponent`, `getHttpOptions()`, `BinnacleComponent`, `AsistenteVirtualComponent`, `ConciliationComponent`?**
  _High betweenness centrality (0.179) - this node is a cross-community bridge._
- **Are the 2 inferred relationships involving `ApiService` (e.g. with `Regla de Gobernanza: @arquitecto-global (PGAM-EB / Sandra Core L7)` and `Sandra Console (Angular)`) actually correct?**
  _`ApiService` has 2 INFERRED edges - model-reasoned connections that need verification._
- **What connects `WEBSOCKET_CONNECTION`, `API_REQUEST`, `DATA_PROCESSING` to the rest of the system?**
  _17 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `@angular/common` be split into smaller, more focused modules?**
  _Cohesion score 0.05055772852383022 - nodes in this community are weakly interconnected._
- **Why does `ApiService` connect `ApiService` to `@angular/common`, `HomeComponent`, `@angular/core`, `.constructor()`, `UtilService`, `ProfileComponent`, `FunctionsComponent`, `ApiComponent`, `.AlertMini()`, `RegisterApiComponent`, `LogsComponent`, `api.component.ts`, `api.service.ts`, `ApiDetailsComponent`, `TrazaComponent`, `ForensicExplorerComponent`, `TaskMonitorComponent`, `directives.ts`, `Ela (Consola Angular)`, `MonitoreoComponent`, `CompresionService`, `ApiMonitorComponent`, `ibs-monitor.component.ts`, `login.service.ts`, `.eliminarExport()`, `1. Evidencia encontrada en el código`, `.DwsCdn()`, `SensoresComponent`, `ApplicationsComponent`, `AuthLoginV1Component`, `IniConfigComponent`, `QueryLogComponent`, `NavbarComponent`, `.ExecFnx()`, `RoleComponent`, `LoginService`, `ApiCacheComponent`, `ApiListComponent`, `workflow.component.ts`, `RecognitionToolsComponent`, `ServerDiagnosticsComponent`, `RuleComponent`, `.cargarSaludIBS()`, `AuthorizationComponent`, `GitHubIssuesService`, `InstallComponent`, `ApplicationsService`, `getHttpOptions()`, `IssueStatusService`, `.Ejecutar()`, `ChatroomComponent`, `.syncFormControlsFromUser()`, `SessionService`, `SystemInfoComponent`, `.ngOnInit()`, `BinnacleComponent`, `AsistenteVirtualComponent`, `.ProcesarDB()`, `UserService`, `FileService`, `.CargarDrivers()`, `AuthRegisterV1Component`, `ConciliationComponent`?**
  _High betweenness centrality (0.123) - this node is a cross-community bridge._
- **Should `UtilService` be split into smaller, more focused modules?**
  _Cohesion score 0.04887690925426774 - nodes in this community are weakly interconnected._
- **Why does `@angular/core` connect `@angular/core` to `@angular/common`, `UtilService`, `api.component.ts`, `api.service.ts`, `sql-format.pipe.ts`, `test.ts`, `dependencies`, `directives.ts`, `install.service.ts`, `terminal.component.ts`, `SandraGuideService`, `ibs-monitor.component.ts`, `login.service.ts`, `package.json`, `ErrorHandlerService`, `workflow.component.ts`, `ServerDiagnosticsComponent`, `GitHubIssuesService`, `ApplicationsService`, `HorizontalLayoutComponent`, `content.component.ts`, `rol.service.ts`, `LicenseBunkerComponent`, `user.service.ts`, `RippleEffectDirective`, `MenuComponent`?**
  _High betweenness centrality (0.122) - this node is a cross-community bridge._