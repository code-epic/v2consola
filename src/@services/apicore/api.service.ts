import {
  HttpClient,
  HttpContext,
  HttpContextToken,
  HttpHeaders,
} from "@angular/common/http";
import { Inject, Injectable, DOCUMENT } from "@angular/core";
import { Router } from "@angular/router";
import { Observable } from "rxjs";
import Swal, { SweetAlertIcon } from "sweetalert2";
import { environment } from "../../environments/environment";
import { WsocketsService } from "@services/websockets/wsockets.service";
import { UtilService } from "@services/util/util.service";
import { TaskService } from "./task.service";
import { Sha256Service } from "@services/util/sha256";
import { SandraPriorityToastService } from "@services/util/sandra-priority-toast.service";

import { Md5 } from "ts-md5";

export interface RestoreAPI {
  nombre: string;
  ruta: string;
  user: string;
  pass: string;
  basedatos: string;
  coleccion: string;
  funcion: string;
  file_name: string;
}

export interface IAPICore {
  id?: string;
  http?: number;
  https?: number;
  tipo?: string;
  distribucion?: number;
  aplicacion?: string;
  funcion?: string;
  version?: string;
  conexion?: string;
  categoria?: string;
  funcionalidad?: string;
  descripcion?: string;
  metodo?: string;
  relacional?: boolean;
  coleccion?: string;
  // nombre de tabla
  // tipo de dato
  // valor por defecto
  // condiciones
  //  nombre de campos
  alias?: string;
  // tipo de dato
  // esquema entrada
  // Consula SQL ? NO SQL
  parametros?: string;
  valores?: any;
  //  funciones prueba
  // agregar columna de la consula
  consumidores?: number;
  cache?: number;
  logs?: boolean;
  traza?: boolean;
  concurrencia?: boolean;
  retorna?: boolean;
  // tiempo de duracion
  //  tipo de duracion
  prioridad?: string;
  entorno?: string;
  // waf
  accion?: boolean;
  estatus?: boolean;
  ruta?: string;
  // fin
  tiempoduracion?: number;
  tipoduracion?: number;
  protocolo?: string;
  migrar?: boolean;
  modulo?: string;
  puertohttp?: number;
  puertohttps?: number;
  driver?: string;
  query?: string;
  entradas?: string;
  salidas?: string;
  fecha?: string;
  autor?: string;
  totalizar?: string;
  columnas?: string;
  prefijo?: string;
}

export interface IAPI {
  id?: string;
  puertohttp: number;
  puertohttps: number;
  tipo: string;
  distribucion: number;
  aplicacion: string;
  funcion: string;
  version: string;
  // conexion : string
  driver: string;
  categoria: string;
  funcionalidad: string;
  descripcion: string;
  metodo: string;
  relacional: boolean;
  coleccion: string;
  // nombre de tabla
  // tipo de dato
  // valor por defecto
  // condiciones
  //  nombre de campos
  //  alias
  alias: string;
  // tipo de dato
  // esquema entrada
  entradas: string;
  // Consula SQL  NO SQL
  query: string;
  parametros: string;
  valores: any;
  //  funciones prueba
  // agregar columna de la consula
  consumidores: number;
  cache: number;
  logs: boolean;
  concurrencia: boolean;
  retorna: boolean;
  inclusionjwt: boolean;
  // tiempo de duracion
  //  tipo de duracion
  prioridad: string;
  entorno: string;
  // waf
  accion: boolean;
  estatus: boolean;
  ruta: string;
  tiempoduracion: number;
  tipoduracion: number;
  //
  bitacora: number;
  respaldo: number;
  puente?: string;
  hsf?: boolean;
  fecha?: string;
}

export interface WkfEstatus {
  estado: number;
  nombre: string;
  descripcion: string;
  estatus: number;
  orden: number;
}
export interface wkfTransicion {
  idw: number;
  funcion: string;
  parametro: string;
}

export interface DefinirMenu {
  id?: number;
  nombre: string;
  url: string;
  js: string;
  icon: string;
  clase: string;
  color: string;
  tipo: number;
  idmod: number;
}

export interface AgregarAccion {
  endpoint: string;
  nomb: string;
  func: string;
  direc: string;
  color: string;
  clase: string;
  icono: string;
}

export interface AddModulo {
  nomb: string;
  idapp: number;
}

export interface AccionMenu {
  menuid: number;
  accionid: number;
}

export interface AddSubMenu {
  url: string;
  js: string;
  icon: string;
  nomb: string;
  clase: string;
  color: string;
  tipo: number;
}

export interface wkfRed {
  idred: number; // Id WorkFlow
  nombre: string; // Nombre de la Red

  estatus: number; // Estatus de la Red
  descripcion: string; // Descripcion
  estadoOrigen: number; // Estado de Origen
  estatusOrigen: number; // Estatus de Origen
  transicionVerdadero: number; // Transicion
  estadoDestinoVerdadero: number; // Estado de Destino Verdadero
  estatusDestinoVerdadero: number; // Estatus de Destino Verdadero
  estadoDestinoFalso: number; // Estado de Destino Falso
  estatusDestinoFalso: number; // Estatus de Destino Falso
  transicionFalsa: number; // Transicion de Error
  usuario: string; // Usuario WKF
}

export interface WkfDescripcionRed {
  nombre: string;
  descripcion: string;
  tipo: number; // Tipologia de la REd
  usuario: string;
  fecha: string;
}

export interface WkfZRed {
  idred: number;
  idw: number;
}

export interface WkfEstado {
  wkf: number;
  nombre: string;
  descripcion: string;
  estatus: number;
}

export interface WkfFrom {
  wkf: number;
  nombre: string;
  descripcion: string;
  tipo: string;
  data: number;
  origen: string;
  file: string;
  listado: string;
  estatus: number;
}

export interface ObjectoGenerico {
  idw: number;
  nomb: string;
  obse: string;
}

export interface ProcessID {
  id: string;
  estatus: boolean;
  contenido?: string;
  mensaje?: string;
  segundos: string;
  rs?: any;
}

export interface WTipoArchivo {
  ruta?: string;
  archivo?: string; //CodeEncrypt
}

// Interfaces para tipar el objeto de configuración

export interface ISesionConfig {
  tiempo: number;
  unidad: "horas" | "minutos" | "segundos";
}

export interface IEndpointsConfig {
  login: string;
  oficinas: string;
  estados: string;
  directorioActivo: string;
}

export interface ITrazaConfig {
  nivel: "BAJA" | "MEDIA" | "ALTA";
}

export interface IConfiguracion {
  id: string;
  estatus: boolean;
  sesion: ISesionConfig;
  endpoints: IEndpointsConfig;
  traza: ITrazaConfig;
  creado: string;
  actualizado: string;
  usuariocreado: string;
  usuarioactualizado: string;
  encriptamiento: string;
  duracion?: number;
  vigencia?: number;
  nivel?: number;
  auditor_nombre?: string;
  auditor_nacionalidad?: string;
  auditor_cedula?: string;
  director_nombre?: string;
  director_nacionalidad?: string;
  director_cedula?: string;
  membrete_l1?: string;
  membrete_l2?: string;
  membrete_l3?: string;
  certificado_pass?: string;
}

export interface ProcesoActivoInfo {
  pid: number;
  ppid: number;
  usuario_so: string;
  cpu_porcentaje: number;
  mem_porcentaje: number;
  mem_rss_kb: number;
  mem_humana: string;
  tiempo_activo: string;
  tiempo_activo_seg?: number;
  inicio_aproximado?: string;
  estado: string;
  comando: string;
}

export interface FuncionVinculadaInfo {
  nombre: string;
  lenguaje: string;
  aplicacion: string;
  categoria: string;
  autor: string;
  descripcion: string;
  estatus: number;
}

export interface BinarioToolInfo {
  nombre: string;
  ruta: string;
  tamano_bytes: number;
  tamano_humano: string;
  permisos: string;
  ejecutable: boolean;
  fecha_modificacion: string;
  activo: boolean;
  instancias_activas: number;
  cpu_total_porcentaje: number;
  mem_total_kb: number;
  mem_total_humana: string;
  tiempo_activo_max?: string;
  tiempo_activo_max_seg?: number;
  tiempo_activo_total_seg?: number;
  procesos: ProcesoActivoInfo[];
  funciones_plataforma: FuncionVinculadaInfo[];
}

export interface ResumenRecognitionTools {
  directorio: string;
  existe: boolean;
  timestamp: string;
  uptime_servidor_seg?: number;
  uptime_servidor_humano?: string;
  total_binarios: number;
  activos: number;
  inactivos: number;
  cpu_total_porcentaje: number;
  mem_total_kb: number;
  mem_total_humana: string;
  herramientas: BinarioToolInfo[];
}

export interface AccesoUsuarioResumen {
  usuario: string;
  ultima_ip: string;
  total_accesos: number;
  tiempo_total_seg: number;
  tiempo_promedio_seg: number;
  ultimo_acceso: string;
}

export interface ProcesoBackupInfo {
  id: string;
  driver: string;
  db: string;
  coleccion?: string;
  modo: string;
  archivo: string;
  estado: "en_proceso" | "completado" | "error" | string;
  usuario: string;
  inicio: string;
  fin?: string;
  duracion_seg: number;
  tamano_bytes: number;
  tamano_humano: string;
  error?: string;
}

export interface ArchivoBackupInfo {
  nombre: string;
  extension: string;
  tamano_bytes: number;
  tamano_humano: string;
  fecha: string;
}

export interface LogFileInfo {
  nombre: string;
  ubicacion: "log" | "backup" | string;
  extension: string;
  comprimido: boolean;
  tamano_bytes: number;
  tamano_humano: string;
  limite_mb?: number;
  porcentaje_uso?: number;
  excede_limite: boolean;
  fecha: string;
}

export interface LogsListResponse {
  log_dir: string;
  backup_dir: string;
  max_limit_log_mb: number;
  format_log: string;
  auto_rotate_interval_min: number;
  archivos: LogFileInfo[];
}

export interface LogStreamRow {
  line: number;
  text: string;
}

export interface LogsMaintenanceRequest {
  accion: "compress" | "clean" | "rotate_auto";
  archivo?: string;
  archivos?: string[];
  todos?: boolean;
  formato?: "gz" | "zip" | "tar.gz";
  truncar?: boolean;
  max_limit_mb?: number;
  backup_dir?: string;
}

export interface LogsMaintenanceResponse {
  message: string;
  accion: string;
  formato?: string;
  backup_dir?: string;
  procesados: Array<Record<string, any>>;
  omitidos: Array<{ archivo: string; motivo: string }>;
  archivos: LogFileInfo[];
}

export interface LogsDeleteRequest {
  archivo?: string;
  archivos?: string[];
  todos?: boolean;
}

export interface AppTokenRequest {
  login?: string;
  sistema: string;
  aplicacion_id?: string;
  origen?: string;
  dominio?: string;
  dias?: number;
}

