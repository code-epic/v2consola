import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
  ViewEncapsulation,
  computed,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData } from 'chart.js';

import { CoreCommonModule } from '@core/common.module';
import { CoreDirectivesModule } from '@core/directives/directives';
import { CorePipesModule } from '@core/pipes/pipes.module';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
import { ApiService, IAPICore } from '@services/apicore/api.service';
import { UtilService } from '@services/util/util.service';
import { DominioService } from '@services/seguridad/dominio.service';

export interface ApiVersionMetrica {
  version: string;
  ejecuciones: number;
  latencia_avg_s: number;
  latencia_max_s: number;
  latencia_min_s: number;
  cpu_avg: number;
  memoria_avg: number;
  ultima_ejecucion: string;
  total_usuarios: number;
}

export interface ApiFuncionSensor {
  nombre_funcion: string;
  aplicacion_origen?: string;
  total_invocaciones: number;
  delta_invocaciones?: number;
  latencia_global_s: number;
  desglose_versiones: ApiVersionMetrica[];
  expanded?: boolean;
}

export interface ApiAppTelemetria {
  codigo_app: string;
  aplicacion: string;
  total_funciones: number;
  total_eventos: number;
  estadisticas_funciones: ApiFuncionSensor[];
}

export interface StreamPulseEvent {
  timestamp: Date;
  pulse: number;
  level: 'info' | 'delta' | 'warn';
  message: string;
}

@Component({
  selector: 'app-api-monitor',
  templateUrl: './api-monitor.component.html',
  styleUrls: ['./api-monitor.component.scss'],
  encapsulation: ViewEncapsulation.None,
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterModule,
    NgbModule,
    CoreCommonModule,
    CoreDirectivesModule,
    CorePipesModule,
    ContentHeaderComponent,
    BaseChartDirective,
  ],
})
export class ApiMonitorComponent implements OnInit, OnDestroy {
  public contentHeader: any;

  private _unsubscribeAll = new Subject<void>();
  private _streamTimer: any = null;
  private _countdownTimer: any = null;
  private _previousInvocationsMap = new Map<string, number>();

  // Estado de Streaming en Vivo
  public streamActive: boolean = true;
  public streamIntervalSec: number = 10;
  public nextPulseInSec: number = 10;
  public pulseCount: number = 0;
  public lastPulseAt: Date | null = null;
  public lastFetchDurationMs: number = 0;
  public showStreamFeed: boolean = false;
  public streamEvents: StreamPulseEvent[] = [];

  private _loading = signal<boolean>(false);
  get loading(): boolean {
    return this._loading();
  }

  private _pulsing = signal<boolean>(false);
  get pulsing(): boolean {
    return this._pulsing();
  }

  private _telemetriaApps = signal<ApiAppTelemetria[]>([]);
  get telemetriaApps(): ApiAppTelemetria[] {
    return this._telemetriaApps();
  }

  // -1 = Ecosistema Global (todas las aplicaciones consolidadas)
  private _selectedAppIdx = signal<number>(-1);
  get selectedAppIdx(): number {
    return this._selectedAppIdx();
  }

  // Filtros y ordenamiento
  public searchTextCtrl = new FormControl('');
  private _searchText = signal<string>('');
  private _latencyFilter = signal<'ALL' | 'FAST' | 'SLOW' | 'CRITICAL'>('ALL');
  get latencyFilter() {
    return this._latencyFilter();
  }

  private _sortBy = signal<
    'latencia' | 'memoria' | 'cpu' | 'tiempoTotal' | 'invocaciones' | 'nombre'
  >('latencia');
  get sortBy() {
    return this._sortBy();
  }

