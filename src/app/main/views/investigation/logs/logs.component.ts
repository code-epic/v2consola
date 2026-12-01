import {
  ChangeDetectorRef,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { CoreCommonModule } from '@core/common.module';
import { CoreDirectivesModule } from '@core/directives/directives';
import { CorePipesModule } from '@core/pipes/pipes.module';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
import {
  ApiService,
  LogFileInfo,
  LogsListResponse,
  LogStreamRow,
} from '@services/apicore/api.service';
import { UtilService } from '@services/util/util.service';
import Swal from 'sweetalert2';

export type LogLevel = 'FATAL' | 'ERROR' | 'WARN' | 'INFO' | 'DEBUG' | 'OTHER';
export type TrafficLight = 'green' | 'amber' | 'red';

export interface ParsedLogEntry {
  line: number;
  raw: string;
  level: LogLevel;
  timestamp: string;
  source: string;
  message: string;
  isJson: boolean;
  jsonObj?: Record<string, any>;
}

export interface SreAlertItem {
  severity: TrafficLight;
  title: string;
  detail: string;
  actionLabel?: string;
  actionType?: 'rotate' | 'compress' | 'filter-errors';
  targetFile?: string;
}

@Component({
  selector: 'app-logs',
  templateUrl: './logs.component.html',
  styleUrls: ['./logs.component.scss'],
  encapsulation: ViewEncapsulation.None,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    NgbModule,
    CoreCommonModule,
    CoreDirectivesModule,
    CorePipesModule,
    ContentHeaderComponent,
  ],
})
export class LogsComponent implements OnInit, OnDestroy {
  @ViewChild('logConsoleViewport') logConsoleViewport?: ElementRef<HTMLDivElement>;

  public contentHeader: any;

  // Navegación de pestañas del centro SRE
  public activeTab: 'monitor' | 'inventory' = 'monitor';

  // Metadatos y configuración recibidos de GET /v1/api/log
  public maxLimitLogMB: number = 50;
  public formatLog: 'gz' | 'zip' | 'tar.gz' = 'gz';
  public autoRotateIntervalMin: number = 0;
  public allFiles: LogFileInfo[] = [];
  public isLoadingList: boolean = false;
  public lastRefreshAt: Date | null = null;

  // Selección y filtros de inventario
  public inventoryFilter: 'all' | 'active' | 'backups' | 'alerts' = 'all';
  public inventorySearch: string = '';
  public selectedFileNames = new Set<string>();

  // Opciones de mantenimiento correctivo
  public maintFormat: 'gz' | 'zip' | 'tar.gz' = 'gz';
  public maintTruncate: boolean = true;
  public maintCustomLimitMB: number | null = null;
  public isExecutingMaintenance: boolean = false;

  // Estado del visor NDJSON Streaming
  public activeLogFile: LogFileInfo | null = null;
  public streamEntries: ParsedLogEntry[] = [];
  public selectedEntry: ParsedLogEntry | null = null;
  public isStreaming: boolean = false;
  public isFollowLive: boolean = false;
  public isPaused: boolean = false;
  public autoScroll: boolean = true;
  public wordWrap: boolean = false;
  public streamLinesLimit: number = 200;
  public serverFilter: string = '';
  public clientSearch: string = '';
  public activeLevelFilter: 'ALL' | LogLevel = 'ALL';
  public streamError: string = '';
  public pausedBufferCount: number = 0;
  public streamStartedAt: Date | null = null;

  // Contadores de severidad en el stream activo
  public streamStats = {
    total: 0,
    fatal: 0,
    error: 0,
    warn: 0,
    info: 0,
    debug: 0,
    other: 0,
  };

  private _abortController: AbortController | null = null;
  private _pendingRows: ParsedLogEntry[] = [];
  private _pausedQueue: ParsedLogEntry[] = [];
  private _flushTimer: any = null;
  private readonly MAX_BUFFER_LINES = 5000;

  constructor(
    private apiService: ApiService,
    private utilservice: UtilService,
    private cdr: ChangeDetectorRef,
    private ngZone: NgZone,
  ) {}