export interface AppTokenRecord {
  token_id?: string;
  login: string;
  sistema: string;
  aplicacion_id?: string;
  origen?: string;
  dominio?: string;
  archivo?: string;
  token?: string;
  jwt?: string;
  creado_por?: string;
  creado_en?: string;
  fecha?: string;
  expira_en?: string;
  expira?: string;
  activo?: boolean;
  estatus?: string | boolean;
}

export interface APICacheEntry {
  clave: string;
  origen: "apicore" | "sys-version" | string;
  funcion: string;
  version?: string;
  aplicacion?: string;
  distribucion: number;
  driver?: string;
  coleccion?: string;
  expira_en: string;
  segundos_restantes: number;
}

export interface APICacheListResponse {
  ttl_min: number;
  total: number;
  stats: Record<string, any>;
  apis: APICacheEntry[];
}

export interface GitCloneAppRequest {
  id: string;
  servidor?: string;
  repositorio?: string;
  url_remota?: string;
  usuario?: string;
  token?: string;
  clave?: string;
  rama?: string;
  punto_montaje?: string;
  alias?: string;
  paquete?: string;
  reemplazar_symlink?: boolean;
}

export interface GitPullAppRequest {
  id: string;
  proyecto: string;
  paquete?: string;
  ramas: string[] | string;
  usuario?: string;
  token?: string;
  clave?: string;
}

export interface GitMergeAppRequest {
  id: string;
  proyecto: string;
  paquete?: string;
  rama_origen: string;
  rama_destino: string;
  estrategia?: "default" | "ff-only" | "no-ff" | string;
  mensaje?: string;
  push?: boolean;
  usuario?: string;
  token?: string;
  clave?: string;
}

export interface GitCommitInfo {
  hash?: string;
  short_hash?: string;
  autor?: string;
  author?: string;
  email?: string;
  fecha?: string;
  date?: string;
  mensaje?: string;
  message?: string;
  subject?: string;
}

export interface GitLogAppResponse {
  proyecto: string;
  rama: string;
  limit: number;
  offset: number;
  total_retornado: number;
  commits: GitCommitInfo[];
}

export interface AppDiskInfo {
  proyecto: string;
  rama: string;
  ultimo_commit: string;
  ultimo_mensaje: string;
  archivos: number;
  espacio_bytes: number;
  espacio_humano: string;
  symlinks: string[];
}

export interface AppsDiskSummary {
  directorio_base: string;
  total_proyectos: number;
  total_archivos: number;
  espacio_total_bytes: number;
  espacio_total_humano: string;
  proyectos: AppDiskInfo[];
}

export interface PoolStatsInfo {
  open: number;
  in_use: number;
  idle: number;
  max_open: number;
  saturacion_pct: number;
  wait_count: number;
  wait_ms: number;
  closed_max_idle: number;
  closed_lifetime: number;
  sessions_in_progress?: number;
}

export interface UsuarioConexionDB {
  usuario: string;
  estado: string;
  cantidad: number;
}

export interface ServidorDBInfo {
  conexiones_actuales?: number;
  conexiones_activas?: number;
  max_conexiones?: number;
  uptime_seg?: number;
  usuarios_conectados?: UsuarioConexionDB[];
  nota?: string;
}

export interface ConexionActivaInfo {
  id: string;
  basedatos: string;
  driver: string;
  tipo: "sql" | "nosql" | string;
  usuario?: string;
  host?: string;
  puerto?: string;
  descripcion?: string;
  activa: boolean;
  latencia_ms?: number;
  pool?: PoolStatsInfo;
  servidor?: ServidorDBInfo;
  error?: string;
}

export interface ConexionesActivasResponse {
  total: number;
  activas: number;
  ping: boolean;
  detalle: boolean;
  conexiones: ConexionActivaInfo[];
}

export interface SolicitudMongoExport {
  id: string;
  driver?: string;
  coleccion: string;
  query?: string;
  filtro_driver?: string;
  formato?: "json" | "csv";
  campos?: string;
  json_lines?: boolean;
  file_name?: string;
  auth_db?: string;
  auth_mechanism?: string;
}

export interface SolicitudMongoImport {
  id: string;
  driver?: string;
  coleccion: string;
  ruta?: string;
  hash?: string;
  file: string;
  origen?: "tmp" | "backup";
  mode?: "merge" | "insert" | "upsert" | "delete";
  formato?: "json" | "csv";
  json_lines?: boolean;
  drop?: boolean;
  auth_db?: string;
  auth_mechanism?: string;
}

export interface EjecucionHistorialInfo {
  id: string;
  usuario: string;
  ip: string;
  documento: string;
  inicio: string;
  fin: string;
  segundos: number;
  estatus: number;
  estatus_texto: string;
  peso_humano: string;
}

export interface AnalisisUsoTool {
  herramienta: string;
  timestamp: string;
  total_invocaciones: number;
  en_proceso: number;
  exitosas: number;
  fallidas: number;
  tiempo_total_seg?: number;
  tiempo_total_humano?: string;
  tiempo_promedio_seg: number;
  tiempo_max_seg: number;
  tiempo_min_seg: number;
  funciones_asociadas: FuncionVinculadaInfo[];
  accesos_por_usuario: AccesoUsuarioResumen[];
  ultimas_ejecuciones: EjecucionHistorialInfo[];
}

export interface RecognitionToolDetailResponse {
  herramienta: BinarioToolInfo;
  uso: AnalisisUsoTool;
}

export interface ForensicElemento {
  linea?: number;
  tipo: string; // bloquear | regex | origen | proyecto | default_api | item
  valor: string;
  clave?: string;
  ruta_url?: string;
  raw?: string;
}

export interface ForensicFileSummary {
  nombre: string;
  extension: string;
  categoria: "waf_rules" | "cors_whitelist" | "csp_policies" | "custom" | string;
  peso_bytes: number;
  peso_humano: string;
  fecha_modificacion: string;
  lineas: number;
  activo?: boolean;
  modo?: string; // combinar | reemplazar
  total_elementos: number;
  muestra?: ForensicElemento[];
  protegido?: boolean;
}

export interface ForensicListResponse {
  directorio: string;
  existe: boolean;
  total_archivos: number;
  peso_total_bytes: number;
  peso_total_humano: string;
  archivos: ForensicFileSummary[];
  waf_status?: any;
}

export interface ForensicReadResponse {
  nombre: string;
  extension: string;
  categoria: "waf_rules" | "cors_whitelist" | "csp_policies" | "custom" | string;
  peso_bytes: number;
  peso_humano: string;
  fecha_modificacion: string;
  lineas: number;
  activo?: boolean;
  modo?: string;
  total_elementos: number;
  total_filtrado: number;
  elementos: ForensicElemento[];
  contenido: string;
  protegido?: boolean;
  waf_status?: any;
}

export interface ForensicEditRequest {
  contenido?: string;
  activo?: boolean;
  modo?: string;
}

export interface ForensicAddItemRequest {
  tipo?: string; // bloquear | regex | origen | proyecto | default_api
  valor?: string;
  proyecto?: string;
  ruta_url?: string;
  default_api?: string;
  items?: Array<{
    tipo?: string;
    valor?: string;
    proyecto?: string;
    ruta_url?: string;
  }>;
}

export interface ForensicDeleteItemRequest {
  tipo?: string;
  valor?: string;
  valores?: string[];
  linea?: number;
  proyecto?: string;
}

export interface ForensicMutationResponse {
  msj?: string;
  tipo?: number;
  archivo?: string;
  creado?: boolean;
  recargado?: boolean;
  agregados?: number;
  eliminados?: number;
  total_elementos?: number;
  peso_bytes?: number;
  peso_humano?: string;
  waf_status?: any;
  error?: string;
}

// =========================================================================
// Interfaces de Módulo de Diagnóstico de Red, Comandos y Servidor
// =========================================================================

export interface DiagnosticoPuertoResultado {
  puerto: number;
  estado: string;
  latencia_ms?: number;
}

export interface DiagnosticoHostScanResultado {
  ip: string;
  hostname?: string;
  estado: "activo" | "inactivo" | string;
  latencia_ms?: number;
  puertos_abiertos: DiagnosticoPuertoResultado[];
  puertos_probados: number;
}

export interface DiagnosticoRedScanResponse {
  total: number;
  activos: number;
  inactivos: number;
  puertos: number[];
  timeout_ms: number;
  duracion_ms: number;
  resultados: DiagnosticoHostScanResultado[];
}

export interface DiagnosticoURLCheckResultado {
  url: string;
  url_final?: string;
  existe: boolean;
  status_code?: number;
  status_text?: string;
  content_type?: string;
  content_length?: number;
  latencia_ms: number;
  dns_ms?: number;
  tcp_ms?: number;
  tls_ms?: number;
  ttfb_ms?: number;
  tls_valido?: boolean;
  tls_expira?: string;
  error?: string;
}

export interface DiagnosticoComandoEstado {
  nombre: string;
  comando_resuelto?: string;
  ruta?: string;
  categoria: string;
  criticidad: "critico" | "recomendado" | "opcional" | string;
  modulo_sandra: string;
  instalado: boolean;
  ejecutable: boolean;
  version?: string;
  sugerencia_instalacion?: string;
  error?: string;
}

export interface DiagnosticoComandosResponse {
  fecha: string;
  os: string;
  arch: string;
  nivel_funcionalidad: "OPTIMO" | "OPERATIVO" | "DEGRADADO" | "CRITICO" | string;
  porcentaje_funcionalidad: number;
  total_evaluados: number;
  instalados: number;
  faltantes_total: number;
  criticos_total: number;
  criticos_instalados: number;
  clientes_ws_conectados: number;
  duracion_ms: number;
  por_categoria: Record<string, { total: number; instalados: number; faltantes: number }>;
  faltantes: DiagnosticoComandoEstado[];
  comandos: DiagnosticoComandoEstado[];
}

export interface DiagnosticoDiscoEstado {
  ruta: string;
  existe: boolean;
  total_bytes: number;
  total_humano: string;
  usado_bytes: number;
  usado_humano: string;
  libre_bytes: number;
  libre_humano: string;
  porcentaje_uso: number;
  estado: "ok" | "alerta" | "critico" | string;
}

export interface DiagnosticoCarpetaPeso {
  nombre: string;
  ruta: string;
  existe: boolean;
  peso_bytes: number;
  peso_humano: string;
  archivos: number;
  truncado?: boolean;
}

export interface DiagnosticoMemoriaEstado {
  disponible: boolean;
  total_bytes: number;
  total_humano: string;
  usada_bytes: number;
  usada_humano: string;
  libre_bytes: number;
  libre_humano: string;
  porcentaje_uso: number;
  estado: "ok" | "alerta" | "critico" | string;
}

