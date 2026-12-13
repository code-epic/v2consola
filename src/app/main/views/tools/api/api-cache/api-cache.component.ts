import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
  ViewEncapsulation,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData } from 'chart.js';
import { CoreCommonModule } from '@core/common.module';
import { CoreDirectivesModule } from '@core/directives/directives';
import { CorePipesModule } from '@core/pipes/pipes.module';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
import {
  APICacheEntry,
  APICacheListResponse,
  ApiService,
} from '@services/apicore/api.service';
import { UtilService } from '@services/util/util.service';
import { DominioService } from '@services/seguridad/dominio.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-api-cache',
  templateUrl: './api-cache.component.html',
  styleUrls: ['./api-cache.component.scss'],
  encapsulation: ViewEncapsulation.None,
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    NgbModule,
    BaseChartDirective,
    CoreCommonModule,
    CoreDirectivesModule,
    CorePipesModule,
    ContentHeaderComponent,
  ],
})
export class ApiCacheComponent implements OnInit, OnDestroy {
  public contentHeader: any;

  // Datos de GET /v1/api/cache/apis
  public ttlMin: number = 0;
  public totalCached: number = 0;
  public cacheStats: Record<string, any> = {};
  public cachedApis: APICacheEntry[] = [];
  public isLoading: boolean = false;
  public isPurging: boolean = false;
  public lastRefreshAt: Date | null = null;

  // Filtros, búsqueda y paginación (10 elementos por página)
  public originFilter: 'all' | 'apicore' | 'sys-version' | 'expiring' = 'all';
  public searchTerm: string = '';
  public pageSize: number = 10;
  public currentPage: number = 1;

  // Auto-refresh y ticker local de 1s
  public autoRefreshEnabled: boolean = true;
  private _autoRefreshTimer: any = null;
  private _countdownTimer: any = null;

  // =========================================================================
  // Configuración de Gráficos (Paleta Sandra Morado Elegante)
  // =========================================================================
  public appDistChartData: ChartData<'doughnut'> = {
    labels: [],
    datasets: [
      {
        data: [],
        backgroundColor: [
          '#6e5fa8',
          '#8b7cc8',
          '#a79be0',
          '#5b537d',
          '#c4b8f0',
          '#475569',
          '#7c6fb8',
        ],
        borderColor: '#ffffff',
        borderWidth: 2,
      },
    ],
  };