  // Vista activa (Global o por aplicación)
  public activeScopeSignal = computed<ApiAppTelemetria | null>(() => {
    const apps = this._telemetriaApps();
    if (apps.length === 0) return null;

    const idx = this._selectedAppIdx();
    if (idx >= 0 && apps[idx]) {
      return apps[idx];
    }

    // Consolidado global de todas las aplicaciones
    const allFuncs: ApiFuncionSensor[] = [];
    let totalEventos = 0;
    for (const app of apps) {
      totalEventos += Number(app.total_eventos || 0);
      for (const fn of app.estadisticas_funciones || []) {
        allFuncs.push({
          ...fn,
          aplicacion_origen: app.aplicacion || app.codigo_app,
        });
      }
    }

    return {
      codigo_app: 'GLOBAL',
      aplicacion: 'Ecosistema Global de APIs',
      total_funciones: allFuncs.length,
      total_eventos: totalEventos,
      estadisticas_funciones: allFuncs,
    };
  });

  get activeScope(): ApiAppTelemetria | null {
    return this.activeScopeSignal();
  }

  public filteredFuncionesSignal = computed<ApiFuncionSensor[]>(() => {
    const scope = this.activeScopeSignal();
    if (!scope || !Array.isArray(scope.estadisticas_funciones)) return [];

    const search = this._searchText().toLowerCase().trim();
    const latFilter = this._latencyFilter();
    const sortKey = this._sortBy();

    const filtered = scope.estadisticas_funciones.filter((f) => {
      if (search) {
        const matchName = (f.nombre_funcion || '').toLowerCase().includes(search);
        const matchApp = (f.aplicacion_origen || '').toLowerCase().includes(search);
        const matchVer = (f.desglose_versiones || []).some((v) =>
          (v.version || '').toLowerCase().includes(search),
        );
        if (!matchName && !matchApp && !matchVer) return false;
      }

      const lat = f.latencia_global_s || 0;
      if (latFilter === 'FAST' && lat >= 0.5) return false;
      if (latFilter === 'SLOW' && (lat < 0.5 || lat >= 2)) return false;
      if (latFilter === 'CRITICAL' && lat < 2) return false;

      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortKey === 'latencia') {
        return (b.latencia_global_s || 0) - (a.latencia_global_s || 0);
      }
      if (sortKey === 'memoria') {
        return this.getFuncAvgMem(b) - this.getFuncAvgMem(a);
      }
      if (sortKey === 'cpu') {
        return this.getFuncAvgCpu(b) - this.getFuncAvgCpu(a);
      }
      if (sortKey === 'tiempoTotal') {
        return this.getFuncTotalTime(b) - this.getFuncTotalTime(a);
      }
      if (sortKey === 'nombre') {
        return (a.nombre_funcion || '').localeCompare(b.nombre_funcion || '', 'es');
      }
      return (b.total_invocaciones || 0) - (a.total_invocaciones || 0);
    });
  });

  // Paginación (10 elementos por página)
  public readonly pageSize: number = 10;
  private _currentPage = signal<number>(1);
  get currentPage(): number {
    const totalPages = Math.max(1, Math.ceil(this.filteredFuncionesSignal().length / this.pageSize));
    const page = this._currentPage();
    return page > totalPages ? totalPages : Math.max(1, page);
  }
  set currentPage(value: number) {
    const n = Number(value) || 1;
    this._currentPage.set(Math.max(1, n));
  }

  public paginatedFuncionesSignal = computed<ApiFuncionSensor[]>(() => {
    const list = this.filteredFuncionesSignal();
    if (list.length === 0) return [];
    const totalPages = Math.max(1, Math.ceil(list.length / this.pageSize));
    const safePage = Math.min(Math.max(1, this._currentPage()), totalPages);
    const start = (safePage - 1) * this.pageSize;
    return list.slice(start, start + this.pageSize);
  });

  get paginatedFunciones(): ApiFuncionSensor[] {
    return this.paginatedFuncionesSignal();
  }

  get pageRangeStart(): number {
    const total = this.filteredFuncionesSignal().length;
    if (total === 0) return 0;
    return (this.currentPage - 1) * this.pageSize + 1;
  }

  get pageRangeEnd(): number {
    return Math.min(this.currentPage * this.pageSize, this.filteredFuncionesSignal().length);
  }

  get filteredFunciones(): ApiFuncionSensor[] {
    return this.filteredFuncionesSignal();
  }

  public kpiMetricsSignal = computed(() => {
    const scope = this.activeScopeSignal();
    if (!scope || !scope.estadisticas_funciones?.length) {
      return {
        totalEventos: scope?.total_eventos || 0,
        totalFunciones: scope?.total_funciones || 0,
        totalInvocaciones: 0,
        latenciaGlobalAvg: 0,
        latenciaMaxima: 0,
        funcionMasLenta: 'Sin datos',
        tiempoTotalAcumulado: 0,
        memPromedioKB: 0,
        memMaximaKB: 0,
        funcionMayorMemoria: 'Sin datos',
        cpuPromedio: 0,
        rapidas: 0,
        moderadas: 0,
        criticas: 0,
      };
    }

    let latSum = 0;
    let totalInvocaciones = 0;
    let tiempoTotalAcumulado = 0;
    let latenciaMaxima = 0;
    let funcionMasLenta = 'Sin datos';
    let memSum = 0;
    let memMaximaKB = 0;
    let funcionMayorMemoria = 'Sin datos';
    let cpuSum = 0;
    let verCount = 0;
    let rapidas = 0;
    let moderadas = 0;
    let criticas = 0;

    for (const f of scope.estadisticas_funciones) {
      const lat = f.latencia_global_s || 0;
      const inv = f.total_invocaciones || 0;
      latSum += lat;
      totalInvocaciones += inv;
      tiempoTotalAcumulado += lat * inv;

      if (lat > latenciaMaxima) {
        latenciaMaxima = lat;
        funcionMasLenta = f.nombre_funcion || 'Sin datos';
      }

      const fnMem = this.getFuncAvgMem(f);
      if (fnMem > memMaximaKB) {
        memMaximaKB = fnMem;
        funcionMayorMemoria = f.nombre_funcion || 'Sin datos';
      }

      for (const v of f.desglose_versiones || []) {
        memSum += v.memoria_avg || 0;
        cpuSum += v.cpu_avg || 0;
        verCount++;
      }

      if (lat < 0.5) rapidas++;
      else if (lat < 2) moderadas++;
      else criticas++;
    }

    const fnCount = scope.estadisticas_funciones.length;
    return {
      totalEventos: scope.total_eventos || 0,
      totalFunciones: scope.total_funciones || fnCount,
      totalInvocaciones,
      latenciaGlobalAvg: fnCount > 0 ? latSum / fnCount : 0,
      latenciaMaxima,
      funcionMasLenta,
      tiempoTotalAcumulado,
      memPromedioKB: verCount > 0 ? memSum / verCount : 0,
      memMaximaKB,
      funcionMayorMemoria,
      cpuPromedio: verCount > 0 ? cpuSum / verCount : 0,
      rapidas,
      moderadas,
      criticas,
    };
  });

  get kpiMetrics() {
    return this.kpiMetricsSignal();
  }

  // =========================================================================
  // Gráficas Pasteles Elegantes (Chart.js)
  // =========================================================================
  private _streamHistoryLabels: string[] = [];
  private _streamHistoryLatencyMs: number[] = [];
  private _streamHistoryInvocations: number[] = [];

  public streamTimelineData: ChartData<'line'> = {
    labels: [],
    datasets: [
      {
        label: 'Latencia Prom. (ms)',
        data: [],
        borderColor: '#7c6fb8',
        backgroundColor: 'rgba(124, 111, 184, 0.14)',
        fill: true,
        tension: 0.38,
        pointRadius: 3,
        pointBackgroundColor: '#6e5fa8',
      },
    ],
  };

  public streamTimelineOptions: ChartConfiguration<'line'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (ctx) => `${Number(ctx.parsed.y || 0).toFixed(1)} ms`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: '#64748b', font: { size: 10 } },
      },
      y: {
        beginAtZero: true,
        grid: { color: '#f1eef9' },
        ticks: { color: '#64748b', font: { size: 10 } },
      },
    },
  };

  public latencyChartData: ChartData<'bar'> = { labels: [], datasets: [] };
  public latencyChartOptions: ChartConfiguration<'bar'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top',
        labels: { usePointStyle: true, boxWidth: 8, color: '#475569', font: { size: 11 } },
      },
      tooltip: {
        callbacks: {
          label: (ctx) => `${ctx.dataset.label}: ${Number(ctx.parsed.y || 0).toFixed(3)} s`,
        },
      },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: '#64748b', font: { size: 10 } } },
      y: {
        beginAtZero: true,
        grid: { color: '#f3f1fa' },
        title: { display: true, text: 'Segundos (s)', color: '#64748b', font: { size: 11 } },
      },
    },
  };

  public invocationsChartData: ChartData<'doughnut'> = { labels: [], datasets: [] };
  public invocationsChartOptions: ChartConfiguration<'doughnut'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '66%',
    plugins: {
      legend: {
        position: 'bottom',
        labels: { usePointStyle: true, boxWidth: 8, color: '#475569', font: { size: 11 } },
      },
    },
  };

  constructor(
    private apiService: ApiService,
    private utilservice: UtilService,
    private cdr: ChangeDetectorRef,
    public dominioService: DominioService,
  ) {}

  get canViewCacheRam(): boolean {
    return this.dominioService.hasAnyContext('GESTION_API');
  }

  ngOnInit(): void {
    this.contentHeader = {
      headerTitle: 'Monitor de Sensores API',
      actionButton: true,
      breadcrumb: {
        type: '',
        links: [
          { name: 'Principal', isLink: true, link: '/home' },
          { name: 'Aplicaciones API', isLink: true, link: '/tools/applications' },
          { name: 'Monitor en Vivo', isLink: false },
        ],
      },
    };

    this.searchTextCtrl.valueChanges
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe((val) => {
        this._searchText.set(val || '');
        this._currentPage.set(1);
        this.cdr.markForCheck();
      });

    this.cargarSensores(true);
    this.iniciarStreaming();
  }

  ngOnDestroy(): void {
    this.detenerStreaming();
    this._unsubscribeAll.next();
    this._unsubscribeAll.complete();
  }

  // =========================================================================
  // Motor de Streaming de Sensores (_SYS_CSensors)
  // =========================================================================

  public cargarSensores(initial: boolean = false): void {
    if (initial) {
      this._loading.set(true);
    }
    this._pulsing.set(true);
    const t0 = performance.now();

    const req: IAPICore = {
      funcion: '_SYS_CSensors',
      parametros: '',
      aplicacion: '',
      valores: {},
    };

    this.apiService
      .Ejecutar(req)
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe({
        next: (data: any) => {
          this.lastFetchDurationMs = Math.round(performance.now() - t0);
          this._loading.set(false);
          this._pulsing.set(false);
          this.pulseCount++;
          this.lastPulseAt = new Date();
          this.nextPulseInSec = this.streamIntervalSec;

          const rawListAll: ApiAppTelemetria[] = Array.isArray(data)
            ? data
            : Array.isArray(data?.Cuerpo)
              ? data.Cuerpo
              : data && typeof data === 'object' && data.estadisticas_funciones
                ? [data]
                : [];
          const rawList = rawListAll.filter((app) =>
            this.dominioService.canAccessAnyContext(
              { id: app?.codigo_app, nombre: app?.aplicacion },
              ['SENSORES', 'MONITOREO_SOCKETS'],
            ),
          );

          // Preservar estado expandido y calcular deltas en vivo por función
          const expandedSet = new Set<string>();
          for (const prevApp of this._telemetriaApps()) {
            for (const prevFn of prevApp.estadisticas_funciones || []) {
              if (prevFn.expanded) {
                expandedSet.add(`${prevApp.codigo_app}::${prevFn.nombre_funcion}`);
              }
            }
          }

          let totalDeltaInvocations = 0;
          let topDeltaFn = '';
          let topDeltaCount = 0;

          const normalized = rawList.map((app) => ({
            ...app,
            estadisticas_funciones: (app.estadisticas_funciones || []).map((fn) => {
              const key = `${app.codigo_app || app.aplicacion}::${fn.nombre_funcion}`;
              const prevInv = this._previousInvocationsMap.get(key);
              const currInv = Number(fn.total_invocaciones || 0);
              const delta = prevInv !== undefined && currInv > prevInv ? currInv - prevInv : 0;

              if (delta > 0) {
                totalDeltaInvocations += delta;
                if (delta > topDeltaCount) {
                  topDeltaCount = delta;
                  topDeltaFn = fn.nombre_funcion;
                }
              }

              this._previousInvocationsMap.set(key, currInv);
              return {
                ...fn,
                delta_invocaciones: delta,
                expanded: expandedSet.has(key),
              };
            }),
          }));

          this._telemetriaApps.set(normalized);
          this.registrarPulsoEnLinea(totalDeltaInvocations, topDeltaFn, topDeltaCount);
          this.rebuildCharts();
          this.cdr.detectChanges();
        },
        error: () => {
          this._loading.set(false);
          this._pulsing.set(false);
          this.registrarEventoStream('warn', 'No se pudo recibir respuesta del sensor _SYS_CSensors');
          this.cdr.detectChanges();
        },
      });
  }

  private registrarPulsoEnLinea(
    totalDelta: number,
    topDeltaFn: string,
    topDeltaCount: number,
  ): void {
    const kpi = this.kpiMetricsSignal();
    const nowLabel = new Date().toLocaleTimeString('es-VE', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    this._streamHistoryLabels = [...this._streamHistoryLabels, nowLabel].slice(-14);
    this._streamHistoryLatencyMs = [
      ...this._streamHistoryLatencyMs,
      Number(((kpi.latenciaGlobalAvg || 0) * 1000).toFixed(1)),
    ].slice(-14);
    this._streamHistoryInvocations = [
      ...this._streamHistoryInvocations,
      totalDelta,
    ].slice(-14);

    this.streamTimelineData = {
      labels: [...this._streamHistoryLabels],
      datasets: [
        {
          label: 'Latencia Prom. (ms)',
          data: [...this._streamHistoryLatencyMs],
          borderColor: '#7c6fb8',
          backgroundColor: 'rgba(124, 111, 184, 0.14)',
          fill: true,
          tension: 0.38,
          pointRadius: 3,
          pointBackgroundColor: '#6e5fa8',
        },
      ],
    };

    if (totalDelta > 0) {
      this.registrarEventoStream(
        'delta',
        `+${totalDelta} invocación(es) detectadas · Mayor actividad en ${topDeltaFn} (+${topDeltaCount})`,
      );
    } else if (kpi.criticas > 0) {
      this.registrarEventoStream(
        'warn',
        `Pulso #${this.pulseCount} (${this.lastFetchDurationMs} ms) · ${kpi.criticas} API(s) en rango crítico (>=2s)`,
      );
    } else {
      this.registrarEventoStream(
        'info',
        `Pulso #${this.pulseCount} sincronizado en ${this.lastFetchDurationMs} ms · ${kpi.totalFunciones} APIs activas`,
      );
    }
  }

  private registrarEventoStream(level: 'info' | 'delta' | 'warn', message: string): void {
    this.streamEvents = [
      {
        timestamp: new Date(),
        pulse: this.pulseCount,
        level,
        message,
      },
      ...this.streamEvents,
    ].slice(0, 25);
  }

  public toggleStreaming(): void {
    this.streamActive = !this.streamActive;
    if (this.streamActive) {
      this.iniciarStreaming();
      this.cargarSensores(false);
      this.utilservice.AlertMini('top-end', 'info', `Streaming activado cada ${this.streamIntervalSec}s`, 2000);
    } else {
      this.detenerStreaming();
      this.utilservice.AlertMini('top-end', 'info', 'Streaming de sensores pausado', 1800);
    }
    this.cdr.detectChanges();
  }

  public setStreamInterval(sec: number): void {
    this.streamIntervalSec = sec;
    this.nextPulseInSec = sec;
    if (this.streamActive) {
      this.iniciarStreaming();
    }
    this.cdr.detectChanges();
  }

  private iniciarStreaming(): void {
    this.detenerStreaming();
    this.nextPulseInSec = this.streamIntervalSec;

    this._countdownTimer = setInterval(() => {
      if (!this.streamActive) return;
      if (this.nextPulseInSec > 1) {
        this.nextPulseInSec--;
      } else {
        this.nextPulseInSec = this.streamIntervalSec;
      }
      this.cdr.detectChanges();
    }, 1000);

    this._streamTimer = setInterval(() => {
      if (this.streamActive && !this._pulsing()) {
        this.cargarSensores(false);
      }
    }, this.streamIntervalSec * 1000);
  }

  private detenerStreaming(): void {
    if (this._streamTimer) {
      clearInterval(this._streamTimer);
      this._streamTimer = null;
    }
    if (this._countdownTimer) {
      clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
  }

  public toggleStreamFeed(): void {
    this.showStreamFeed = !this.showStreamFeed;
  }

  // =========================================================================
  // Selección de Alcance, Filtros y Utilidades
  // =========================================================================

  public selectAppIndex(idx: number): void {
    this._selectedAppIdx.set(idx);
    this._currentPage.set(1);
    this.rebuildCharts();
    this.cdr.detectChanges();
  }

  public setLatencyFilter(filter: 'ALL' | 'FAST' | 'SLOW' | 'CRITICAL'): void {
    this._latencyFilter.set(filter);
    this._currentPage.set(1);
  }

  public setSortBy(
    sort: 'latencia' | 'memoria' | 'cpu' | 'tiempoTotal' | 'invocaciones' | 'nombre',
  ): void {
    this._sortBy.set(sort);
    this._currentPage.set(1);
  }

  public toggleFunctionExpand(fn: ApiFuncionSensor): void {
    fn.expanded = !fn.expanded;
  }

  public getFuncTotalTime(fn: ApiFuncionSensor): number {
    return (fn.latencia_global_s || 0) * (fn.total_invocaciones || 0);
  }

  public getFuncAvgCpu(fn: ApiFuncionSensor): number {
    const vers = fn.desglose_versiones || [];
    if (vers.length === 0) return 0;
    return vers.reduce((acc, v) => acc + (v.cpu_avg || 0), 0) / vers.length;
  }

  public getFuncAvgMem(fn: ApiFuncionSensor): number {
    const vers = fn.desglose_versiones || [];
    if (vers.length === 0) return 0;
    return vers.reduce((acc, v) => acc + (v.memoria_avg || 0), 0) / vers.length;
  }

  public getFuncMaxLat(fn: ApiFuncionSensor): number {
    const vers = fn.desglose_versiones || [];
    if (vers.length === 0) return fn.latencia_global_s || 0;
    return Math.max(...vers.map((v) => v.latencia_max_s || 0));
  }

  public getFuncMinLat(fn: ApiFuncionSensor): number {
    const vers = fn.desglose_versiones || [];
    if (vers.length === 0) return fn.latencia_global_s || 0;
    return Math.min(...vers.map((v) => v.latencia_min_s || 0));
  }

  public formatLatency(sec: number): string {
    if (!sec || sec <= 0) return '0 ms';
    if (sec < 1) return `${(sec * 1000).toFixed(1)} ms`;
    return `${sec.toFixed(3)} s`;
  }

  public formatMemory(kb: number): string {
    if (!kb || kb <= 0) return '0 KB';
    if (kb < 1024) return `${kb.toFixed(0)} KB`;
    if (kb < 1024 * 1024) return `${(kb / 1024).toFixed(2)} MB`;
    return `${(kb / (1024 * 1024)).toFixed(2)} GB`;
  }

  public formatCpu(cpu: number): string {
    if (!cpu || cpu <= 0) return 'Mínimo (~0%)';
    return `${cpu.toFixed(1)}%`;
  }

  public formatTotalTime(sec: number): string {
    if (!sec || sec <= 0) return '0 s';
    if (sec < 60) return `${sec.toFixed(1)} s`;
    const mins = Math.floor(sec / 60);
    const remSec = sec % 60;
    if (mins < 60) return `${mins}m ${remSec.toFixed(0)}s`;
    const hrs = Math.floor(mins / 60);
    const remMin = mins % 60;
    return `${hrs}h ${remMin}m`;
  }

  public getLatencyBarPercent(sec: number): number {
    const max = this.kpiMetricsSignal().latenciaMaxima || 1;
    if (max <= 0) return 0;
    return Math.min(100, Math.max(4, Math.round(((sec || 0) / max) * 100)));
  }

  public getLatencyTone(sec: number): 'fast' | 'medium' | 'critical' {
    if (!sec || sec < 0.5) return 'fast';
    if (sec < 2) return 'medium';
    return 'critical';
  }

  private rebuildCharts(): void {
    const scope = this.activeScopeSignal();
    const allFuncs = [...(scope?.estadisticas_funciones || [])];

    // Top 10 Latencia (Paleta Pastel Lavanda + Rosa Suave)
    const slowest = [...allFuncs]
      .sort((a, b) => (b.latencia_global_s || 0) - (a.latencia_global_s || 0))
      .slice(0, 10);

    this.latencyChartData = {
      labels: slowest.map((f) =>
        (f.nombre_funcion || '').length > 18
          ? f.nombre_funcion.slice(0, 18) + '…'
          : f.nombre_funcion,
      ),
      datasets: [
        {
          label: 'Latencia Prom. (s)',
          data: slowest.map((f) => Number((f.latencia_global_s || 0).toFixed(4))),
          backgroundColor: 'rgba(139, 124, 200, 0.78)',
          borderRadius: 6,
        },
        {
          label: 'Pico Máximo (s)',
          data: slowest.map((f) => Number(this.getFuncMaxLat(f).toFixed(4))),
          backgroundColor: 'rgba(229, 134, 152, 0.72)',
          borderRadius: 6,
        },
      ],
    };

    // Top 6 Tráfico (Paleta Pastel Elegante)
    const topTraffic = [...allFuncs]
      .sort((a, b) => (b.total_invocaciones || 0) - (a.total_invocaciones || 0))
      .slice(0, 6);

    this.invocationsChartData = {
      labels: topTraffic.map((f) => f.nombre_funcion),
      datasets: [
        {
          data: topTraffic.map((f) => f.total_invocaciones || 0),
          backgroundColor: [
            '#8b7cc8',
            '#7ec4cf',
            '#84c9a8',
            '#f3c287',
            '#e598a8',
            '#b8a9e8',
          ],
          borderColor: '#ffffff',
          borderWidth: 2,
        },
      ],
    };
  }

  public exportCSV(): void {
    const scope = this.activeScopeSignal();
    if (!scope || !scope.estadisticas_funciones?.length) return;

    const rows: any[] = [];
    for (const f of scope.estadisticas_funciones) {
      const vers = f.desglose_versiones?.length ? f.desglose_versiones : [null];
      for (const v of vers) {
        rows.push({
          Aplicación: f.aplicacion_origen || scope.aplicacion,
          Función: f.nombre_funcion,
          'Invocaciones Totales': f.total_invocaciones,
          'Latencia Global (s)': f.latencia_global_s,
          Versión: v?.version || 'N/D',
          Ejecuciones: v?.ejecuciones ?? f.total_invocaciones,
          'Latencia Prom (s)': v?.latencia_avg_s ?? f.latencia_global_s,
          'Latencia Máx (s)': v?.latencia_max_s ?? f.latencia_global_s,
          'Memoria Prom (KB)': v?.memoria_avg ?? 0,
          'CPU Prom (%)': v?.cpu_avg ?? 0,
        });
      }
    }

    const sep = ';';
    const keys = Object.keys(rows[0]);
    const csv =
      keys.join(sep) +
      '\n' +
      rows
        .map((r) =>
          keys.map((k) => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(sep),
        )
        .join('\n');

    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Monitor_APIs_${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