export interface DiagnosticoSistemaResponse {
  estado_general: "SALUDABLE" | "ALERTA" | "CRITICO" | string;
  alertas: string[];
  hora_servidor: string;
  zona_horaria: string;
  sistema_operativo: {
    hostname: string;
    os: string;
    arch: string;
    distribucion: string;
    kernel: string;
    directorio_trabajo: string;
    uptime_so: string;
    uptime_servidor_seg: number;
    uptime_servidor: string;
  };
  disco: DiagnosticoDiscoEstado;
  memoria: DiagnosticoMemoriaEstado;
  carpetas: DiagnosticoCarpetaPeso[];
  runtime_go: {
    version: string;
    num_cpu: number;
    goroutines: number;
    alloc_bytes: number;
    alloc_humano: string;
    heap_inuse_bytes: number;
    sys_bytes: number;
    num_gc: number;
  };
  sandra_servicios: {
    clientes_ws_conectados: number;
    pools_sql_activos: number;
    pools_nosql_activos: number;
  };
}

// =========================================================================
// Interfaces de Módulo IBS Monitor AS400 (SSE + WebSocket Sandra + NOC)
// =========================================================================

export type IBSSemaphoreState = "GREEN" | "YELLOW" | "ORANGE" | "RED" | string;

export interface IBSTargetConfig {
  name: string;
  title?: string;
  domain?: string;
  protocol?: string;
  driver_id?: string;
  host: string;
  port: number;
  tls?: boolean;
  tls_insecure_skip_verify?: boolean;
  echo_request?: string;
  echo_expected?: string;
  sla_green_ms?: number;
  sla_yellow_ms?: number;
  l4_timeout_ms?: number;
  l7_timeout_ms?: number;
  enabled?: boolean;
  tags?: string[];
}

export interface IBSConfig {
  auto_start?: boolean;
  interval_ms?: number;
  max_concurrency?: number;
  failure_threshold?: number;
  circuit_breaker_cycles?: number;
  circuit_breaker_backoff_ms?: number;
  history_size?: number;
  ws_broadcast_enabled?: boolean;
  targets: IBSTargetConfig[];
  [key: string]: any;
}

export interface IBSProbeResult {
  target?: string;
  raw_state?: IBSSemaphoreState;
  classification?: string;
  l4_latency_ms?: number;
  tls_latency_ms?: number;
  l7_latency_ms?: number;
  error?: string;
  timestamp?: string;
  [key: string]: any;
}

export interface IBSAlertEvent {
  incident_id: string;
  service: string;
  from_state: IBSSemaphoreState;
  to_state: IBSSemaphoreState;
  severity: "WARNING" | "CRITICAL" | "RECOVERY" | string;
  play_sound: boolean;
  message: string;
  timestamp: string;
  acknowledged: boolean;
  acknowledged_by?: string;
  acknowledged_at?: string;
}

export interface IBSDomainSummary {
  domain: string;
  state: IBSSemaphoreState;
  total: number;
  green: number;
  yellow: number;
  orange: number;
  red: number;
  avg_l7_ms: number;
  max_l7_ms: number;
  availability_pct: number;
}

export interface IBSServiceHealth {
  // Estructura real de core/ibs.ServiceStatus
  target?: IBSTargetConfig;
  state?: IBSSemaphoreState;
  pending_state?: IBSSemaphoreState;
  classification?: string;
  l4_latency_ms?: number;
  tls_latency_ms?: number;
  l7_latency_ms?: number;
  consecutive_failures?: number;
  red_cycles?: number;
  circuit_breaker_open?: boolean;
  last_check?: string;
  last_error?: string;
  active_alert?: IBSAlertEvent | null;
  history?: IBSProbeResult[];
  // Campos planos opcionales de compatibilidad
  name?: string;
  service?: string;
  title?: string;
  domain?: string;
  host?: string;
  port?: number;
  address?: string;
  tls?: boolean;
  status?: IBSSemaphoreState;
  color?: string;
  latency_ms?: number;
  l4_ms?: number;
  l7_ms?: number;
  sla_green_ms?: number;
  sla_yellow_ms?: number;
  acknowledged?: boolean;
  acked?: boolean;
  acked_by?: string;
  acked_at?: string;
  error?: string;
  enabled?: boolean;
  tags?: string[];
  [key: string]: any;
}

export interface IBSHealthSnapshot {
  timestamp?: string;
  updated_at?: string;
  running?: boolean;
  active?: boolean;
  interval_ms?: number;
  global_state?: IBSSemaphoreState;
  overall?: string;
  status?: string;
  total_services?: number;
  in_flight?: number;
  cycle_duration_ms?: number;
  compact?: boolean;
  summary?: Record<string, number>;
  domains?: IBSDomainSummary[];
  services?: IBSServiceHealth[];
  targets?: IBSServiceHealth[];
  items?: IBSServiceHealth[];
  active_alerts?: IBSAlertEvent[];
  memory_alloc_mb?: number;
  goroutines?: number;
  [key: string]: any;
}

export interface IBSRuleFileSummary {
  nombre: string;
  peso_bytes: number;
  peso_humano: string;
  fecha_modificacion: string;
  total_targets: number;
  interval_ms?: number;
  muestreo: IBSTargetConfig[];
}

export interface IBSRulesListResponse {
  directorio: string;
  existe: boolean;
  total_archivos: number;
  peso_total_bytes: number;
  peso_total_humano: string;
  archivos: IBSRuleFileSummary[];
}

export interface IBSRuleReadResponse {
  nombre: string;
  peso_bytes: number;
  peso_humano: string;
  fecha_modificacion: string;
  total_targets: number;
  total_filtrado: number;
  targets: IBSTargetConfig[];
  config: IBSConfig;
  contenido: string;
}

export interface IBSEstadoResponse {
  activo: boolean;
  running: boolean;
  auto_start: boolean;
  interval_ms: number;
  global_state: string;
  total_services: number;
}

export interface IBSToggleResponse {
  message: string;
  activo: boolean;
  running: boolean;
  persistido: boolean;
  snapshot?: IBSHealthSnapshot;
}

export interface IBSMutationResponse {
  message?: string;
  nombre?: string;
  total_targets?: number;
  agregados?: string[];
  eliminados?: string[];
  config?: IBSConfig;
  snapshot?: IBSHealthSnapshot;
  error?: string;
}

export function getHttpOptions(
  includeContentType: boolean = true,
  extraHeaders: Record<string, string> = {},
): { headers: HttpHeaders } {
  const token = sessionStorage.getItem("token") || "";
  const headers: Record<string, string> = {
    ...(includeContentType ? { "Content-Type": "application/json" } : {}),
    Authorization: "Bearer " + token,
    ...extraHeaders,
  };
  return {
    headers: new HttpHeaders(headers),
  };
}

@Injectable({
  providedIn: "root",
})
export class ApiService {
  //Dirección Get para servicios en la página WEB
  URL = environment.API;

  hash: string = environment.publicAppId;

  get httpOptions() {
    return getHttpOptions();
  }

  public pID: ProcessID = {
    id: "",
    estatus: false,
    mensaje: "",
    segundos: "",
    contenido: "",
  };

  private _url = environment.API;
  private _recentDownloads = new Map<string, number>();

  constructor(
    private taskService: TaskService,
    private utilService: UtilService,
    private router: Router,
    private http: HttpClient,
    private ws: WsocketsService,
    private sha256: Sha256Service,
    private priorityToast: SandraPriorityToastService,
    @Inject(DOCUMENT) private document: Document,
  ) {}

  /**
   * Evalúa manualmente cualquier respuesta de API fuera de HttpClient (ej. fetch/WS)
   * usando las mismas reglas globales (Caso A: 403/ERR_ACCESS_LEVEL, Caso B: tipo 77).
   */
  public evaluarRespuestaGlobal(payload: any, funcion?: string): boolean {
    return this.priorityToast.evaluarRespuesta(payload, funcion);
  }

  //EnviarArchivos generales
  EnviarArchivos(frm: FormData): Observable<any> {
    return this.http.post<any>(
      this.URL + "subirarchivos",
      frm,
      getHttpOptions(false),
    );
  }

  Guardar(xAPI: IAPICore, sApi: string): Observable<any> {
    var url = this.URL + sApi + ":" + this.hash;
    return this.http.post<any>(url, xAPI, this.httpOptions);
  }

  Coleccion(xAPI: IAPICore, sApi: string): Observable<any> {
    var url = this.URL + sApi;
    return this.http.post<any>(url, xAPI, this.httpOptions);
  }

  Listar(): Observable<any> {
    var url = this.URL + "listar";
    return this.http.get<any>(url, this.httpOptions);
  }

  //Ejecutar Api generales
  Ejecutar(xAPI: IAPICore): Observable<any> {
    var url = this.URL + "crud:" + this.hash;
    return this.http.post<any>(url, xAPI, this.httpOptions);
  }

  //Ejecutar Api generales
  ExecFnx(fnx: any): Observable<any> {
    var url = this.URL + "fnx";
    return this.http.post<any>(url, fnx, this.httpOptions);
  }

  //  Consulta el PID de una funcion
  ExecFnxId(id: string): Observable<any> {
    var url = this.URL + `fnx:${id}`;
    return this.http.get<any>(url, this.httpOptions);
  }

  //Ejecutar Api generales
  ExecCrontab(fnx: any): Observable<any> {
    var url = this.URL + "crontab";
    return this.http.post<any>(url, fnx, this.httpOptions);
  }

  //  Consulta el PID de una funcion
  ExecCrontabId(id: string): Observable<any> {
    var url = this.URL + `crontab:${id}`;
    return this.http.get<any>(url, this.httpOptions);
  }

  // Consulta el Pid recursivamente
  ConsultarPidRecursivo(id: string, paquete: any) {
    this.ExecFnxId(id).subscribe(
      (data) => {
        setTimeout(() => {
          if (data.documento == "PROCESADO") {
            this.pID.id = id;
            this.pID.estatus = false;
            this.pID.contenido = paquete;
            this.ws.lstpid$.emit(this.pID);
          } else {
            this.ConsultarPidRecursivo(id, paquete);
          }
        }, 10000);
        console.log(data);
      },
      (error) => {
        console.log(error);
      },
    );
  }

  ConsultarPidScan(id: string, paquete: any): Promise<any> {
    return new Promise((resolve, reject) => {
      this.ExecFnxId(id).subscribe(
        (data) => {
          setTimeout(() => {
            if (data.documento == "PROCESADO") {
              this.pID.id = id;
              this.pID.estatus = false;
              this.pID.contenido = paquete;
              this.ws.pidScan$.emit(this.pID);
              console.log(data);
              resolve(data); // Resuelve la promesa con los datos
            } else {
              this.ConsultarPidScan(id, paquete).then(resolve).catch(reject);
            }
          }, 1000);
        },
        (error) => {
          // console.log(error);
          reject(error); // Rechaza la promesa en caso de error
        },
      );
    });
  }