  public appDistChartOptions: ChartConfiguration<'doughnut'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    cutout: '64%',
    plugins: {
      legend: {
        position: 'right',
        labels: {
          boxWidth: 11,
          padding: 12,
          color: '#475569',
          font: { size: 11, weight: 600 },
        },
      },
    },
  };

  public ttlBarChartData: ChartData<'bar'> = {
    labels: [],
    datasets: [
      {
        label: 'Segundos restantes',
        data: [],
        backgroundColor: [],
        borderRadius: 6,
        barThickness: 16,
      },
    ],
  };

  public ttlBarChartOptions: ChartConfiguration<'bar'>['options'] = {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (ctx) => `${ctx.parsed.x ?? 0}s restantes en RAM`,
        },
      },
    },
    scales: {
      x: {
        beginAtZero: true,
        grid: { color: '#f1f5f9' },
        ticks: { color: '#64748b', font: { size: 11 } },
      },
      y: {
        grid: { display: false },
        ticks: { color: '#334155', font: { size: 11, weight: 600 } },
      },
    },
  };

  constructor(
    private apiService: ApiService,
    private utilservice: UtilService,
    private cdr: ChangeDetectorRef,
    public dominioService: DominioService,
  ) {}

  public canWriteApiDominio(entry: APICacheEntry): boolean {
    return this.dominioService.canWriteApp(entry?.aplicacion, 'GESTION_API');
  }

  public get canPurgeAllDominio(): boolean {
    if (!this.dominioService.hasDominio()) return true;
    if (!this.dominioService.canWriteAny('GESTION_API')) return false;
    return this.cachedApis.every((e) => this.canWriteApiDominio(e));
  }

  ngOnInit(): void {
    this.contentHeader = {
      headerTitle: 'Monitor Caché de APIs',
      actionButton: false,
      breadcrumb: {
        type: '',
        links: [
          { name: 'Principal', isLink: true, link: '/home' },
          { name: 'Aplicaciones API', isLink: true, link: '/tools/applications' },
          { name: 'Monitor Caché RAM', isLink: false },
        ],
      },
    };

    this.cargarCache();
    this.iniciarTimers();
  }

  ngOnDestroy(): void {
    this.detenerTimers();
  }

  // =========================================================================
  // Carga y Timers
  // =========================================================================

  public cargarCache(silent: boolean = false): void {
    if (!silent) {
      this.isLoading = true;
      this.cdr.markForCheck();
    }

    this.apiService.ListarCacheAPIs().subscribe({
      next: (res: APICacheListResponse) => {
        this.isLoading = false;
        this.ttlMin = Number(res?.ttl_min ?? 0);
        this.cacheStats = res?.stats && typeof res.stats === 'object' ? res.stats : {};
        const rawApis = Array.isArray(res?.apis)
          ? res.apis.map((item) => ({
              ...item,
              segundos_restantes: Math.max(0, Number(item?.segundos_restantes ?? 0)),
            }))
          : [];
        this.cachedApis = this.dominioService.filterByDominio(
          rawApis,
          (item) => item?.aplicacion,
          'GESTION_API',
        );
        this.totalCached = this.dominioService.hasDominio()
          ? this.cachedApis.length
          : Number(res?.total ?? this.cachedApis.length);
        this.lastRefreshAt = new Date();
        this.actualizarGraficos();
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoading = false;
        if (!silent) {
          const msg =
            err?.error?.msj ||
            err?.error?.message ||
            (typeof err?.error === 'string' ? err.error : '') ||
            'No se pudo consultar la caché de APIs en memoria.';
          this.utilservice.AlertMini('top-end', 'error', msg, 4000);
        }
        this.cdr.detectChanges();
      },
    });
  }

  public toggleAutoRefresh(): void {
    this.autoRefreshEnabled = !this.autoRefreshEnabled;
    if (this.autoRefreshEnabled) {
      this.cargarCache(true);
    }
    this.cdr.detectChanges();
  }

  private iniciarTimers(): void {
    this.detenerTimers();

    // Decremento suave cada 1s para TTL en vivo
    this._countdownTimer = setInterval(() => {
      if (this.cachedApis.length === 0) return;
      let expiredAny = false;
      for (const item of this.cachedApis) {
        if (item.segundos_restantes > 0) {
          item.segundos_restantes--;
          if (item.segundos_restantes === 0) {
            expiredAny = true;
          }
        }
      }
      if (expiredAny && this.autoRefreshEnabled) {
        this.cargarCache(true);
      } else {
        this.cdr.detectChanges();
      }
    }, 1000);

    // Sincronización periódica con el servidor cada 15s
    this._autoRefreshTimer = setInterval(() => {
      if (this.autoRefreshEnabled && !this.isLoading && !this.isPurging) {
        this.cargarCache(true);
      }
    }, 15000);
  }

  private detenerTimers(): void {
    if (this._countdownTimer) {
      clearInterval(this._countdownTimer);
      this._countdownTimer = null;
    }
    if (this._autoRefreshTimer) {
      clearInterval(this._autoRefreshTimer);
      this._autoRefreshTimer = null;
    }
  }

  // =========================================================================
  // Getters de Métricas y Filtrado
  // =========================================================================

  public get coreCount(): number {
    return this.cachedApis.filter((a) => a.origen === 'apicore').length;
  }

  public get versionedCount(): number {
    return this.cachedApis.filter((a) => a.origen === 'sys-version').length;
  }

  public get expiringSoonCount(): number {
    return this.cachedApis.filter((a) => a.segundos_restantes > 0 && a.segundos_restantes <= 30).length;
  }

  public get uniqueAppsCount(): number {
    const set = new Set(
      this.cachedApis
        .map((a) => String(a.aplicacion || '').trim())
        .filter((v) => v.length > 0),
    );
    return set.size;
  }

  public get uniqueDriversCount(): number {
    const set = new Set(
      this.cachedApis
        .map((a) => String(a.driver || '').trim())
        .filter((v) => v.length > 0),
    );
    return set.size;
  }

  public get statsHits(): number {
    return Number(this.cacheStats?.hits ?? this.cacheStats?.Hits ?? 0);
  }

  public get statsMisses(): number {
    return Number(this.cacheStats?.misses ?? this.cacheStats?.Misses ?? 0);
  }

  public get statsTotalKeys(): number {
    return Number(
      this.cacheStats?.items ??
        this.cacheStats?.entries ??
        this.cacheStats?.size ??
        this.cacheStats?.count ??
        this.cacheStats?.total ??
        this.totalCached,
    );
  }

  public get hitRatioPercent(): number {
    const total = this.statsHits + this.statsMisses;
    if (total <= 0) return 0;
    return Math.round((this.statsHits / total) * 1000) / 10;
  }

  public get filteredApis(): APICacheEntry[] {
    let list = this.cachedApis;

    if (this.originFilter === 'apicore') {
      list = list.filter((a) => a.origen === 'apicore');
    } else if (this.originFilter === 'sys-version') {
      list = list.filter((a) => a.origen === 'sys-version');
    } else if (this.originFilter === 'expiring') {
      list = list.filter((a) => a.segundos_restantes <= 30);
    }

    const q = this.searchTerm.trim().toLowerCase();
    if (!q) return list;

    return list.filter((a) =>
      `${a.funcion || ''} ${a.version || ''} ${a.aplicacion || ''} ${a.driver || ''} ${a.coleccion || ''} ${a.clave || ''}`
        .toLowerCase()
        .includes(q),
    );
  }

  public setOriginFilter(
    filter: 'all' | 'apicore' | 'sys-version' | 'expiring',
  ): void {
    this.originFilter = filter;
    this.currentPage = 1;
  }

  public onSearchChange(): void {
    this.currentPage = 1;
  }

  public get paginatedApis(): APICacheEntry[] {
    const list = this.filteredApis;
    if (list.length === 0) return [];
    const totalPages = Math.max(1, Math.ceil(list.length / this.pageSize));
    if (this.currentPage > totalPages) {
      this.currentPage = totalPages;
    }
    if (this.currentPage < 1) {
      this.currentPage = 1;
    }
    const start = (this.currentPage - 1) * this.pageSize;
    return list.slice(start, start + this.pageSize);
  }

  public get pageRangeStart(): number {
    if (this.filteredApis.length === 0) return 0;
    return (this.currentPage - 1) * this.pageSize + 1;
  }

  public get pageRangeEnd(): number {
    return Math.min(this.currentPage * this.pageSize, this.filteredApis.length);
  }

  public getTtlPercent(entry: APICacheEntry): number {
    const maxSec = Math.max(1, (this.ttlMin || 2) * 60);
    const pct = (Number(entry.segundos_restantes || 0) / maxSec) * 100;
    return Math.max(0, Math.min(100, Math.round(pct)));
  }

  public getTtlColorClass(entry: APICacheEntry): string {
    const pct = this.getTtlPercent(entry);
    if (pct <= 20) return 'ttl-low';
    if (pct <= 50) return 'ttl-mid';
    return 'ttl-high';
  }

  public formatSeconds(sec: number): string {
    const s = Math.max(0, Math.floor(Number(sec || 0)));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    if (m > 0) {
      return `${m}m ${String(rem).padStart(2, '0')}s`;
    }
    return `${rem}s`;
  }

  public getInvalidateTarget(entry: APICacheEntry): string {
    if (entry.origen === 'sys-version' && entry.version) {
      return `${entry.funcion}@${entry.version}`;
    }
    return entry.funcion;
  }

  // =========================================================================
  // Actualización de Gráficos
  // =========================================================================

  private actualizarGraficos(): void {
    // 1. Doughnut: Distribución por Aplicación
    const appCounts = new Map<string, number>();
    for (const item of this.cachedApis) {
      const appKey = String(item.aplicacion || 'Sin aplicación').trim();
      appCounts.set(appKey, (appCounts.get(appKey) || 0) + 1);
    }
    const sortedApps = Array.from(appCounts.entries()).sort((a, b) => b[1] - a[1]);
    this.appDistChartData = {
      labels: sortedApps.map(([k]) => k),
      datasets: [
        {
          data: sortedApps.map(([, v]) => v),
          backgroundColor: [
            '#6e5fa8',
            '#8b7cc8',
            '#a79be0',
            '#5b537d',
            '#c4b8f0',
            '#475569',
            '#7c6fb8',
          ],
          borderColor: '#ffffff',
          borderWidth: 2,
        },
      ],
    };

    // 2. Bar Horizontal: Top 10 APIs con mayor tiempo restante en RAM
    const topApis = [...this.cachedApis]
      .sort((a, b) => b.segundos_restantes - a.segundos_restantes)
      .slice(0, 10);

    const maxSec = Math.max(1, (this.ttlMin || 2) * 60);
    this.ttlBarChartData = {
      labels: topApis.map((a) =>
        a.version ? `${a.funcion}@${a.version}` : a.funcion,
      ),
      datasets: [
        {
          label: 'Segundos restantes',
          data: topApis.map((a) => a.segundos_restantes),
          backgroundColor: topApis.map((a) => {
            const pct = (a.segundos_restantes / maxSec) * 100;
            if (pct <= 20) return '#ef4444';
            if (pct <= 50) return '#f59e0b';
            return '#6e5fa8';
          }),
          borderRadius: 6,
          barThickness: 16,
        },
      ],
    };
  }

  // =========================================================================
  // Acciones de Liberación / Purga con Modales de Confirmación
  // =========================================================================

  public confirmarInvalidarApi(entry: APICacheEntry): void {
    if (!this.canWriteApiDominio(entry)) {
      this.utilservice.AlertMini('top-end', 'warning', 'Tu dominio es de solo lectura para esta aplicación.', 3200);
      return;
    }
    const target = this.getInvalidateTarget(entry);
    Swal.fire({
      title: '¿Liberar API de la caché RAM?',
      text: `Se invalidará "${target}" (${entry.origen}). La próxima invocación recargará su definición desde base de datos.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, invalidar',
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-danger',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((res) => {
      if (!res.isConfirmed) return;

      this.isPurging = true;
      this.cdr.detectChanges();

      this.apiService.LimpiarCacheAPIs(target).subscribe({
        next: (resp: any) => {
          this.isPurging = false;
          const msg = resp?.Msj || resp?.msj || `Caché invalidado para ${target}`;
          this.utilservice.AlertMini('top-end', 'success', msg, 3000);
          this.cargarCache(true);
        },
        error: (err) => {
          this.isPurging = false;
          const msg =
            err?.error?.msj ||
            err?.error?.message ||
            'No se pudo invalidar la API en caché.';
          this.utilservice.AlertMini('top-end', 'error', msg, 4000);
          this.cdr.detectChanges();
        },
      });
    });
  }

  public confirmarPurgarTodo(): void {
    if (!this.canPurgeAllDominio) {
      this.utilservice.AlertMini('top-end', 'warning', 'Tu dominio no autoriza purgar toda la memoria caché.', 3200);
      return;
    }
    if (this.cachedApis.length === 0) return;

    Swal.fire({
      title: '¿Purgar toda la caché de APIs?',
      text: `Se eliminarán de memoria RAM las ${this.cachedApis.length} definiciones cacheadas (apicore y sys-version).`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, limpiar memoria',
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-danger',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((res) => {
      if (!res.isConfirmed) return;

      this.isPurging = true;
      this.cdr.detectChanges();

      this.apiService.LimpiarCacheAPIs().subscribe({
        next: (resp: any) => {
          this.isPurging = false;
          const msg = resp?.Msj || resp?.msj || 'Caché de APIs purgado completamente';
          this.utilservice.AlertMini('top-end', 'success', msg, 3000);
          this.cargarCache(true);
        },
        error: (err) => {
          this.isPurging = false;
          const msg =
            err?.error?.msj ||
            err?.error?.message ||
            'No se pudo purgar la memoria caché.';
          this.utilservice.AlertMini('top-end', 'error', msg, 4000);
          this.cdr.detectChanges();
        },
      });
    });
  }
}