  ngOnInit(): void {
    this.contentHeader = {
      headerTitle: 'Centro de Logs SRE',
      actionButton: false,
      breadcrumb: {
        type: '',
        links: [
          { name: 'Principal', isLink: true, link: '/home' },
          { name: 'Auditoría', isLink: false },
          { name: 'Logs & Observabilidad', isLink: false },
        ],
      },
    };

    this.cargarInventarioLogs(true);
  }

  ngOnDestroy(): void {
    this.detenerStream();
    this.detenerFlushTimer();
  }

  // =========================================================================
  // Carga de Inventario y Configuración (GET /v1/api/log)
  // =========================================================================

  public cargarInventarioLogs(autoSelectFirst: boolean = false): void {
    this.isLoadingList = true;
    this.cdr.markForCheck();

    this.apiService.GetLogsList().subscribe({
      next: (res: LogsListResponse) => {
        this.isLoadingList = false;
        this.maxLimitLogMB = Number(res?.max_limit_log_mb || 50);
        const fmt = String(res?.format_log || 'gz').toLowerCase();
        this.formatLog =
          fmt === 'zip' || fmt === 'tar.gz' ? (fmt as 'zip' | 'tar.gz') : 'gz';
        this.maintFormat = this.formatLog;
        this.autoRotateIntervalMin = Number(res?.auto_rotate_interval_min || 0);
        this.allFiles = Array.isArray(res?.archivos) ? res.archivos : [];
        this.lastRefreshAt = new Date();

        // Limpiar selección de archivos que ya no existan
        const validSet = new Set(this.allFiles.map((f) => f.nombre));
        for (const name of Array.from(this.selectedFileNames)) {
          if (!validSet.has(name)) {
            this.selectedFileNames.delete(name);
          }
        }

        // Actualizar referencia del archivo activo si sigue existiendo
        if (this.activeLogFile) {
          const updated = this.allFiles.find(
            (f) => f.nombre === this.activeLogFile?.nombre,
          );
          if (updated) {
            this.activeLogFile = updated;
          }
        }

        // Auto-seleccionar el primer .log activo al iniciar
        if (autoSelectFirst && !this.activeLogFile) {
          const firstActive = this.activeLogFiles[0];
          if (firstActive) {
            this.seleccionarArchivoParaStream(firstActive, false);
          }
        }

        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingList = false;
        const msg =
          err?.error?.message ||
          err?.error?.msj ||
          (typeof err?.error === 'string' ? err.error : '') ||
          'No se pudo obtener el listado de logs del servidor.';
        this.utilservice.AlertMini('top-end', 'error', msg, 4000);
        this.cdr.detectChanges();
      },
    });
  }

  // =========================================================================
  // Getters Inteligentes de Telemetría y Semáforo SRE
  // =========================================================================

  public get activeLogFiles(): LogFileInfo[] {
    return this.allFiles.filter((f) => !f.comprimido);
  }

  public get backupLogFiles(): LogFileInfo[] {
    return this.allFiles.filter((f) => f.comprimido);
  }

  public get alertFiles(): LogFileInfo[] {
    return this.activeLogFiles.filter(
      (f) => f.excede_limite || (f.porcentaje_uso || 0) >= 75,
    );
  }

  public get criticalFiles(): LogFileInfo[] {
    return this.activeLogFiles.filter(
      (f) => f.excede_limite || (f.porcentaje_uso || 0) >= 90,
    );
  }

  public get maxUsagePercent(): number {
    if (this.activeLogFiles.length === 0) return 0;
    return Math.max(
      ...this.activeLogFiles.map((f) => Number(f.porcentaje_uso || 0)),
    );
  }

  public get totalActiveBytes(): number {
    return this.activeLogFiles.reduce(
      (acc, f) => acc + Number(f.tamano_bytes || 0),
      0,
    );
  }

  public get totalBackupBytes(): number {
    return this.backupLogFiles.reduce(
      (acc, f) => acc + Number(f.tamano_bytes || 0),
      0,
    );
  }