  DwsCdn(
    peticion: string,
    tipo: string,
    filename: string,
    onComplete?: () => void,
  ) {
    const now = Date.now();
    const lastDownloadAt = this._recentDownloads.get(peticion) || 0;
    if (now - lastDownloadAt < 5000) {
      if (onComplete) onComplete();
      return;
    }
    this._recentDownloads.set(peticion, now);

    let ruta = this.URL + "dwsother/" + peticion;

    const httpOptions = {
      ...this.httpOptions,
      responseType: "blob" as "json",
    };

    this.http.get(ruta, httpOptions).subscribe({
      next: (response: any) => {
        const blob = new Blob([response], { type: tipo });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename === "" ? Md5.hashStr(peticion) : filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
        if (onComplete) onComplete();
      },
      error: (err) => {
        console.error("Error descargando archivo DwsCdn:", err);
        this._recentDownloads.delete(peticion);
        if (onComplete) onComplete();
      },
    });
  }

  getDwsCdn(tpf: WTipoArchivo): Observable<any> {
    let ruta = this.URL + "dwscdn";

    const httpOptions = {
      ...this.httpOptions,
      responseType: "blob" as "json",
    };

    return this.http.post<any>(ruta, tpf, httpOptions);
  }

  // Servicio para sandra_sms
  ConsultarPidSandraSms(id: string, paquete: any): Promise<any> {
    return new Promise((resolve, reject) => {
      this.ExecFnxId(id).subscribe(
        (data) => {
          setTimeout(() => {
            if (data.documento == "PROCESADO") {
              this.pID.id = id;
              this.pID.estatus = false;
              this.pID.contenido = paquete;
              this.ws.pidDevice$.emit(this.pID);
              resolve(data); // Resuelve la promesa con los datos
            } else {
              this.ConsultarPidSandraSms(id, paquete)
                .then(resolve)
                .catch(reject);
            }
          }, 1000);
        },
        (error) => {
          // console.log(error);
          reject(error); // Rechaza la promesa en caso de error
        },
      );
    });
  }

  //ListarModulos
  ListarModulos(): Observable<any> {
    var url = this.URL + "lmodulos";
    return this.http.get<any>(url, this.httpOptions);
  }

  //ListarArchivos
  ListarArchivos(id: string): Observable<any> {
    var url = this.URL + "larchivos/" + id;
    return this.http.get<any>(url, this.httpOptions);
  }

  //ListarArchivos
  ProcesarArchivos(obj: any): Observable<any> {
    var url = this.URL + "phtml";
    return this.http.post<any>(url, obj, this.httpOptions);
  }

  GenerarCodigo(Entradas: string, funcion: string, ruta: string): string {
    if (Entradas == "") return "Sin definicion";
    const json = JSON.parse(Entradas);
    var strI = "/*!\n";
    strI += "* Code Epic Technologies v1.0.1 (https://dev.code-epic.com)\n";
    strI +=
      "* Copyright 2020-2022 CodeEpicTechnologies <http://code-epic.com>\n";
    strI += "* Licensed under MIT (https://code-epic.github.io)\n";
    strI += "*/\n";
    strI += "export interface " + funcion + " {\n";
    json.forEach((value) => {
      value.entradas.forEach((e) => {
        strI +=
          "\t" + e.alias + "\t ?:\t" + this.seleccionarTipo(e.tipo) + "\n";
      });
    });

    strI += "}\n";
    strI += "this.xAPI.funcion = '" + funcion + "'\n";
    strI += "this.xAPI.parametros = ''\n";
    strI += "this.xAPI.valores = JSON.stringify(" + funcion + ")\n";
    strI += "const url = '" + ruta + "'\n";
    strI += "const api = http.post<any>(url, this.xAPI, httpOptions)\n";
    strI += "api.subcribe(\n";
    strI += "\t(data) => {\n";
    strI += "\t\tconsole.info(data)\n";
    strI += "\t},\n";
    strI += "\t(error) => {\n";
    strI += "\t\tconsole.error(error)\n";
    strI += "\t}\n";
    strI += ")\n";
    return strI;
  }

  seleccionarTipo(tipo: string): string {
    var c = "";
    switch (tipo) {
      case "int":
        c = "number";
        break;
      case "sql":
        c = "string";
        break;
      default:
        c = tipo;
        break;
    }
    return c;
  }
  /**
   * Ejecutar la coleccion
   * @param xObjeto Objeto Coleccion
   * @returns
   */
  ExecColeccion(xObjeto): Observable<any> {
    var url = this.URL + "ccoleccion";
    return this.http.post<any>(url, xObjeto, this.httpOptions);
  }

  Mensaje(
    msj: string,
    txt: string,
    icono: SweetAlertIcon,
    destino: string,
  ): boolean {
    let respuesta = false;
    Swal.fire({
      title: msj,
      text: txt,
      icon: icono,
      showCancelButton: false,
      confirmButtonColor: "#3085d6",
      cancelButtonColor: "#d33",
      confirmButtonText: "Aceptar",
      cancelButtonText: "No",
      allowEscapeKey: true,
    }).then((result) => {
      respuesta = result.isConfirmed;
    });

    return respuesta;
  }

  //ListarModulos
  SendRequestPostAnonimous(data: any): Observable<any> {
    var url = this.URL + "sendrequestpostanonimous";
    return this.http.post<any>(url, data, this.httpOptions);
  }

  ConsultaSistemaBDV(): boolean {
    let cadena = this.document.location.href;
    const cadenaNormalizada = cadena.toLowerCase();
    const palabrasProhibidas = ["sicoex", "banv", "corp", "4202"];
    return palabrasProhibidas.some((palabra) =>
      cadenaNormalizada.includes(palabra),
    );
  }

  /**
   * @param id uuid del usuario su conexion
   * @returns
   */
  ExecBackup(dump): Observable<any> {
    var url = this.URL + "db/dump";
    return this.http.post<any>(url, dump, this.httpOptions);
  }

  /**
   * @param id uuid del usuario su conexion
   * @returns
   */
  ExecRestore(restore): Observable<any> {
    var url = this.URL + "db/restore";
    return this.http.post<any>(url, restore, this.httpOptions);
  }

  /**
   * Lista los respaldos disponibles en system.BackupDir y los procesos de respaldo/restauración
   * Endpoint Go: GET /v1/api/db/backups (ExecPipeBackupsList)
   */
  GetDbBackups(): Observable<{
    directorio?: string;
    procesos?: ProcesoBackupInfo[];
    descargas?: ArchivoBackupInfo[];
  }> {
    const url = this.URL + "db/backups";
    return this.http.get<any>(url, this.httpOptions);
  }

  /**
   * Elimina un archivo de respaldo puntual de system.BackupDir
   * Endpoint Go: DELETE /v1/api/db/backups/{file}
   */
  DeleteDbBackup(nombre: string): Observable<any> {
    const url = `${this.URL}db/backups/${encodeURIComponent(nombre)}`;
    return this.http.delete<any>(url, this.httpOptions);
  }

  /**
   * Elimina uno, varios o limpia respaldos de system.BackupDir según payload JSON
   * Endpoint Go: POST /v1/api/db/backups (ExecPipeBackupsDelete)
   * Payload soportado:
   * - { archivo: "nombre.zip" }
   * - { archivos: ["a.zip", "b.zip"] }
   * - { todos: true, tipo?: "mongo" | "mysql" | "postgres" }
   */
  DeleteDbBackupsBatch(payload: {
    archivo?: string;
    archivos?: string[];
    todos?: boolean;
    tipo?: "mongo" | "mysql" | "postgres" | "export" | "mongoexport" | "dump" | "mongodump" | "";
  }): Observable<any> {
    const url = `${this.URL}db/backups`;
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  /**
   * @param tipo png | base64
   * @returns QR
   */
  GenerarQR_TOTP(tipo: string): Observable<any> {
    var url = this.URL + "wusuario/gtotp/" + tipo;
    return this.http.post<any>(url, {}, this.httpOptions);
  }

  /**
   * @param tipo png | base64
   * @returns QR
   */
  Validar_TOTP(codigo: string, tempAuthToken: string): Observable<any> {
    const options = {
      headers: new HttpHeaders({
        "Content-Type": "application/json",
        Authorization: "Bearer " + tempAuthToken,
      }),
    };

    const url = this.URL + "wusuario/vtotp";
    return this.http.post<any>(url, { codigo: codigo }, options);
  }

  /**
   * @param tipo png | base64
   * @returns QR
   */
  MultipleSesion(tempAuthToken: string): Observable<any> {
    const options = {
      headers: new HttpHeaders({
        "Content-Type": "application/json",
        Authorization: "Bearer " + tempAuthToken,
      }),
    };

    var url = this.URL + "wusuario/multiplesesion";
    return this.http.post<any>(url, {}, options);
  }

  /**
   * @param tipo png | base64
   * @returns QR
   */
  GetImageQR(id: string): Observable<any> {
    var url = this.URL + "imgslocalbase64/" + id;
    return this.http.get(url, this.httpOptions);
  }

  /**
   * @returns Conections
   */
  GetConnectionsWebSocket(): Observable<any> {
    var url = this.URL + "sandra_sessions";
    return this.http.get(url, this.httpOptions);
  }

  /**
   * @returns Conections
   */
  SendMessage(data): Observable<any> {
    var url = this.URL + "sandra_send-message";
    return this.http.post<any>(url, data, this.httpOptions);
  }

  /**
   * Monitoreo O(1) de disponibilidad, saturación de canales y rendimiento WebSocket
   */
  GetWsHealthStatus(detalleShards: boolean = false): Observable<any> {
    const query = detalleShards ? "?detalle=shards" : "";
    const url = this.URL + "sandra_ws/status" + query;
    return this.http.get<any>(url, this.httpOptions);
  }

  /**
   * Difusión de campaña masiva concurrente por todos los canales (o filtrada por grupos/usuarios)
   */
  BroadcastWsCampaign(payload: {
    type?: string;
    title?: string;
    message: any;
    groups?: string[];
    users?: string[];
    persist_offline?: boolean;
  }): Observable<any> {
    const url = this.URL + "sandra_ws/campaign";
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  ListCertificates(includeKeys: boolean = false): Observable<any> {
    var url = this.URL + "certificate/list";
    return this.http.post<any>(
      url,
      { include_keys: includeKeys },
      this.httpOptions,
    );
  }

  DownloadCertificate(path: string, format?: string): Observable<Blob> {
    var url = this.URL + "certificate/download";
    var body: any = { path: path };
    if (format) body.format = format;
    const opts = {
      ...getHttpOptions(false),
      responseType: "blob" as "json",
    };
    return this.http.post<any>(url, body, opts);
  }

  /**
   * Genera las cabeceras de integridad HMAC-SHA256 (Web-Api-Key, X-Timestamp, X-Signature)
   * compatibles con ValidarIntegridad(bodyBytes, ts, firma, key) en Sandra Core Go.
   * Útil para llamadas fuera de HttpClient (XMLHttpRequest / fetch / SSE).
   */
  public async getIntegrityHeaders(
    bodyStr: string = "",
  ): Promise<Record<string, string>> {
    const ts = Date.now().toString();
    const signature = await this.sha256.hmac(bodyStr + ts, this.hash);
    return {
      "Web-Api-Key": this.hash,
      "X-Timestamp": ts,
      "X-Signature": signature,
    };
  }

  public async postStream<T>(
    endpoint: string,
    body: unknown,
    onRow: (row: T) => void,
  ): Promise<void> {
    const url = this._resolveUrl(endpoint);
    const serializedBody =
      typeof body === "string" ? body : JSON.stringify(body ?? {});
    const integrityHeaders = await this.getIntegrityHeaders(serializedBody);
    const funcionContexto =
      body && typeof body === "object"
        ? String((body as any).funcion || (body as any).Funcion || "").trim()
        : "";
    console.log(`[ApiService] Iniciando XHR stream para: ${url}`);

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", url, true);
      xhr.setRequestHeader("Content-Type", "application/json");
      const token = sessionStorage.getItem("token") || "";
      if (token) {
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      }
      xhr.setRequestHeader("Web-Api-Key", integrityHeaders["Web-Api-Key"]);
      xhr.setRequestHeader("X-Timestamp", integrityHeaders["X-Timestamp"]);
      xhr.setRequestHeader("X-Signature", integrityHeaders["X-Signature"]);

      let lastIndex = 0;
      let rowCount = 0;

      xhr.onprogress = () => {
        const currentResponse = xhr.responseText;
        const newContent = currentResponse.substring(lastIndex);
        const lines = newContent.split("\n");

        // El último elemento se guarda si no termina en newline (o se procesará al final)
        if (newContent.endsWith("\n")) {
          lastIndex = currentResponse.length;
        } else {
          lastIndex = currentResponse.lastIndexOf("\n") + 1;
        }

        for (const line of lines) {
          const trimmedLine = line.trim();
          if (trimmedLine) {
            try {
              const row = JSON.parse(trimmedLine) as T;
              if (this.evaluarRespuestaGlobal(row, funcionContexto)) {
                continue;
              }
              rowCount++;
              onRow(row);
            } catch (e) {
              // Puede ser un fragmento parcial si el split no fue exacto, lo ignoramos hasta que esté completo
            }
          }
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          // Procesar remanente final si la última línea no terminó en '\n'
          const tail = xhr.responseText.substring(lastIndex).trim();
          if (tail) {
            try {
              const row = JSON.parse(tail) as T;
              if (!this.evaluarRespuestaGlobal(row, funcionContexto)) {
                rowCount++;
                onRow(row);
              }
            } catch {
              // ignorar
            }
          }
          console.log(
            `[ApiService] XHR Stream finalizado. Total filas: ${rowCount}`,
          );
          resolve();
        } else {
          this.evaluarRespuestaGlobal(xhr.responseText, funcionContexto);
          reject(new Error(`HTTP Error ${xhr.status}: ${xhr.statusText || xhr.responseText}`));
        }
      };

      xhr.onerror = () => {
        reject(new Error("Network Error during XHR stream."));
      };

      xhr.send(serializedBody);
    });
  }

