import {
  Component,
  OnInit,
  OnDestroy,
  ViewChild,
  ViewEncapsulation,
  ChangeDetectorRef,
  signal,
  computed,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { NgbModule, NgbModal, NgbModalConfig } from '@ng-bootstrap/ng-bootstrap';
import {
  NgxDatatableModule,
  ColumnMode,
  DatatableComponent,
} from '@swimlane/ngx-datatable';
import { CoreCommonModule } from '@core/common.module';
import { CoreDirectivesModule } from '@core/directives/directives';
import { CorePipesModule } from '@core/pipes/pipes.module';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
import { SandraHelpDotComponent } from 'app/layout/components/sandra-help-dot/sandra-help-dot.component';
import { Subscription, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import {
  ApiService,
  ResumenRecognitionTools,
  BinarioToolInfo,
  AnalisisUsoTool,
  RecognitionToolDetailResponse,
} from '@services/apicore/api.service';
import { WsocketsService } from '@services/websockets/wsockets.service';
import { TaskService } from '@services/apicore/task.service';
import Swal from 'sweetalert2';

export interface TaskProcessRow {
  pid: string;
  programa: string;
  argumento: string;
  usuario: string;
  tiempo: string;
  estatus: boolean;
  estatusTexto?: string;
  origen: 'SO' | 'SANDRA' | 'LOCAL';
  cpu?: number;
  mem?: string;
  rawPid?: number;
}

@Component({
  selector: 'app-task-monitor',
  templateUrl: './task-monitor.component.html',
  styleUrls: ['./task-monitor.component.scss'],
  encapsulation: ViewEncapsulation.None,
  providers: [NgbModalConfig, NgbModal],
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterModule,
    NgbModule,
    NgxDatatableModule,
    CoreCommonModule,
    CoreDirectivesModule,
    CorePipesModule,
    ContentHeaderComponent,
    SandraHelpDotComponent,
  ],
})
export class TaskMonitorComponent implements OnInit, OnDestroy {
  @ViewChild(DatatableComponent) table: DatatableComponent;

  public contentHeader: object;
  public ColumnMode = ColumnMode;

  // Navigation Tab: 'procesos' | 'herramientas'
  private _activeTab = signal<'procesos' | 'herramientas'>('procesos');
  get activeTab() {
    return this._activeTab();
  }

  // ==========================================
  // TAB 1: Procesos (sys-task / WebSocket PID)
  // ==========================================
  searchValueCtrl = new FormControl('');
  private _processSearch = signal<string>('');
  private _processStatusFilter = signal<'ALL' | 'RUNNING' | 'DONE'>('ALL');
  get processStatusFilter() {
    return this._processStatusFilter();
  }

  basicSelectedOptionCtrl = new FormControl(10);
  get basicSelectedOption() {
    return Number(this.basicSelectedOptionCtrl.value) || 10;
  }

  public processPage: number = 1;
  public processPageSize: number = 10;
  public readonly processPageSizeOptions: number[] = [10, 20, 35, 50];

  get pagedProcesses(): TaskProcessRow[] {
    const list = this.rowData;
    const maxP = Math.max(1, Math.ceil(list.length / this.processPageSize));
    if (this.processPage > maxP) this.processPage = 1;
    const start = (this.processPage - 1) * this.processPageSize;
    return list.slice(start, start + this.processPageSize);
  }

  get processPageStart(): number {
    return this.rowData.length > 0 ? (this.processPage - 1) * this.processPageSize + 1 : 0;
  }

  get processPageEnd(): number {
    return Math.min(this.processPage * this.processPageSize, this.rowData.length);
  }

  setProcessPageSize(size: number): void {
    this.processPageSize = size;
    this.basicSelectedOptionCtrl.setValue(size, { emitEvent: false });
    this.processPage = 1;
  }

  onProcessPageChange(page: number): void {
    this.processPage = page;
  }

  private _isLoading = signal<boolean>(false);
  get isLoading() {
    return this._isLoading();
  }

  private _allProcesses = signal<TaskProcessRow[]>([]);

  public processKpisSignal = computed(() => {
    const list = this._allProcesses();
    const running = list.filter((p) => p.estatus).length;
    return {
      total: list.length,
      running,
      done: list.length - running,
    };
  });
  get processKpis() {
    return this.processKpisSignal();
  }

  public filteredProcessesSignal = computed<TaskProcessRow[]>(() => {
    const list = this._allProcesses();
    const term = this._processSearch().toLowerCase().trim();
    const status = this._processStatusFilter();

    return list.filter((p) => {
      if (status === 'RUNNING' && !p.estatus) return false;
      if (status === 'DONE' && p.estatus) return false;
      if (!term) return true;
      return (
        (p.pid || '').toLowerCase().includes(term) ||
        (p.programa || '').toLowerCase().includes(term) ||
        (p.argumento || '').toLowerCase().includes(term) ||
        (p.usuario || '').toLowerCase().includes(term)
      );
    });
  });
  get rowData(): TaskProcessRow[] {
    return this.filteredProcessesSignal();
  }

  // ==========================================
  // TAB 2: Herramientas Sandra (recognition/tools)
  // ==========================================
  toolSearchCtrl = new FormControl('');
  private _toolSearch = signal<string>('');
  private _onlyActiveTools = signal<boolean>(false);
  get onlyActiveTools() {
    return this._onlyActiveTools();
  }

  private _loadingTools = signal<boolean>(false);
  get loadingTools() {
    return this._loadingTools();
  }

  private _toolsError = signal<string>('');
  get toolsError() {
    return this._toolsError();
  }

  private _toolsResumen = signal<ResumenRecognitionTools | null>(null);
  get toolsResumen() {
    return this._toolsResumen();
  }

  public filteredToolsSignal = computed<BinarioToolInfo[]>(() => {
    const resumen = this._toolsResumen();
    const list = resumen?.herramientas || [];
    const term = this._toolSearch().toLowerCase().trim();
    const onlyAct = this._onlyActiveTools();

    return list
      .filter((t) => {
        if (onlyAct && !t.activo) return false;
        if (!term) return true;
        return (
          (t.nombre || '').toLowerCase().includes(term) ||
          (t.ruta || '').toLowerCase().includes(term) ||
          (t.funciones_plataforma || []).some((fn) =>
            (fn.nombre || '').toLowerCase().includes(term),
          )
        );
      })
      .sort((a, b) => {
        if (a.activo !== b.activo) return a.activo ? -1 : 1;
        if (a.activo && b.activo) {
          const timeDiff =
            (b.tiempo_activo_max_seg || b.tiempo_activo_total_seg || 0) -
            (a.tiempo_activo_max_seg || a.tiempo_activo_total_seg || 0);
          if (timeDiff !== 0) return timeDiff;
          if ((b.instancias_activas || 0) !== (a.instancias_activas || 0)) {
            return (b.instancias_activas || 0) - (a.instancias_activas || 0);
          }
        }
        if (a.ejecutable !== b.ejecutable) return a.ejecutable ? -1 : 1;
        return (a.nombre || '').localeCompare(b.nombre || '');
      });
  });
  get filteredTools(): BinarioToolInfo[] {
    return this.filteredToolsSignal();
  }

  // Detalle / Análisis de Uso de Herramienta
  private _loadingDetail = signal<boolean>(false);
  get loadingDetail() {
    return this._loadingDetail();
  }

  private _selectedTool = signal<BinarioToolInfo | null>(null);
  get selectedTool() {
    return this._selectedTool();
  }

  private _selectedToolUsage = signal<AnalisisUsoTool | null>(null);
  get selectedToolUsage() {
    return this._selectedToolUsage();
  }

  private _detailSubTab = signal<'procesos' | 'funciones' | 'uso'>('uso');
  get detailSubTab() {
    return this._detailSubTab();
  }

  private _lastDetailSync = signal<Date | null>(null);
  get lastDetailSync() {
    return this._lastDetailSync();
  }

  private subs: Subscription[] = [];

  constructor(
    private route: ActivatedRoute,
    private taskService: TaskService,
    private msjService: WsocketsService,
    private apiService: ApiService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.contentHeader = {
      headerTitle: 'Monitoreo de Procesos',
      actionButton: true,
      breadcrumb: {
        type: '',
        links: [
          { name: 'Home', isLink: true, link: '/home' },
          { name: 'Tareas', isLink: false },
          { name: 'Monitoreo de Procesos', isLink: false },
        ],
      },
    };

    this.subs.push(
      this.route.queryParams.subscribe((params) => {
        if (params['tab'] === 'herramientas') {
          this.setTab('herramientas');
        }
      }),
      this.searchValueCtrl.valueChanges.subscribe((val) => {
        this._processSearch.set(val || '');
        this.processPage = 1;
        if (this.table) this.table.offset = 0;
        this.cdr.markForCheck();
      }),
      this.toolSearchCtrl.valueChanges.subscribe((val) => {
        this._toolSearch.set(val || '');
        this.cdr.markForCheck();
      }),
    );

    this.initProcess();
    this.escucharPID();
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
  }

  setTab(tab: 'procesos' | 'herramientas') {
    this._activeTab.set(tab);
    if (tab === 'herramientas' && !this._toolsResumen() && !this._loadingTools()) {
      this.cargarHerramientas();
    }
  }

  setProcessStatusFilter(filter: 'ALL' | 'RUNNING' | 'DONE') {
    this._processStatusFilter.set(filter);
    this.processPage = 1;
    if (this.table) this.table.offset = 0;
  }

  escucharPID() {
    this.subs.push(
      this.msjService.lstpid$.subscribe((pid) => {
        if (pid && !pid.estatus && pid.id) {
          this.buscarElemento(pid.id);
        }
      }),
    );
  }

  private formatSecondsHuman(seg: number): string {
    const s = Math.max(0, Math.round(Number(seg) || 0));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    if (m < 60) return `${m}m ${rem}s`;
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m`;
  }

  async initProcess() {
    this._isLoading.set(true);
    try {
      // 1. Cargar en paralelo: procesos vivos del SO (recognition/tools), historial real de Sandra (recognition/usage) y tareas locales (IndexedDB)
      const [remoteData, localRows] = await Promise.all([
        new Promise<{ toolsRes: any; usageRes: any }>((resolve) => {
          forkJoin({
            toolsRes: this.apiService.GetRecognitionTools().pipe(catchError(() => of(null))),
            usageRes: this.apiService.GetRecognitionToolUsage('all', 80).pipe(catchError(() => of(null))),
          }).subscribe({
            next: (res) => resolve(res),
            error: () => resolve({ toolsRes: null, usageRes: null }),
          });
        }),
        this.cargarTareasLocalesIDB(),
      ]);

      const combined: TaskProcessRow[] = [];
      const seenKeys = new Set<string>();

      // A) Procesos activos en vivo del SO desde recognition/tools
      const toolsPayload: ResumenRecognitionTools | null =
        remoteData.toolsRes?.contenido ?? remoteData.toolsRes?.Contenido ?? remoteData.toolsRes;
      if (toolsPayload && Array.isArray(toolsPayload.herramientas)) {
        this._toolsResumen.set(toolsPayload);
        for (const tool of toolsPayload.herramientas) {
          for (const proc of tool.procesos || []) {
            const key = `SO-${proc.pid}`;
            if (seenKeys.has(key)) continue;
            seenKeys.add(key);
            combined.push({
              pid: String(proc.pid),
              rawPid: proc.pid,
              programa: tool.nombre || 'binario',
              argumento: proc.comando || tool.ruta || '---',
              usuario: proc.usuario_so || 'sandra',
              tiempo: proc.tiempo_activo || 'En ejecución',
              estatus: true,
              estatusTexto: proc.estado || 'En Proceso',
              origen: 'SO',
              cpu: proc.cpu_porcentaje,
              mem: proc.mem_humana,
            });
          }
        }
      }

      // B) Historial real de ejecuciones en Sandra (recognition/usage)
      const usagePayload: AnalisisUsoTool | null =
        remoteData.usageRes?.contenido ?? remoteData.usageRes?.Contenido ?? remoteData.usageRes;
      if (usagePayload && Array.isArray(usagePayload.ultimas_ejecuciones)) {
        for (const ej of usagePayload.ultimas_ejecuciones) {
          const shortId = (ej.id || '').substring(0, 8) || '---';
          const key = `SANDRA-${ej.id || shortId}`;
          if (seenKeys.has(key)) continue;
          seenKeys.add(key);
          const isRunning =
            ej.estatus === 0 ||
            String(ej.estatus_texto || '').toLowerCase().includes('proceso') ||
            String(ej.estatus_texto || '').toLowerCase().includes('ejecuci');
          const argParts = [ej.ip, ej.peso_humano].filter(Boolean);
          combined.push({
            pid: shortId,
            programa: ej.documento || 'Tarea Sandra',
            argumento: argParts.length ? argParts.join(' · ') : (ej.inicio || '---'),
            usuario: ej.usuario || 'sistema',
            tiempo:
              ej.segundos != null && ej.segundos > 0
                ? this.formatSecondsHuman(ej.segundos)
                : isRunning
                  ? 'En ejecución'
                  : (ej.fin || ej.inicio || '---'),
            estatus: isRunning,
            estatusTexto: ej.estatus_texto || (isRunning ? 'En Proceso' : 'Finalizado'),
            origen: 'SANDRA',
          });
        }
      }

      // C) Tareas locales registradas en IndexedDB
      for (const lr of localRows) {
        const key = `LOCAL-${lr.pid}-${lr.programa}`;
        if (seenKeys.has(key)) continue;
        seenKeys.add(key);
        combined.push(lr);
      }

      // Ordenar: procesos activos primero (SO primero), luego historial
      combined.sort((a, b) => {
        if (a.estatus !== b.estatus) return a.estatus ? -1 : 1;
        if (a.origen !== b.origen) {
          const w = (o: string) => (o === 'SO' ? 0 : o === 'SANDRA' ? 1 : 2);
          return w(a.origen) - w(b.origen);
        }
        return 0;
      });

      this._allProcesses.set(combined);
    } catch (error) {
      console.error('[TaskMonitor] Error cargando procesos:', error);
    } finally {
      this._isLoading.set(false);
      this.cdr.markForCheck();
    }
  }

  private async cargarTareasLocalesIDB(): Promise<TaskProcessRow[]> {
    try {
      const lst = await this.taskService.keys();
      if (!lst || lst.length === 0) return [];
      const items = await Promise.all(
        lst.map(async (e: any) => {
          const data = await this.taskService.get(e);
          if (!data) return null;
          return {
            pid: String(data.id || e || '').substring(0, 8),
            programa: data.funcion || '---',
            argumento: data.nombre || '---',
            usuario: data.usuario || 'sistema',
            tiempo:
              data.fin == undefined
                ? 'En ejecución'
                : new Date(data.fin).toUTCString().substring(0, 16),
            estatus: !!data.estatus,
            estatusTexto: data.estatus ? 'En Proceso' : 'Finalizado',
            origen: 'LOCAL',
          } as TaskProcessRow;
        }),
      );
      return items.filter((x): x is TaskProcessRow => x !== null);
    } catch {
      return [];
    }
  }

  public finalizarProcesoFila(row: TaskProcessRow): void {
    if (!row?.rawPid || !row?.programa) return;
    Swal.fire({
      title: `¿Finalizar proceso PID ${row.rawPid}?`,
      html: `Se enviará señal <strong>SIGTERM</strong> al binario <code>${row.programa}</code>.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, finalizar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#c4546b',
      cancelButtonColor: '#8c85a6',
    }).then((res) => {
      if (!res.isConfirmed) return;
      this._killingPid.set(row.rawPid!);
      this.apiService.KillRecognitionToolPid(row.programa, row.rawPid!, { forzar: false }).subscribe({
        next: () => {
          this._killingPid.set(null);
          this.initProcess();
        },
        error: () => {
          this._killingPid.set(null);
          this.cdr.markForCheck();
        },
      });
    });
  }

  buscarElemento(pid: string) {
    const prefix = pid.substring(0, 6);
    this._allProcesses.update((list) =>
      list.map((e) =>
        e.pid === prefix
          ? {
              ...e,
              tiempo: new Date().toUTCString().substring(0, 16),
              estatus: false,
            }
          : e,
      ),
    );
    this.cdr.markForCheck();
  }

  // ==========================================
  // Métodos Recognition Tools (Sandra API)
  // ==========================================
  cargarHerramientas() {
    this._loadingTools.set(true);
    this._toolsError.set('');

    this.apiService.GetRecognitionTools().subscribe({
      next: (res: any) => {
        this._loadingTools.set(false);
        const payload: ResumenRecognitionTools =
          res?.contenido ?? res?.Contenido ?? res;
        if (payload && Array.isArray(payload.herramientas)) {
          this._toolsResumen.set(payload);
        } else {
          this._toolsResumen.set(null);
          this._toolsError.set(
            res?.msj ||
              res?.Msj ||
              'La respuesta de recognition/tools no contiene herramientas.',
          );
        }
        this.cdr.markForCheck();
      },
      error: (err) => {
        this._loadingTools.set(false);
        this._toolsError.set(
          err?.error?.msj ||
            err?.error?.Msj ||
            'No se pudo consultar el servicio recognition/tools en Sandra.',
        );
        console.error('[TaskMonitor] Error recognition/tools:', err);
        this.cdr.markForCheck();
      },
    });
  }

  toggleOnlyActiveTools() {
    this._onlyActiveTools.update((v) => !v);
  }

  setDetailSubTab(tab: 'procesos' | 'funciones' | 'uso') {
    this._detailSubTab.set(tab);
  }

  verDetalleHerramienta(tool: BinarioToolInfo, preserveTab: boolean = false) {
    this._selectedTool.set(tool);
    if (!preserveTab) {
      this._selectedToolUsage.set(null);
      this._detailSubTab.set(tool.activo ? 'procesos' : 'uso');
    }
    this._loadingDetail.set(true);

    this.apiService.GetRecognitionToolDetail(tool.nombre).subscribe({
      next: (res: any) => {
        this._loadingDetail.set(false);
        this._lastDetailSync.set(new Date());
        const detail: RecognitionToolDetailResponse =
          res?.contenido ?? res?.Contenido ?? res;
        if (detail?.herramienta) {
          this._selectedTool.set(detail.herramienta);
          this._toolsResumen.update((curr) => {
            if (!curr) return curr;
            const herramientas = curr.herramientas.map((h) =>
              h.nombre === detail.herramienta.nombre ? detail.herramienta : h,
            );
            const activos = herramientas.filter((h) => h.activo).length;
            const cpuTotal = Number(
              herramientas
                .reduce((acc, h) => acc + (h.activo ? h.cpu_total_porcentaje : 0), 0)
                .toFixed(2),
            );
            const memTotalKB = herramientas.reduce(
              (acc, h) => acc + (h.activo ? h.mem_total_kb : 0),
              0,
            );
            return {
              ...curr,
              herramientas,
              activos,
              inactivos: herramientas.length - activos,
              cpu_total_porcentaje: cpuTotal,
              mem_total_kb: memTotalKB,
            };
          });
        }
        if (detail?.uso) {
          this._selectedToolUsage.set(detail.uso);
        }
        this.cdr.markForCheck();
      },
      error: (err) => {
        this._loadingDetail.set(false);
        console.error('[TaskMonitor] Error detalle tool:', err);
        this.cdr.markForCheck();
      },
    });
  }

  verUsoGlobal() {
    this._selectedTool.set(null);
    this._loadingDetail.set(true);
    this._detailSubTab.set('uso');

    this.apiService.GetRecognitionToolUsage('all', 50).subscribe({
      next: (res: any) => {
        this._loadingDetail.set(false);
        this._lastDetailSync.set(new Date());
        const uso: AnalisisUsoTool = res?.contenido ?? res?.Contenido ?? res;
        if (uso) {
          this._selectedToolUsage.set(uso);
        }
        this.cdr.markForCheck();
      },
      error: (err) => {
        this._loadingDetail.set(false);
        console.error('[TaskMonitor] Error uso global:', err);
        this.cdr.markForCheck();
      },
    });
  }

  refrescarDetalle() {
    const tool = this._selectedTool();
    if (tool) {
      this.verDetalleHerramienta(tool, true);
    } else if (this._selectedToolUsage()) {
      this.verUsoGlobal();
    }
  }

  private _killingPid = signal<number | null>(null);
  get killingPid() { return this._killingPid(); }

  detenerProcesoPid(proc: any) {
    const tool = this._selectedTool();
    if (!tool || !proc?.pid) return;

    const pidNum = Number(proc.pid);
    Swal.fire({
      title: `¿Detener proceso PID ${pidNum}?`,
      html: `
        <div style="text-align:left; font-size:0.84rem; color:#4b5563;">
          <p style="margin:0 0 10px 0; text-align:center; color:#64748b;">
            Se enviará una señal de terminación segura al proceso del binario <strong style="color:#5b4c91;">${tool.nombre}</strong>.
          </p>
          <div style="background:#faf9fd; border:1px solid #e3dff2; border-radius:10px; padding:10px 12px; margin-bottom:10px;">
            <div style="display:flex; justify-content:space-between; gap:8px;">
              <span style="color:#6b7280; font-weight:600;">PID / Usuario SO:</span>
              <span style="color:#1f2937; font-weight:700; font-family:monospace;">${pidNum} · ${proc.usuario_so || '---'}</span>
            </div>
            <div style="display:flex; justify-content:space-between; gap:8px; padding-top:6px; margin-top:6px; border-top:1px dashed #e5e2f0;">
              <span style="color:#6b7280; font-weight:600;">Recursos:</span>
              <span style="color:#1f2937; font-weight:600;">CPU ${proc.cpu_porcentaje ?? 0}% · Mem ${proc.mem_humana || '---'}</span>
            </div>
            <div style="padding-top:6px; margin-top:6px; border-top:1px dashed #e5e2f0;">
              <div style="color:#6b7280; font-weight:600; margin-bottom:2px;">Comando:</div>
              <div style="font-family:monospace; font-size:0.75rem; color:#334155; word-break:break-all;">${proc.comando || tool.nombre}</div>
            </div>
          </div>
          <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:0.8rem; color:#844453; background:#f8f1f3; border:1px solid #e4cdd3; border-radius:8px; padding:8px 10px; margin:0;">
            <input type="checkbox" id="swal-kill-force-tm" style="width:15px; height:15px; accent-color:#844453;" />
            <span><strong>Forzar cierre inmediato (SIGKILL)</strong> · Por defecto envía SIGTERM</span>
          </label>
        </div>
      `,
      icon: 'warning',
      iconColor: '#844453',
      showCancelButton: true,
      confirmButtonText: 'Detener proceso',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
      focusCancel: true,
      preConfirm: () => {
        const chk = document.getElementById('swal-kill-force-tm') as HTMLInputElement | null;
        return { forzar: Boolean(chk?.checked) };
      },
    }).then((result) => {
      if (!result.isConfirmed) return;
      const forzar = Boolean(result.value?.forzar);
      this._killingPid.set(pidNum);
      this.cdr.markForCheck();

      this.apiService.KillRecognitionToolPid(tool.nombre, pidNum, { forzar }).subscribe({
        next: (res: any) => {
          this._killingPid.set(null);
          const msj =
            res?.msj ||
            res?.Msj ||
            `Señal ${forzar ? 'SIGKILL' : 'SIGTERM'} enviada al PID ${pidNum} (${tool.nombre})`;
          Swal.fire({
            toast: true,
            position: 'top-end',
            icon: 'success',
            iconColor: '#6e5fa8',
            showConfirmButton: false,
            timer: 3600,
            timerProgressBar: true,
            background: '#ffffff',
            html: `
              <div style="text-align:left; font-size:0.82rem; line-height:1.4; color:#4b5563;">
                <div style="font-weight:700; color:#5b4c91; margin-bottom:2px;">Proceso detenido</div>
                <div style="font-size:0.76rem; color:#64748b;">${msj}</div>
              </div>
            `,
          });
          setTimeout(() => {
            this.verDetalleHerramienta(tool, true);
            this.cargarHerramientas();
          }, 450);
          this.cdr.markForCheck();
        },
        error: (err) => {
          this._killingPid.set(null);
          const errMsg =
            err?.error?.msj ||
            err?.error?.Msj ||
            `No se pudo detener el PID ${pidNum} en el servidor.`;
          Swal.fire({
            toast: true,
            position: 'top-end',
            icon: 'error',
            showConfirmButton: false,
            timer: 4500,
            timerProgressBar: true,
            background: '#ffffff',
            html: `
              <div style="text-align:left; font-size:0.82rem; line-height:1.4; color:#4b5563;">
                <div style="font-weight:700; color:#844453; margin-bottom:2px;">Error al detener PID ${pidNum}</div>
                <div style="font-size:0.76rem; color:#64748b;">${errMsg}</div>
              </div>
            `,
          });
          this.cdr.markForCheck();
        },
      });
    });
  }

  cerrarDetalle() {
    this._selectedTool.set(null);
    this._selectedToolUsage.set(null);
    this._lastDetailSync.set(null);
  }
}