  public get globalTrafficLight(): TrafficLight {
    if (
      this.criticalFiles.length > 0 ||
      this.streamStats.fatal > 0 ||
      this.errorRatePercent >= 15
    ) {
      return 'red';
    }
    if (
      this.alertFiles.length > 0 ||
      this.streamStats.error > 0 ||
      this.streamStats.warn >= 15
    ) {
      return 'amber';
    }
    return 'green';
  }

  public get globalHealthLabel(): string {
    switch (this.globalTrafficLight) {
      case 'red':
        return 'ATENCIÓN CRÍTICA';
      case 'amber':
        return 'ALERTA PREVENTIVA';
      default:
        return 'OPERACIÓN NOMINAL';
    }
  }

  public get globalHealthSummary(): string {
    if (this.criticalFiles.length > 0) {
      return `${this.criticalFiles.length} archivo(s) .log superan o rozan el límite de ${this.maxLimitLogMB} MB. Se recomienda rotar o comprimir.`;
    }
    if (this.streamStats.fatal > 0 || this.errorRatePercent >= 15) {
      return `Pico de errores detectado en ${this.activeLogFile?.nombre || 'stream activo'} (${this.streamStats.fatal + this.streamStats.error} eventos críticos).`;
    }
    if (this.alertFiles.length > 0) {
      return `${this.alertFiles.length} archivo(s) .log superan el 75% de su cuota configurada (${this.maxLimitLogMB} MB).`;
    }
    if (this.streamStats.error > 0) {
      return `Capacidad en rango óptimo. Se detectaron ${this.streamStats.error} error(es) en el análisis del stream actual.`;
    }
    return `Todos los archivos activos operan dentro del umbral seguro (${this.maxLimitLogMB} MB).`;
  }

  public get errorRatePercent(): number {
    if (this.streamStats.total === 0) return 0;
    return Math.round(
      ((this.streamStats.fatal + this.streamStats.error) /
        this.streamStats.total) *
        1000,
    ) / 10;
  }

  public get sreAlerts(): SreAlertItem[] {
    const alerts: SreAlertItem[] = [];

    for (const f of this.criticalFiles) {
      alerts.push({
        severity: 'red',
        title: `Cuota excedida: ${f.nombre}`,
        detail: `${f.tamano_humano} (${f.porcentaje_uso || 0}% de ${f.limite_mb || this.maxLimitLogMB} MB)`,
        actionLabel: 'Comprimir ahora',
        actionType: 'compress',
        targetFile: f.nombre,
      });
    }

    const warnOnly = this.alertFiles.filter(
      (f) => !f.excede_limite && (f.porcentaje_uso || 0) < 90,
    );
    for (const f of warnOnly) {
      alerts.push({
        severity: 'amber',
        title: `Crecimiento elevado: ${f.nombre}`,
        detail: `${f.tamano_humano} (${f.porcentaje_uso || 0}% del límite)`,
        actionLabel: 'Comprimir',
        actionType: 'compress',
        targetFile: f.nombre,
      });
    }

    if (this.streamStats.fatal + this.streamStats.error > 0 && this.activeLogFile) {
      alerts.push({
        severity: this.streamStats.fatal > 0 || this.errorRatePercent >= 15 ? 'red' : 'amber',
        title: `${this.streamStats.fatal + this.streamStats.error} error(es) en ${this.activeLogFile.nombre}`,
        detail: `Tasa de error: ${this.errorRatePercent}% sobre ${this.streamStats.total} líneas analizadas`,
        actionLabel: 'Filtrar errores',
        actionType: 'filter-errors',
      });
    }

    return alerts.slice(0, 4);
  }

  public getFileTrafficLight(file: LogFileInfo): TrafficLight {
    if (file.comprimido) return 'green';
    if (file.excede_limite || (file.porcentaje_uso || 0) >= 90) return 'red';
    if ((file.porcentaje_uso || 0) >= 70) return 'amber';
    return 'green';
  }