  /**
   * Construye la URL completa manejando slashes y dominios
   */
  private _resolveUrl(endpoint: string): string {
    if (/^https?:\/\//.test(endpoint)) return endpoint;

    // Asegurar que la URL base termine en /
    const baseUrl = this._url.endsWith("/") ? this._url : `${this._url}/`;
    // Limpiar el endpoint de slash inicial
    const cleanEndpoint = endpoint.startsWith("/")
      ? endpoint.substring(1)
      : endpoint;

    let url = baseUrl + cleanEndpoint;

    // Regla: si el endpoint inicia con 'crud' o 'fnx' y NO contiene ya el hash, lo anexamos.
    // Se asume que estos endpoints requieren la firma del hash.
    if (
      cleanEndpoint.startsWith("crud") &&
      !cleanEndpoint.includes(environment.publicAppId)
    ) {
      url += ":" + environment.publicAppId;
    }

    return url;
  }

  /**
   * Lista las herramientas disponibles en ./bin de Sandra (recognition/tools)
   */
  GetRecognitionTools(params?: {
    activo?: boolean;
    q?: string;
  }): Observable<any> {
    const query: string[] = [];
    if (params?.activo) {
      query.push("activo=true");
    }
    if (params?.q && params.q.trim()) {
      query.push(`q=${encodeURIComponent(params.q.trim())}`);
    }
    const qs = query.length > 0 ? `?${query.join("&")}` : "";
    const url = `${this._resolveUrl("recognition/tools")}${qs}`;
    return this.http.get<any>(url, this.httpOptions);
  }

  /**
   * Obtiene el detalle en vivo y uso de una herramienta específica en ./bin
   */
  GetRecognitionToolDetail(nombre: string): Observable<any> {
    const url = this._resolveUrl(
      `recognition/tools/${encodeURIComponent(nombre)}`,
    );
    return this.http.get<any>(url, this.httpOptions);
  }

  /**
   * Analiza invocaciones, tiempos y usuarios de una herramienta (o "all")
   */
  GetRecognitionToolUsage(
    nombre: string = "all",
    limite: number = 50,
  ): Observable<any> {
    const url = `${this._resolveUrl(`recognition/tools/${encodeURIComponent(nombre)}/usage`)}?limite=${limite}`;
    return this.http.get<any>(url, this.httpOptions);
  }

  /**
   * Detiene de forma segura un PID perteneciente a un binario de ./bin
   * Endpoint Go: POST/DELETE recognition/tools/{nombre}/kill/{pid}
   */
  KillRecognitionToolPid(
    nombre: string,
    pid: number,
    options?: { forzar?: boolean; senal?: "SIGTERM" | "SIGKILL" },
  ): Observable<any> {
    const url = this._resolveUrl(
      `recognition/tools/${encodeURIComponent(nombre)}/kill/${encodeURIComponent(String(pid))}`,
    );
    const forzar = Boolean(options?.forzar || options?.senal === "SIGKILL");
    const body = {
      forzar,
      senal: forzar ? "SIGKILL" : (options?.senal || "SIGTERM"),
    };
    return this.http.post<any>(url, body, this.httpOptions);
  }

  // =========================================================================
  // CrontabService Endpoints (GET/POST/DELETE /v1/api/crontab/*)
  // =========================================================================

  /**
   * Lista tareas programadas de Crontab con su estado en vivo y virtual_pid
   * GET /v1/api/crontab/tareas?estatus=all|activas|inactivas
   */
  GetCrontabTareas(
    estatus: "all" | "activas" | "inactivas" = "all",
  ): Observable<any> {
    const url = `${this._resolveUrl("crontab/tareas")}?estatus=${encodeURIComponent(estatus)}`;
    return this.http.get<any>(url, this.httpOptions);
  }

  /**
   * Obtiene el detalle de una tarea Crontab por virtual_pid, pid o funcion
   * GET /v1/api/crontab/tareas/{id}
   */
  GetCrontabTareaDetalle(id: string | number): Observable<any> {
    const url = this._resolveUrl(
      `crontab/tareas/${encodeURIComponent(String(id))}`,
    );
    return this.http.get<any>(url, this.httpOptions);
  }

  /**
   * Activa en caliente una tarea programada de Crontab
   * POST /v1/api/crontab/tareas/{id}/activar
   */
  ActivarCrontabTarea(id: string | number): Observable<any> {
    const url = this._resolveUrl(
      `crontab/tareas/${encodeURIComponent(String(id))}/activar`,
    );
    return this.http.post<any>(url, {}, this.httpOptions);
  }

  /**
   * Desactiva en caliente una tarea programada de Crontab
   * POST /v1/api/crontab/tareas/{id}/desactivar
   */
  DesactivarCrontabTarea(id: string | number): Observable<any> {
    const url = this._resolveUrl(
      `crontab/tareas/${encodeURIComponent(String(id))}/desactivar`,
    );
    return this.http.post<any>(url, {}, this.httpOptions);
  }

  /**
   * Ejecuta inmediatamente bajo demanda una tarea de Crontab
   * POST /v1/api/crontab/tareas/{id}/ejecutar
   */
  EjecutarCrontabTarea(id: string | number): Observable<any> {
    const url = this._resolveUrl(
      `crontab/tareas/${encodeURIComponent(String(id))}/ejecutar`,
    );
    return this.http.post<any>(url, {}, this.httpOptions);
  }

  /**
   * Recarga desde MongoDB las tareas de Crontab y resincroniza el monitor
   * POST /v1/api/crontab/recargar
   */
  RecargarCrontab(): Observable<any> {
    const url = this._resolveUrl("crontab/recargar");
    return this.http.post<any>(url, {}, this.httpOptions);
  }

  // =========================================================================
  // LogService Endpoints (GET/DELETE/POST /v1/api/log/*)
  // =========================================================================

  /**
   * Lista los archivos .log y respaldos comprimidos + configuración de límites y rotación
   * Endpoint Go: GET /v1/api/log
   */
  GetLogsList(): Observable<LogsListResponse> {
    const url = this._resolveUrl("log");
    return this.http.get<LogsListResponse>(url, this.httpOptions);
  }

  /**
   * Descarga de forma segura un .log o respaldo comprimido (.gz, .zip, .tar.gz)
   * Endpoint Go: GET /v1/api/log/download/{file}
   */
  DownloadLogFile(fileName: string): Observable<Blob> {
    const url = this._resolveUrl(`log/download/${encodeURIComponent(fileName)}`);
    const opts = {
      ...getHttpOptions(false),
      responseType: "blob" as "json",
    };
    return this.http.get<any>(url, opts);
  }

  /**
   * Ejecuta mantenimiento sobre logs: compress, clean, rotate_auto
   * Endpoint Go: POST /v1/api/log/maintenance
   */
  LogsMaintenance(payload: LogsMaintenanceRequest): Observable<LogsMaintenanceResponse> {
    const url = this._resolveUrl("log/maintenance");
    return this.http.post<LogsMaintenanceResponse>(url, payload, this.httpOptions);
  }

  /**
   * Elimina un respaldo comprimido o trunca un archivo .log puntual
   * Endpoint Go: DELETE /v1/api/log/{file}
   */
  DeleteLogFile(fileName: string): Observable<any> {
    const url = this._resolveUrl(`log/${encodeURIComponent(fileName)}`);
    return this.http.delete<any>(url, this.httpOptions);
  }

  /**
   * Elimina o trunca varios archivos de log / respaldos en lote
   * Endpoint Go: DELETE /v1/api/log
   */
  DeleteLogsBatch(payload: LogsDeleteRequest): Observable<any> {
    const url = this._resolveUrl("log");
    return this.http.delete<any>(url, {
      ...this.httpOptions,
      body: payload,
    });
  }

  /**
   * Streaming NDJSON chunked de un archivo .log con soporte para tail (lines), filter y follow en vivo.
   * Endpoint Go: GET /v1/api/log/stream/{file}?lines=N&follow=true|false&filter=...
   * Retorna un AbortController para detener la conexión limpiamente en cualquier momento.
   */
  StreamLogFile(
    fileName: string,
    options: { lines?: number; follow?: boolean; filter?: string },
    callbacks: {
      onRow: (row: LogStreamRow) => void;
      onOpen?: () => void;
      onComplete?: () => void;
      onError?: (err: Error) => void;
    },
  ): AbortController {
    const controller = new AbortController();
    const params: string[] = [];
    if (options.lines !== undefined && options.lines !== null) {
      params.push(`lines=${encodeURIComponent(String(options.lines))}`);
    }
    if (options.follow) {
      params.push("follow=true");
    }
    if (options.filter && options.filter.trim()) {
      params.push(`filter=${encodeURIComponent(options.filter.trim())}`);
    }
    const qs = params.length > 0 ? `?${params.join("&")}` : "";
    const url = `${this._resolveUrl(`log/stream/${encodeURIComponent(fileName)}`)}${qs}`;
    const token = sessionStorage.getItem("token") || "";

    (async () => {
      try {
        const ts = Date.now().toString();
        const sig = await this.sha256.hmac(ts, this.hash);
        const response = await fetch(url, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "application/x-ndjson",
            "Web-Api-Key": this.hash,
            "X-Timestamp": ts,
            "X-Signature": sig,
          },
          signal: controller.signal,
        });

        if (!response.ok) {
          const errText = await response.text().catch(() => response.statusText);
          throw new Error(errText || `HTTP ${response.status}`);
        }

        callbacks.onOpen?.();

        if (!response.body) {
          const fullText = await response.text();
          for (const rawLine of fullText.split("\n")) {
            const trimmed = rawLine.trim();
            if (!trimmed) continue;
            try {
              callbacks.onRow(JSON.parse(trimmed) as LogStreamRow);
            } catch {
              // ignorar fragmentos inválidos
            }
          }
          callbacks.onComplete?.();
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder("utf-8");
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n");
          buffer = parts.pop() || "";
          for (const part of parts) {
            const trimmed = part.trim();
            if (!trimmed) continue;
            try {
              callbacks.onRow(JSON.parse(trimmed) as LogStreamRow);
            } catch {
              // ignorar líneas parciales
            }
          }
        }

        if (buffer.trim()) {
          try {
            callbacks.onRow(JSON.parse(buffer.trim()) as LogStreamRow);
          } catch {
            // ignorar
          }
        }
        callbacks.onComplete?.();
      } catch (err: any) {
        if (err?.name === "AbortError" || controller.signal.aborted) {
          return;
        }
        callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    })();

    return controller;
  }