  public get filteredInventoryFiles(): LogFileInfo[] {
    let list = this.allFiles;
    if (this.inventoryFilter === 'active') {
      list = this.activeLogFiles;
    } else if (this.inventoryFilter === 'backups') {
      list = this.backupLogFiles;
    } else if (this.inventoryFilter === 'alerts') {
      list = this.alertFiles;
    }

    const q = this.inventorySearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (f) =>
        f.nombre.toLowerCase().includes(q) ||
        f.extension.toLowerCase().includes(q) ||
        f.ubicacion.toLowerCase().includes(q),
    );
  }

  public get filteredStreamEntries(): ParsedLogEntry[] {
    const q = this.clientSearch.trim().toLowerCase();
    const lvl = this.activeLevelFilter;

    if (lvl === 'ALL' && !q) {
      return this.streamEntries;
    }

    return this.streamEntries.filter((entry) => {
      if (lvl !== 'ALL') {
        if (lvl === 'ERROR') {
          if (entry.level !== 'ERROR' && entry.level !== 'FATAL') return false;
        } else if (entry.level !== lvl) {
          return false;
        }
      }
      if (q && !entry.raw.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }

  public get severityDistribution(): {
    errorPct: number;
    warnPct: number;
    infoPct: number;
    debugPct: number;
    otherPct: number;
  } {
    const total = this.streamStats.total || 1;
    return {
      errorPct: ((this.streamStats.fatal + this.streamStats.error) / total) * 100,
      warnPct: (this.streamStats.warn / total) * 100,
      infoPct: (this.streamStats.info / total) * 100,
      debugPct: (this.streamStats.debug / total) * 100,
      otherPct: (this.streamStats.other / total) * 100,
    };
  }

  // =========================================================================
  // Streaming NDJSON en Vivo (GET /v1/api/log/stream/{file})
  // =========================================================================

  public seleccionarArchivoParaStream(
    file: LogFileInfo,
    switchToMonitor: boolean = true,
  ): void {
    if (file.comprimido) {
      this.descargarArchivo(file);
      return;
    }
    this.activeLogFile = file;
    this.selectedEntry = null;
    if (switchToMonitor) {
      this.activeTab = 'monitor';
    }
    this.iniciarStream();
  }

  public iniciarStream(): void {
    if (!this.activeLogFile || this.activeLogFile.comprimido) return;

    this.detenerStream();
    this.limpiarBufferStream();
    this.isStreaming = true;
    this.isPaused = false;
    this.pausedBufferCount = 0;
    this.streamError = '';
    this.streamStartedAt = new Date();
    this.iniciarFlushTimer();
    this.cdr.detectChanges();

    const targetName = this.activeLogFile.nombre;
    this._abortController = this.apiService.StreamLogFile(
      targetName,
      {
        lines: this.streamLinesLimit,
        follow: this.isFollowLive,
        filter: this.serverFilter,
      },
      {
        onOpen: () => {
          this.ngZone.run(() => {
            this.streamError = '';
            this.cdr.markForCheck();
          });
        },
        onRow: (row: LogStreamRow) => {
          const parsed = this.parseLogRow(row);
          if (this.isPaused) {
            this._pausedQueue.push(parsed);
            if (this._pausedQueue.length > this.MAX_BUFFER_LINES) {
              this._pausedQueue.shift();
            }
            this.pausedBufferCount = this._pausedQueue.length;
          } else {
            this._pendingRows.push(parsed);
          }
        },
        onComplete: () => {
          this.ngZone.run(() => {
            this.flushPendingRows();
            this.isStreaming = false;
            this.detenerFlushTimer();
            this.cdr.detectChanges();
          });
        },
        onError: (err: Error) => {
          this.ngZone.run(() => {
            this.flushPendingRows();
            this.isStreaming = false;
            this.isFollowLive = false;
            this.streamError = err.message || 'Error en la conexión de streaming';
            this.detenerFlushTimer();
            this.cdr.detectChanges();
          });
        },
      },
    );
  }

  public detenerStream(): void {
    if (this._abortController) {
      this._abortController.abort();
      this._abortController = null;
    }
    this.isStreaming = false;
    this.detenerFlushTimer();
  }

  public toggleFollowLive(): void {
    this.isFollowLive = !this.isFollowLive;
    if (this.activeLogFile) {
      this.iniciarStream();
    }
  }

  public togglePause(): void {
    this.isPaused = !this.isPaused;
    if (!this.isPaused && this._pausedQueue.length > 0) {
      this._pendingRows.push(...this._pausedQueue);
      this._pausedQueue = [];
      this.pausedBufferCount = 0;
      this.flushPendingRows();
    }
    this.cdr.detectChanges();
  }

  public onStreamParamsChanged(): void {
    if (this.activeLogFile) {
      this.iniciarStream();
    }
  }

  public limpiarBufferStream(): void {
    this.streamEntries = [];
    this._pendingRows = [];
    this._pausedQueue = [];
    this.pausedBufferCount = 0;
    this.selectedEntry = null;
    this.streamStats = {
      total: 0,
      fatal: 0,
      error: 0,
      warn: 0,
      info: 0,
      debug: 0,
      other: 0,
    };
  }

  private iniciarFlushTimer(): void {
    this.detenerFlushTimer();
    this._flushTimer = setInterval(() => {
      if (this._pendingRows.length > 0 || this.isPaused) {
        this.ngZone.run(() => {
          this.flushPendingRows();
          this.cdr.detectChanges();
        });
      }
    }, 120);
  }

  private detenerFlushTimer(): void {
    if (this._flushTimer) {
      clearInterval(this._flushTimer);
      this._flushTimer = null;
    }
  }

  private flushPendingRows(): void {
    if (this._pendingRows.length === 0) return;

    const batch = this._pendingRows;
    this._pendingRows = [];

    for (const entry of batch) {
      this.streamEntries.push(entry);
      this.streamStats.total++;
      switch (entry.level) {
        case 'FATAL':
          this.streamStats.fatal++;
          break;
        case 'ERROR':
          this.streamStats.error++;
          break;
        case 'WARN':
          this.streamStats.warn++;
          break;
        case 'INFO':
          this.streamStats.info++;
          break;
        case 'DEBUG':
          this.streamStats.debug++;
          break;
        default:
          this.streamStats.other++;
          break;
      }
    }

    if (this.streamEntries.length > this.MAX_BUFFER_LINES) {
      this.streamEntries = this.streamEntries.slice(
        this.streamEntries.length - this.MAX_BUFFER_LINES,
      );
    }

    if (this.autoScroll) {
      setTimeout(() => this.scrollToBottom(), 20);
    }
  }

  private scrollToBottom(): void {
    const el = this.logConsoleViewport?.nativeElement;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }

  // =========================================================================
  // Motor de Parsing Inteligente de Logs (JSON slog + Texto Plano)
  // =========================================================================

  private parseLogRow(row: LogStreamRow): ParsedLogEntry {
    const raw = String(row?.text ?? '');
    const trimmed = raw.trim();

    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const obj = JSON.parse(trimmed);
        const lvlRaw = String(
          obj.level || obj.lvl || obj.severity || obj.tipo || '',
        ).toUpperCase();
        const level = this.normalizeLevel(lvlRaw, trimmed);
        const timestamp = String(
          obj.time || obj.ts || obj.timestamp || obj.fecha || '',
        );
        const source = String(
          obj.component || obj.service || obj.module || obj.source || obj.logger || '',
        );
        const message = String(
          obj.msg || obj.message || obj.error || obj.log || trimmed,
        );
        return {
          line: row.line,
          raw,
          level,
          timestamp: this.formatShortTimestamp(timestamp),
          source,
          message,
          isJson: true,
          jsonObj: obj,
        };
      } catch {
        // continuar como texto plano
      }
    }

    const level = this.normalizeLevel('', trimmed);
    const tsMatch = trimmed.match(
      /^(\d{4}[-/]\d{2}[-/]\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?)/,
    );
    const timestamp = tsMatch ? this.formatShortTimestamp(tsMatch[1]) : '';
    const srcMatch = trimmed.match(/\[([A-Za-z0-9_.\-/]{2,28})\]/);
    const source = srcMatch ? srcMatch[1] : '';

    return {
      line: row.line,
      raw,
      level,
      timestamp,
      source,
      message: raw,
      isJson: false,
    };
  }

  private normalizeLevel(explicit: string, text: string): LogLevel {
    const u = explicit || text.toUpperCase();
    if (/\b(FATAL|PANIC|CRITICAL|CRIT|EMERG)\b/.test(u)) return 'FATAL';
    if (/\b(ERROR|ERR|EXCEPTION|FAILED|FAILURE)\b/.test(u) || /\s5\d{2}\s/.test(text)) {
      return 'ERROR';
    }
    if (/\b(WARN|WARNING|ALERT|TIMEOUT)\b/.test(u) || /\s4\d{2}\s/.test(text)) {
      return 'WARN';
    }
    if (/\b(DEBUG|TRACE)\b/.test(u)) return 'DEBUG';
    if (/\b(INFO|NOTICE|OK|SUCCESS|STARTED|READY)\b/.test(u)) return 'INFO';
    return 'OTHER';
  }

  private formatShortTimestamp(ts: string): string {
    if (!ts) return '';
    const d = new Date(ts);
    if (!isNaN(d.getTime())) {
      return d.toLocaleTimeString('es-VE', {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    }
    return ts.length > 19 ? ts.substring(11, 19) : ts;
  }

  public getJsonKeys(obj?: Record<string, any>): Array<{ key: string; value: string }> {
    if (!obj) return [];
    return Object.entries(obj).map(([key, val]) => ({
      key,
      value: typeof val === 'object' && val !== null ? JSON.stringify(val, null, 2) : String(val),
    }));
  }

  public seleccionarEntrada(entry: ParsedLogEntry): void {
    this.selectedEntry = this.selectedEntry?.line === entry.line ? null : entry;
    this.cdr.detectChanges();
  }

  public ejecutarAccionAlerta(alert: SreAlertItem): void {
    if (alert.actionType === 'filter-errors') {
      this.activeTab = 'monitor';
      this.activeLevelFilter = 'ERROR';
      this.cdr.detectChanges();
      return;
    }
    if (alert.actionType === 'compress' && alert.targetFile) {
      const target = this.allFiles.find((f) => f.nombre === alert.targetFile);
      if (target) {
        this.confirmarComprimirArchivo(target);
      }
      return;
    }
    if (alert.actionType === 'rotate') {
      this.ejecutarRotacionAutomatica();
    }
  }

  // =========================================================================
  // Descarga, Compresión, Rotación y Eliminación (LogService Go)
  // =========================================================================

  public descargarArchivo(file: LogFileInfo): void {
    if (!file?.nombre) return;
    this.apiService.DownloadLogFile(file.nombre).subscribe({
      next: (blob: Blob) => {
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.nombre;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        this.utilservice.AlertMini('top-end', 'success', `Descargando ${file.nombre}`, 2500);
      },
      error: (err) => {
        const msg = err?.message || 'No se pudo descargar el archivo de log.';
        this.utilservice.AlertMini('top-end', 'error', msg, 4000);
      },
    });
  }

  public copiarStreamFiltrado(): void {
    const text = this.filteredStreamEntries.map((e) => e.raw).join('\n');
    if (!text) return;
    navigator.clipboard.writeText(text).then(() => {
      this.utilservice.AlertMini(
        'top-end',
        'success',
        `${this.filteredStreamEntries.length} línea(s) copiadas al portapapeles`,
        2200,
      );
    });
  }

  public copiarEntrada(entry: ParsedLogEntry): void {
    const text = entry.isJson && entry.jsonObj
      ? JSON.stringify(entry.jsonObj, null, 2)
      : entry.raw;
    navigator.clipboard.writeText(text).then(() => {
      this.utilservice.AlertMini('top-end', 'success', `Línea #${entry.line} copiada`, 2000);
    });
  }

  public confirmarComprimirArchivo(file: LogFileInfo): void {
    if (file.comprimido) return;
    Swal.fire({
      title: 'Comprimir y respaldar log',
      html: `Se comprimirá <code>${file.nombre}</code> en formato <strong>.${this.maintFormat}</strong>` +
        (this.maintTruncate ? ' y se <strong>truncará (vaciará)</strong> el archivo activo.' : ' manteniendo el archivo activo intacto.'),
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Comprimir ahora',
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-primary',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((res) => {
      if (!res.isConfirmed) return;
      this.ejecutarMantenimiento({
        accion: 'compress',
        archivo: file.nombre,
        formato: this.maintFormat,
        truncar: this.maintTruncate,
      });
    });
  }

  public confirmarComprimirTodos(): void {
    if (this.activeLogFiles.length === 0) return;
    Swal.fire({
      title: '¿Comprimir todos los logs activos?',
      html: `Se generará respaldo <strong>.${this.maintFormat}</strong> de <strong>${this.activeLogFiles.length}</strong> archivo(s) <code>.log</code>` +
        (this.maintTruncate ? ' y se vaciarán los archivos originales.' : '.'),
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, comprimir todos',
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-primary',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((res) => {
      if (!res.isConfirmed) return;
      this.ejecutarMantenimiento({
        accion: 'compress',
        todos: true,
        formato: this.maintFormat,
        truncar: this.maintTruncate,
      });
    });
  }

  public ejecutarRotacionAutomatica(): void {
    const limit = this.maintCustomLimitMB && this.maintCustomLimitMB > 0
      ? this.maintCustomLimitMB
      : this.maxLimitLogMB;

    Swal.fire({
      title: 'Ejecutar rotación automática',
      html: `Se evaluarán los archivos <code>.log</code> que superen <strong>${limit} MB</strong> para comprimirlos en <strong>.${this.maintFormat}</strong> y truncarlos.`,
      icon: 'info',
      showCancelButton: true,
      confirmButtonText: 'Ejecutar rotación',
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-primary',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((res) => {
      if (!res.isConfirmed) return;
      this.ejecutarMantenimiento({
        accion: 'rotate_auto',
        formato: this.maintFormat,
        max_limit_mb: limit,
      });
    });
  }

  private ejecutarMantenimiento(payload: any): void {
    this.isExecutingMaintenance = true;
    this.cdr.detectChanges();

    this.apiService.LogsMaintenance(payload).subscribe({
      next: (res) => {
        this.isExecutingMaintenance = false;
        if (Array.isArray(res?.archivos)) {
          this.allFiles = res.archivos;
          this.lastRefreshAt = new Date();
        }
        const okCount = Array.isArray(res?.procesados) ? res.procesados.length : 0;
        const skipCount = Array.isArray(res?.omitidos) ? res.omitidos.length : 0;
        const msg =
          okCount > 0
            ? `${res.message || 'Mantenimiento completado'} (${okCount} procesado(s)${skipCount ? `, ${skipCount} omitido(s)` : ''})`
            : 'Ningún archivo requirió cambios en esta operación.';
        this.utilservice.AlertMini('top-end', okCount > 0 ? 'success' : 'info', msg, 3500);

        if (this.activeLogFile) {
          const refreshed = this.allFiles.find((f) => f.nombre === this.activeLogFile?.nombre);
          if (refreshed) this.activeLogFile = refreshed;
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isExecutingMaintenance = false;
        const msg =
          err?.error?.message ||
          (typeof err?.error === 'string' ? err.error : '') ||
          'Error ejecutando mantenimiento de logs.';
        this.utilservice.AlertMini('top-end', 'error', msg, 4000);
        this.cdr.detectChanges();
      },
    });
  }

  public confirmarEliminarOTruncar(file: LogFileInfo): void {
    const isBackup = file.comprimido;
    Swal.fire({
      title: isBackup ? '¿Eliminar respaldo comprimido?' : '¿Truncar (vaciar) log activo?',
      html: isBackup
        ? `¿Está seguro de eliminar permanentemente <code>${file.nombre}</code> (${file.tamano_humano})?`
        : `El archivo activo <code>${file.nombre}</code> (${file.tamano_humano}) será <strong>vaciado a 0 bytes</strong> sin detener el servicio.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: isBackup ? 'Sí, eliminar' : 'Sí, vaciar log',
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-danger',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((res) => {
      if (!res.isConfirmed) return;
      this.apiService.DeleteLogFile(file.nombre).subscribe({
        next: (resp: any) => {
          if (Array.isArray(resp?.archivos)) {
            this.allFiles = resp.archivos;
          } else {
            this.cargarInventarioLogs(false);
          }
          this.selectedFileNames.delete(file.nombre);
          if (this.activeLogFile?.nombre === file.nombre && !isBackup) {
            this.iniciarStream();
          }
          this.utilservice.AlertMini(
            'top-end',
            'success',
            isBackup ? `Respaldo ${file.nombre} eliminado` : `Log ${file.nombre} vaciado correctamente`,
            2800,
          );
          this.cdr.detectChanges();
        },
        error: (err) => {
          const msg =
            err?.error?.message ||
            (typeof err?.error === 'string' ? err.error : '') ||
            'No se pudo completar la operación.';
          this.utilservice.AlertMini('top-end', 'error', msg, 4000);
        },
      });
    });
  }

  // Selección por lote en Inventario
  public toggleSelectFile(nombre: string): void {
    if (this.selectedFileNames.has(nombre)) {
      this.selectedFileNames.delete(nombre);
    } else {
      this.selectedFileNames.add(nombre);
    }
  }

  public isAllFilteredSelected(): boolean {
    const list = this.filteredInventoryFiles;
    return list.length > 0 && list.every((f) => this.selectedFileNames.has(f.nombre));
  }

  public toggleSelectAllFiltered(): void {
    const list = this.filteredInventoryFiles;
    if (this.isAllFilteredSelected()) {
      for (const f of list) this.selectedFileNames.delete(f.nombre);
    } else {
      for (const f of list) this.selectedFileNames.add(f.nombre);
    }
  }

  public confirmarComprimirSeleccionados(): void {
    const archivos = Array.from(this.selectedFileNames).filter((name) => {
      const f = this.allFiles.find((x) => x.nombre === name);
      return f && !f.comprimido;
    });
    if (archivos.length === 0) {
      this.utilservice.AlertMini('top-end', 'info', 'Seleccione al menos un archivo .log activo para comprimir.', 3000);
      return;
    }
    this.ejecutarMantenimiento({
      accion: 'compress',
      archivos,
      formato: this.maintFormat,
      truncar: this.maintTruncate,
    });
    this.selectedFileNames.clear();
  }

  public confirmarEliminarSeleccionados(): void {
    const archivos = Array.from(this.selectedFileNames);
    if (archivos.length === 0) return;

    Swal.fire({
      title: `¿Limpiar ${archivos.length} archivo(s) seleccionado(s)?`,
      html: `Los respaldos comprimidos seleccionados serán <strong>eliminados</strong> y los archivos <code>.log</code> activos serán <strong>truncados a 0 bytes</strong>.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: `Sí, procesar (${archivos.length})`,
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-danger',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((res) => {
      if (!res.isConfirmed) return;
      this.apiService.DeleteLogsBatch({ archivos }).subscribe({
        next: (resp: any) => {
          if (Array.isArray(resp?.archivos)) {
            this.allFiles = resp.archivos;
          } else {
            this.cargarInventarioLogs(false);
          }
          this.selectedFileNames.clear();
          this.utilservice.AlertMini('top-end', 'success', `Limpieza completada (${archivos.length} elementos)`, 3000);
          this.cdr.detectChanges();
        },
        error: (err) => {
          const msg =
            err?.error?.message ||
            (typeof err?.error === 'string' ? err.error : '') ||
            'Error al limpiar los archivos seleccionados.';
          this.utilservice.AlertMini('top-end', 'error', msg, 4000);
        },
      });
    });
  }

  public formatBytes(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
  }
}