  // =========================================================================
  // AppToken Endpoints (POST/GET/DELETE /v1/api/apptoken/*)
  // =========================================================================

  /**
   * Genera un JWT por aplicación/sistema compatible con ValidarToken()
   * Endpoint Go: POST /v1/api/apptoken/crear
   */
  CrearTokenAplicacion(payload: AppTokenRequest): Observable<any> {
    const url = this._resolveUrl("apptoken/crear");
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  /**
   * Lista los tokens .sdr registrados en el servidor (sin exponer el JWT)
   * Endpoint Go: GET /v1/api/apptoken/listar
   */
  ListarTokensAplicacion(): Observable<AppTokenRecord[]> {
    const url = this._resolveUrl("apptoken/listar");
    return this.http.get<AppTokenRecord[]>(url, this.httpOptions);
  }

  /**
   * Revoca y elimina un token de aplicación por login y sistema
   * Endpoint Go: DELETE /v1/api/apptoken/{login}/{sistema}
   */
  RevocarTokenAplicacion(login: string, sistema: string): Observable<any> {
    const url = this._resolveUrl(
      `apptoken/${encodeURIComponent(login)}/${encodeURIComponent(sistema)}`,
    );
    return this.http.delete<any>(url, this.httpOptions);
  }

  // =========================================================================
  // API Cache Monitor Endpoints (GET/DELETE /v1/api/cache/apis)
  // =========================================================================

  /**
   * Lista todas las definiciones de apicore y sys-version actualmente en RAM
   * Endpoint Go: GET /v1/api/cache/apis
   */
  ListarCacheAPIs(): Observable<APICacheListResponse> {
    const url = this._resolveUrl("cache/apis");
    return this.http.get<APICacheListResponse>(url, this.httpOptions);
  }

  /**
   * Invalida una API específica (nombre o nombre@version) o purga toda la caché RAM
   * Endpoint Go: DELETE /v1/api/cache/apis o DELETE /v1/api/cache/apis/{funcion}
   */
  LimpiarCacheAPIs(funcion?: string): Observable<any> {
    const fn = String(funcion || "").trim();
    const endpoint = fn
      ? `cache/apis/${encodeURIComponent(fn)}`
      : "cache/apis";
    const url = this._resolveUrl(endpoint);
    return this.http.delete<any>(url, this.httpOptions);
  }

  // =========================================================================
  // GitApp Endpoints (POST/GET /v1/api/git/*)
  // =========================================================================

  /**
   * Clona un repositorio en ./file/<proyecto> y crea el symlink en ./public_web/www/{alias}
   * Endpoint Go: POST /v1/api/git/clone-app
   */
  GitCloneApp(payload: GitCloneAppRequest): Observable<any> {
    const url = this._resolveUrl("git/clone-app");
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  /**
   * Actualiza una o varias ramas (checkout + pull origin <rama>) en ./file/<proyecto>
   * Endpoint Go: POST /v1/api/git/pull-app
   */
  GitPullApp(payload: GitPullAppRequest): Observable<any> {
    const url = this._resolveUrl("git/pull-app");
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  /**
   * Fusiona rama_origen en rama_destino con rollback automático ante conflictos
   * Endpoint Go: POST /v1/api/git/merge-app
   */
  GitMergeApp(payload: GitMergeAppRequest): Observable<any> {
    const url = this._resolveUrl("git/merge-app");
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  /**
   * Devuelve el historial paginado `git log` de un proyecto en ./file/<proyecto>
   * Endpoint Go: GET /v1/api/git/log-app/{proyecto}
   */
  GitLogApp(
    proyecto: string,
    params?: { rama?: string; limit?: number; offset?: number; paquete?: string },
  ): Observable<GitLogAppResponse> {
    const query: string[] = [];
    if (params?.rama && params.rama.trim()) {
      query.push(`rama=${encodeURIComponent(params.rama.trim())}`);
    }
    if (params?.paquete && params.paquete.trim()) {
      query.push(`paquete=${encodeURIComponent(params.paquete.trim())}`);
    }
    if (params?.limit && params.limit > 0) {
      query.push(`limit=${params.limit}`);
    }
    if (params?.offset && params.offset > 0) {
      query.push(`offset=${params.offset}`);
    }
    const qs = query.length > 0 ? `?${query.join("&")}` : "";
    const url = `${this._resolveUrl(`git/log-app/${encodeURIComponent(proyecto)}`)}${qs}`;
    return this.http.get<GitLogAppResponse>(url, this.httpOptions);
  }

  /**
   * Devuelve el inventario de proyectos en ./file/, espacio en disco y symlinks web
   * Endpoint Go: GET /v1/api/git/apps
   */
  GitListApps(): Observable<AppsDiskSummary> {
    const url = this._resolveUrl("git/apps");
    return this.http.get<AppsDiskSummary>(url, this.httpOptions);
  }

  /**
   * Lista las conexiones activas registradas con métricas del pool, ping y detalle del motor.
   * Endpoint Go: GET /v1/api/conexiones/activas
   */
  ListarConexionesActivas(params?: {
    id?: string;
    ping?: boolean;
    detalle?: boolean;
  }): Observable<ConexionesActivasResponse> {
    const query: string[] = [];
    if (params?.id && params.id.trim()) {
      query.push(`id=${encodeURIComponent(params.id.trim())}`);
    }
    if (params?.ping) {
      query.push("ping=true");
    }
    if (params?.detalle) {
      query.push("detalle=true");
    }
    const qs = query.length > 0 ? `?${query.join("&")}` : "";
    const url = `${this._resolveUrl("conexiones/activas")}${qs}`;
    return this.http.get<ConexionesActivasResponse>(url, this.httpOptions);
  }

  /**
   * Exporta una colección MongoDB (apicore, sys-function, etc.) con telemetría WS
   * Endpoint Go: POST /v1/api/db/mongo/export
   */
  ExecPipeMongoExport(payload: SolicitudMongoExport): Observable<any> {
    const url = this._resolveUrl("db/mongo/export");
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  /**
   * Importa un archivo (.zip, .json o .csv) en una colección MongoDB con telemetría WS
   * Endpoint Go: POST /v1/api/db/mongo/import
   */
  ExecPipeMongoImport(payload: SolicitudMongoImport): Observable<any> {
    const url = this._resolveUrl("db/mongo/import");
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  /**
   * Lista y filtra los exports generados (mongoexport) en system.BackupDir
   * Endpoint Go: GET /v1/api/db/mongo/exports
   */
  ExecPipeMongoExportsList(params?: {
    q?: string;
    buscar?: string;
    coleccion?: string;
    formato?: "json" | "csv" | "";
    driver?: string;
    tipo?: "export" | "dump" | "mongo" | "mysql" | "postgres" | "todos";
    desde?: string;
    hasta?: string;
    limite?: number;
  }): Observable<{
    directorio?: string;
    total?: number;
    filtros?: Record<string, any>;
    procesos?: ProcesoBackupInfo[];
    descargas?: ArchivoBackupInfo[];
  }> {
    const query: string[] = [];
    if (params?.q && params.q.trim()) query.push(`q=${encodeURIComponent(params.q.trim())}`);
    if (params?.buscar && params.buscar.trim()) query.push(`buscar=${encodeURIComponent(params.buscar.trim())}`);
    if (params?.coleccion && params.coleccion.trim()) query.push(`coleccion=${encodeURIComponent(params.coleccion.trim())}`);
    if (params?.formato && params.formato.trim()) query.push(`formato=${encodeURIComponent(params.formato.trim())}`);
    if (params?.driver && params.driver.trim()) query.push(`driver=${encodeURIComponent(params.driver.trim())}`);
    if (params?.tipo && params.tipo.trim()) query.push(`tipo=${encodeURIComponent(params.tipo.trim())}`);
    if (params?.desde && params.desde.trim()) query.push(`desde=${encodeURIComponent(params.desde.trim())}`);
    if (params?.hasta && params.hasta.trim()) query.push(`hasta=${encodeURIComponent(params.hasta.trim())}`);
    if (params?.limite && params.limite > 0) query.push(`limite=${params.limite}`);
    const qs = query.length > 0 ? `?${query.join("&")}` : "";
    const url = `${this._resolveUrl("db/mongo/exports")}${qs}`;
    return this.http.get<any>(url, this.httpOptions);
  }

  // =========================================================================
  // Módulo Forense & WAF en Caliente (./forensic/*)
  // =========================================================================

  /**
   * Lista los archivos en ./forensic/ con peso, muestreo, categoría y estado WAF
   * Endpoint Go: GET /v1/api/forensic/files
   */
  ForensicList(params?: {
    q?: string;
    tipo?: string;
    extension?: string;
    muestra?: number;
  }): Observable<ForensicListResponse> {
    const query: string[] = [];
    if (params?.q && params.q.trim()) query.push(`q=${encodeURIComponent(params.q.trim())}`);
    if (params?.tipo && params.tipo.trim()) query.push(`tipo=${encodeURIComponent(params.tipo.trim())}`);
    if (params?.extension && params.extension.trim()) query.push(`extension=${encodeURIComponent(params.extension.trim())}`);
    if (params?.muestra !== undefined && params.muestra >= 0) query.push(`muestra=${params.muestra}`);
    const qs = query.length > 0 ? `?${query.join("&")}` : "";
    const url = `${this._resolveUrl("forensic/files")}${qs}`;
    return this.http.get<ForensicListResponse>(url, this.httpOptions);
  }

  /**
   * Lee y analiza un archivo específico de ./forensic/{archivo}
   * Endpoint Go: GET /v1/api/forensic/files/{archivo}
   */
  ForensicRead(
    archivo: string,
    params?: {
      q?: string;
      tipo_regla?: string;
      muestra?: number;
      offset?: number;
    },
  ): Observable<ForensicReadResponse> {
    const query: string[] = [];
    if (params?.q && params.q.trim()) query.push(`q=${encodeURIComponent(params.q.trim())}`);
    if (params?.tipo_regla && params.tipo_regla.trim()) query.push(`tipo_regla=${encodeURIComponent(params.tipo_regla.trim())}`);
    if (params?.muestra !== undefined && params.muestra > 0) query.push(`muestra=${params.muestra}`);
    if (params?.offset !== undefined && params.offset > 0) query.push(`offset=${params.offset}`);
    const qs = query.length > 0 ? `?${query.join("&")}` : "";
    const url = `${this._resolveUrl(`forensic/files/${encodeURIComponent(archivo)}`)}${qs}`;
    return this.http.get<ForensicReadResponse>(url, this.httpOptions);
  }

  /**
   * Crea o edita en caliente un archivo de ./forensic/{archivo} (con evaluación y reload)
   * Endpoint Go: PUT /v1/api/forensic/files/{archivo}
   */
  ForensicEdit(
    archivo: string,
    payload: ForensicEditRequest,
  ): Observable<ForensicMutationResponse> {
    const url = this._resolveUrl(`forensic/files/${encodeURIComponent(archivo)}`);
    return this.http.put<ForensicMutationResponse>(url, payload, this.httpOptions);
  }

  /**
   * Elimina un archivo forense (cors_whitelist.json y csp_policies.json están protegidos)
   * Endpoint Go: DELETE /v1/api/forensic/files/{archivo}
   */
  ForensicDeleteFile(archivo: string): Observable<ForensicMutationResponse> {
    const url = this._resolveUrl(`forensic/files/${encodeURIComponent(archivo)}`);
    return this.http.delete<ForensicMutationResponse>(url, this.httpOptions);
  }

  /**
   * Agrega uno o varios elementos (reglas WAF, orígenes CORS, proyectos CSP) en caliente
   * Endpoint Go: POST /v1/api/forensic/files/{archivo}/items
   */
  ForensicAddItem(
    archivo: string,
    payload: ForensicAddItemRequest,
  ): Observable<ForensicMutationResponse> {
    const url = this._resolveUrl(`forensic/files/${encodeURIComponent(archivo)}/items`);
    return this.http.post<ForensicMutationResponse>(url, payload, this.httpOptions);
  }

  /**
   * Elimina uno o varios elementos de un archivo forense en caliente
   * Endpoint Go: DELETE /v1/api/forensic/files/{archivo}/items
   */
  ForensicDeleteItem(
    archivo: string,
    payload: ForensicDeleteItemRequest,
  ): Observable<ForensicMutationResponse> {
    const url = this._resolveUrl(`forensic/files/${encodeURIComponent(archivo)}/items`);
    return this.http.delete<ForensicMutationResponse>(url, {
      ...this.httpOptions,
      body: payload,
    });
  }

  /**
   * Fuerza la recarga en caliente de todas las reglas WAF y políticas CORS/CSP
   * Endpoint Go: POST /v1/api/forensic/reload
   */
  ForensicReload(): Observable<ForensicMutationResponse> {
    const url = this._resolveUrl("forensic/reload");
    return this.http.post<ForensicMutationResponse>(url, {}, this.httpOptions);
  }

  // =========================================================================
  // Módulo Diagnóstico de Red, Comandos y Salud del Servidor
  // =========================================================================

  /**
   * Estado en caliente del sistema operativo, disco, RAM, carpetas Sandra y runtime Go
   * Endpoint Go: GET /v1/api/diagnostico/sistema?incluir_carpetas=true
   */
  DiagnosticoSistema(incluirCarpetas: boolean = true): Observable<DiagnosticoSistemaResponse> {
    const url = `${this._resolveUrl("diagnostico/sistema")}?incluir_carpetas=${incluirCarpetas ? "true" : "false"}`;
    return this.http.get<DiagnosticoSistemaResponse>(url, this.httpOptions);
  }

  /**
   * Evalúa los comandos requeridos por Sandra (mongodump, zip, git, openssl, etc.)
   * Endpoint Go: GET /v1/api/diagnostico/comandos | POST /v1/api/diagnostico/comandos/escanear
   */
  DiagnosticoComandos(payload?: {
    id?: string;
    async?: boolean;
    extra_comandos?: string[];
  }): Observable<DiagnosticoComandosResponse> {
    if (payload && (payload.extra_comandos?.length || payload.id || payload.async)) {
      const url = this._resolveUrl("diagnostico/comandos/escanear");
      return this.http.post<DiagnosticoComandosResponse>(url, payload, this.httpOptions);
    }
    const url = this._resolveUrl("diagnostico/comandos");
    return this.http.get<DiagnosticoComandosResponse>(url, this.httpOptions);
  }

  /**
   * Escanea concurrentemente IPs / hostnames / rangos CIDR y puertos TCP
   * Endpoint Go: POST /v1/api/diagnostico/red/escanear
   */
  DiagnosticoEscanearRed(payload: {
    id?: string;
    ips: string[];
    puertos?: number[];
    timeout_ms?: number;
    concurrencia?: number;
    resolver_dns?: boolean;
  }): Observable<DiagnosticoRedScanResponse> {
    const url = this._resolveUrl("diagnostico/red/escanear");
    return this.http.post<DiagnosticoRedScanResponse>(url, payload, this.httpOptions);
  }

  /**
   * Verifica una o varias URLs midiendo DNS, TCP, TLS, TTFB y vigencia del certificado
   * Endpoint Go: POST /v1/api/diagnostico/red/url
   */
  DiagnosticoVerificarURL(payload: {
    url?: string;
    urls?: string[];
    metodo?: "GET" | "HEAD";
    timeout_ms?: number;
    seguir_redirecciones?: boolean;
  }): Observable<any> {
    const url = this._resolveUrl("diagnostico/red/url");
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  /**
   * Descarga controlada (1..50 MB) para medir velocidad cliente <-> Sandra
   * Endpoint Go: GET /v1/api/diagnostico/red/velocidad/download?mb=5
   */
  DiagnosticoVelocidadDownload(mb: number = 5): Observable<Blob> {
    const clamped = Math.max(1, Math.min(50, Math.round(mb)));
    const url = `${this._resolveUrl("diagnostico/red/velocidad/download")}?mb=${clamped}`;
    return this.http.get(url, {
      ...this.httpOptions,
      responseType: "blob",
    });
  }

  /**
   * Subida controlada en streaming para medir Mbps cliente -> Sandra
   * Endpoint Go: POST /v1/api/diagnostico/red/velocidad/upload
   */
  DiagnosticoVelocidadUpload(payload: Blob | Uint8Array): Observable<{
    bytes_recibidos: number;
    tamano_humano: string;
    duracion_ms: number;
    upload_mbps: number;
    upload_mb_s: number;
  }> {
    const url = this._resolveUrl("diagnostico/red/velocidad/upload");
    return this.http.post<any>(url, payload, getHttpOptions(false));
  }

  /**
   * Mide velocidad desde el servidor Sandra hacia URLs destino
   * Endpoint Go: POST /v1/api/diagnostico/red/velocidad
   */
  DiagnosticoVelocidadRed(payload: {
    download_url?: string;
    upload_url?: string;
    upload_mb?: number;
    max_download_mb?: number;
    timeout_seg?: number;
  }): Observable<any> {
    const url = this._resolveUrl("diagnostico/red/velocidad");
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  // =========================================================================
  // Módulo IBS Monitor AS400 (Telemetría, Control y CRUD ./rules_ibs/*)
  // =========================================================================

  /**
   * Consulta si el monitor IBS está encendido o apagado en caliente
   * Endpoint Go: GET /v1/api/ibs/estado
   */
  IBSEstado(): Observable<IBSEstadoResponse> {
    const url = this._resolveUrl("ibs/estado");
    return this.http.get<IBSEstadoResponse>(url, this.httpOptions);
  }

  /**
   * Activa o desactiva el monitor IBS en caliente bajo demanda (con persistencia opcional de auto_start)
   * Endpoint Go: POST /v1/api/ibs/estado
   */
  IBSToggle(activo?: boolean, persistir: boolean = false): Observable<IBSToggleResponse> {
    const url = this._resolveUrl("ibs/estado");
    const body: { activo?: boolean; persistir: boolean } = { persistir };
    if (activo !== undefined) {
      body.activo = activo;
    }
    return this.http.post<IBSToggleResponse>(url, body, this.httpOptions);
  }

  /**
   * Snapshot JSON de todos los semáforos IBS
   * Endpoint Go: GET /v1/api/ibs/health
   */
  IBSHealth(): Observable<IBSHealthSnapshot> {
    const url = this._resolveUrl("ibs/health");
    return this.http.get<IBSHealthSnapshot>(url, this.httpOptions);
  }

  /**
   * URL del canal SSE en tiempo real para el NOC IBS
   * Endpoint Go: GET /v1/api/ibs/stream
   */
  IBSStreamUrl(): string {
    return this._resolveUrl("ibs/stream");
  }

  /**
   * URL del panel NOC embebido servido por Sandra
   * Endpoint Go: GET /v1/api/ibs/noc
   */
  IBSNocUrl(): string {
    return this._resolveUrl("ibs/noc");
  }

  /**
   * Reconoce y silencia la alerta sonora activa de un servicio IBS
   * Endpoint Go: POST /v1/api/ibs/ack/{service}
   */
  IBSAck(service: string): Observable<any> {
    const url = this._resolveUrl(`ibs/ack/${encodeURIComponent(service)}`);
    return this.http.post<any>(url, {}, this.httpOptions);
  }

  /**
   * Dispara una sonda inmediata L4/L7 bajo demanda para un servicio IBS
   * Endpoint Go: POST /v1/api/ibs/probe/{service}
   */
  IBSProbe(service: string): Observable<IBSServiceHealth> {
    const url = this._resolveUrl(`ibs/probe/${encodeURIComponent(service)}`);
    return this.http.post<IBSServiceHealth>(url, {}, this.httpOptions);
  }

  /**
   * Inicia el motor de monitoreo pasivo IBS 24/7 en caliente
   * Endpoint Go: POST /v1/api/ibs/start
   */
  IBSStart(): Observable<IBSMutationResponse> {
    const url = this._resolveUrl("ibs/start");
    return this.http.post<IBSMutationResponse>(url, {}, this.httpOptions);
  }

  /**
   * Detiene el motor de monitoreo pasivo IBS
   * Endpoint Go: POST /v1/api/ibs/stop
   */
  IBSStop(): Observable<IBSMutationResponse> {
    const url = this._resolveUrl("ibs/stop");
    return this.http.post<IBSMutationResponse>(url, {}, this.httpOptions);
  }

  /**
   * Recarga en caliente ./rules_ibs/*.json sin reiniciar Sandra
   * Endpoint Go: POST /v1/api/ibs/reload
   */
  IBSReload(): Observable<IBSMutationResponse> {
    const url = this._resolveUrl("ibs/reload");
    return this.http.post<IBSMutationResponse>(url, {}, this.httpOptions);
  }

  /**
   * Lista y filtra los archivos JSON de ./rules_ibs/
   * Endpoint Go: GET /v1/api/ibs/rules?q=&muestra=
   */
  IBSRulesList(q?: string, muestra: number = 10): Observable<IBSRulesListResponse> {
    const params: string[] = [];
    if (q && q.trim()) params.push(`q=${encodeURIComponent(q.trim())}`);
    if (muestra >= 0) params.push(`muestra=${muestra}`);
    const query = params.length ? `?${params.join("&")}` : "";
    const url = `${this._resolveUrl("ibs/rules")}${query}`;
    return this.http.get<IBSRulesListResponse>(url, this.httpOptions);
  }

  /**
   * Lee un archivo de ./rules_ibs/{archivo} con filtrado opcional
   * Endpoint Go: GET /v1/api/ibs/rules/{archivo}
   */
  IBSRulesRead(
    archivo: string,
    q?: string,
    tag?: string,
    muestra?: number,
  ): Observable<IBSRuleReadResponse> {
    const params: string[] = [];
    if (q && q.trim()) params.push(`q=${encodeURIComponent(q.trim())}`);
    if (tag && tag.trim()) params.push(`tag=${encodeURIComponent(tag.trim())}`);
    if (muestra && muestra > 0) params.push(`muestra=${muestra}`);
    const query = params.length ? `?${params.join("&")}` : "";
    const url = `${this._resolveUrl(`ibs/rules/${encodeURIComponent(archivo)}`)}${query}`;
    return this.http.get<IBSRuleReadResponse>(url, this.httpOptions);
  }

  /**
   * Edita o crea un archivo JSON en ./rules_ibs/{archivo} con recarga atómica en caliente
   * Endpoint Go: PUT /v1/api/ibs/rules/{archivo}
   */
  IBSRulesEdit(
    archivo: string,
    payload: { contenido: string } | IBSConfig,
  ): Observable<IBSMutationResponse> {
    const url = this._resolveUrl(`ibs/rules/${encodeURIComponent(archivo)}`);
    return this.http.put<IBSMutationResponse>(url, payload, this.httpOptions);
  }

  /**
   * Elimina un archivo personalizado de ./rules_ibs/{archivo} (targets.json está protegido)
   * Endpoint Go: DELETE /v1/api/ibs/rules/{archivo}
   */
  IBSRulesDeleteFile(archivo: string): Observable<IBSMutationResponse> {
    const url = this._resolveUrl(`ibs/rules/${encodeURIComponent(archivo)}`);
    return this.http.delete<IBSMutationResponse>(url, this.httpOptions);
  }

  /**
   * Agrega o actualiza uno o varios targets IBS en caliente
   * Endpoint Go: POST /v1/api/ibs/rules/{archivo}/targets
   */
  IBSRulesAddTarget(
    archivo: string,
    payload: { target?: IBSTargetConfig; targets?: IBSTargetConfig[] } | IBSTargetConfig,
  ): Observable<IBSMutationResponse> {
    const url = this._resolveUrl(`ibs/rules/${encodeURIComponent(archivo)}/targets`);
    return this.http.post<IBSMutationResponse>(url, payload, this.httpOptions);
  }

  /**
   * Elimina uno o varios targets IBS en caliente
   * Endpoint Go: DELETE /v1/api/ibs/rules/{archivo}/targets
   */
  IBSRulesDeleteTarget(
    archivo: string,
    payload: { name?: string; names?: string[] },
  ): Observable<IBSMutationResponse> {
    const url = this._resolveUrl(`ibs/rules/${encodeURIComponent(archivo)}/targets`);
    return this.http.delete<IBSMutationResponse>(url, {
      ...this.httpOptions,
      body: payload,
    });
  }

  /**
   * Consulta pulsos históricos en pulses_raw (SQLite WAL)
   * Endpoint Go: POST /v1/api/ibs/history/pulses
   */
  IBSHistoryPulses(payload: { target?: string; hours?: number; limit?: number } = {}): Observable<any> {
    const url = this._resolveUrl('ibs/history/pulses');
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  /**
   * Consulta transiciones/incidentes históricos (SQLite WAL)
   * Endpoint Go: POST /v1/api/ibs/history/transitions
   */
  IBSHistoryTransitions(payload: { target?: string; days?: number; limit?: number } = {}): Observable<any> {
    const url = this._resolveUrl('ibs/history/transitions');
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  /**
   * Consulta rollups horarios de disponibilidad y latencia SLA (SQLite WAL)
   * Endpoint Go: POST /v1/api/ibs/history/hourly
   */
  IBSHistoryHourly(payload: { target?: string; days?: number } = {}): Observable<any> {
    const url = this._resolveUrl('ibs/history/hourly');
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  /**
   * Purga registros vencidos y ejecuta wal_checkpoint(TRUNCATE)
   * Endpoint Go: POST /v1/api/ibs/history/purge
   */
  IBSHistoryPurge(payload: { raw_days?: number; transitions_days?: number; hourly_days?: number } = {}): Observable<any> {
    const url = this._resolveUrl('ibs/history/purge');
    return this.http.post<any>(url, payload, this.httpOptions);
  }

  /**
   * Genera respaldo consistente en caliente con VACUUM INTO
   * Endpoint Go: POST /v1/api/ibs/history/backup
   */
  IBSHistoryBackup(): Observable<any> {
    const url = this._resolveUrl('ibs/history/backup');
    return this.http.post<any>(url, {}, this.httpOptions);
  }

  // =========================================================================
  // Módulo Configuración sandra.ini (CRUD + Recarga en Caliente)
  // =========================================================================

  /**
   * Lista y filtra todas las secciones de sandra.ini
   * Endpoint Go: GET /v1/api/config/ini?q=&hot_reload=true|false&muestra=5
   */
  ConfigINIList(opts?: { q?: string; hot_reload?: 'true' | 'false' | ''; muestra?: number }): Observable<INIListResponse> {
    const params: string[] = [];
    if (opts?.q) params.push(`q=${encodeURIComponent(opts.q)}`);
    if (opts?.hot_reload === 'true' || opts?.hot_reload === 'false') {
      params.push(`hot_reload=${opts.hot_reload}`);
    }
    if (opts?.muestra !== undefined) params.push(`muestra=${opts.muestra}`);
    const qs = params.length ? `?${params.join('&')}` : '';
    const url = `${this._resolveUrl('config/ini')}${qs}`;
    return this.http.get<INIListResponse>(url, this.httpOptions);
  }

  /**
   * Lee todas las claves de una sección específica de sandra.ini
   * Endpoint Go: GET /v1/api/config/ini/{seccion}?q=
   */
  ConfigINIReadSection(seccion: string, q?: string): Observable<INISectionReadResponse> {
    const qs = q ? `?q=${encodeURIComponent(q)}` : '';
    const url = `${this._resolveUrl(`config/ini/${encodeURIComponent(seccion)}`)}${qs}`;
    return this.http.get<INISectionReadResponse>(url, this.httpOptions);
  }

  /**
   * Actualiza múltiples claves de una sección y aplica recarga en caliente
   * Endpoint Go: PUT /v1/api/config/ini/{seccion}
   */
  ConfigINIUpdateSection(
    seccion: string,
    claves: Record<string, string>,
  ): Observable<INIMutationResponse> {
    const url = this._resolveUrl(`config/ini/${encodeURIComponent(seccion)}`);
    return this.http.put<INIMutationResponse>(url, { claves }, this.httpOptions);
  }

  /**
   * Crea o edita una clave individual en una sección de sandra.ini
   * Endpoint Go: POST /v1/api/config/ini/{seccion}/keys
   */
  ConfigINIUpsertKey(
    seccion: string,
    payload: { clave: string; valor: string; comentario?: string },
  ): Observable<INIMutationResponse> {
    const url = this._resolveUrl(`config/ini/${encodeURIComponent(seccion)}/keys`);
    return this.http.post<INIMutationResponse>(url, payload, this.httpOptions);
  }

  /**
   * Elimina una clave individual de una sección no protegida
   * Endpoint Go: DELETE /v1/api/config/ini/{seccion}/keys/{clave}
   */
  ConfigINIDeleteKey(seccion: string, clave: string): Observable<INIMutationResponse> {
    const url = this._resolveUrl(`config/ini/${encodeURIComponent(seccion)}/keys/${encodeURIComponent(clave)}`);
    return this.http.delete<INIMutationResponse>(url, this.httpOptions);
  }

  /**
   * Recarga en caliente todos los componentes soportados desde sandra.ini
   * Endpoint Go: POST /v1/api/config/ini/reload
   */
  ConfigINIReload(): Observable<INIMutationResponse> {
    const url = this._resolveUrl('config/ini/reload');
    return this.http.post<INIMutationResponse>(url, {}, this.httpOptions);
  }
}

export interface INIKeyInfo {
  clave: string;
  valor: string;
  comentario?: string;
  es_secreto?: boolean;
  definido?: boolean;
  hot_reload: boolean;
  requiere_reinicio: boolean;
}

export interface INISectionSummary {
  seccion: string;
  descripcion?: string;
  total_claves: number;
  hot_reload: boolean;
  requiere_reinicio: boolean;
  muestreo: INIKeyInfo[];
}

export interface INIListResponse {
  archivo: string;
  peso_bytes: number;
  peso_humano: string;
  fecha_modificacion: string;
  total_secciones: number;
  total_claves: number;
  secciones: INISectionSummary[];
}

export interface INISectionReadResponse {
  archivo: string;
  seccion: string;
  descripcion?: string;
  hot_reload: boolean;
  requiere_reinicio: boolean;
  peso_bytes: number;
  fecha_modificacion: string;
  total_claves: number;
  claves: INIKeyInfo[];
}

export interface INIMutationResponse {
  message?: string;
  error?: string;
  seccion?: string;
  clave?: any;
  actualizadas?: string[];
  aplicado_en_caliente?: boolean;
  componentes_recargados?: string[];
  requiere_reinicio?: boolean;
}
