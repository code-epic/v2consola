import {
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
  ViewChild,
  ViewEncapsulation,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subject, forkJoin, of } from 'rxjs';
import { catchError, takeUntil } from 'rxjs/operators';
import {
  ColumnMode,
  DatatableComponent,
  NgxDatatableModule,
  SelectionType,
} from '@swimlane/ngx-datatable';
import {
  NgbModal,
  NgbModalConfig,
  NgbModule,
} from '@ng-bootstrap/ng-bootstrap';
import { NgSelectModule } from '@ng-select/ng-select';
import { BaseChartDirective } from 'ng2-charts';
import { ChartConfiguration, ChartData } from 'chart.js';
import Swal from 'sweetalert2';
import { DominioService } from '@services/seguridad/dominio.service';
import { SandraSkeletonComponent } from 'app/shared/components/sandra-skeleton/sandra-skeleton.component';

import {
  ApiService,
  AppDiskInfo,
  AppsDiskSummary,
  GitCloneAppRequest,
  GitCommitInfo,
  GitMergeAppRequest,
  GitPullAppRequest,
  IAPICore,
} from '@services/apicore/api.service';
import { UtilService } from '@services/util/util.service';
import { MensajeService } from '@services/util/mensaje.service';
import {
  analizarProgresoGit,
  traducirAccionGit,
  traducirEtapaGit,
  traducirLineaGit,
} from '@services/util/git-i18n.util';
import { CoreCommonModule } from '@core/common.module';
import { CoreDirectivesModule } from '@core/directives/directives';
import { CorePipesModule } from '@core/pipes/pipes.module';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
import { SandraHelpDotComponent } from 'app/layout/components/sandra-help-dot/sandra-help-dot.component';
import { environment } from 'environments/environment';

export interface GitOpTelemetryState {
  active: boolean;
  accion: 'idle' | 'clone-app' | 'pull-app' | 'merge-app';
  phase: 'idle' | 'connecting' | 'running' | 'syncing' | 'completed' | 'error';
  proyecto: string;
  branch: string;
  stageLabel: string;
  percent: number | null;
  statusLabel: string;
  elapsedSeconds: number;
  longRunningNotice: string;
  lines: string[];
  conflicts: string[];
  commit: string;
  error: string;
}

@Component({
  selector: 'app-list',
  templateUrl: './list.component.html',
  styleUrls: ['./list.component.scss'],
  encapsulation: ViewEncapsulation.None,
  providers: [NgbModalConfig, NgbModal],
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterModule,
    NgbModule,
    CoreCommonModule,
    CoreDirectivesModule,
    CorePipesModule,
    ContentHeaderComponent,
    SandraHelpDotComponent,
    NgSelectModule,
    NgxDatatableModule,
    BaseChartDirective,
    SandraSkeletonComponent,
  ],
})
export class ListComponent implements OnInit, OnDestroy {
  @ViewChild(DatatableComponent) table!: DatatableComponent;

  private _unsubscribeAll = new Subject<void>();
  private _gitTimer: any = null;
  private _activeAppForClone: any = null;
  private _lastProgressPercentKey: string = '';
  private _lastProgressPhaseKey: string = '';

  public showGitDetails: boolean = false;

  public xAPI: IAPICore = {
    funcion: '',
    parametros: '',
    valores: {},
  };

  public urlEnvironment = environment;
  public contentHeader: object = {};
  public ColumnMode = ColumnMode;
  public SelectionType = SelectionType;
  public basicSelectedOption: number = 10;

  public ListaAplicaciones: any[] = [];
  public tempData: any[] = [];
  public rowData: any[] = [];
  public diskAppsMap = new Map<string, AppDiskInfo>();
  public diskProjects: AppDiskInfo[] = [];
  public diskTotalApps: number = 0;
  public diskTotalFiles: number = 0;
  public diskTotalSpace: string = '0 B';
  public lastRetryAction: (() => void) | null = null;

  private _isLoading = signal<boolean>(false);
  get isLoading() {
    return this._isLoading();
  }

  public lenguaje = [{ id: 0, name: 'Todos los Lenguajes' }];
  public selectedLenguaje: string | null = null;
  public selectedStatusFilter: 'all' | 'clonadas' | 'sin-clonar' = 'all';

  // Controles de búsqueda y Merge
  public searchValueCtrl = new FormControl('');
  public origenCtrl = new FormControl('');
  public destinoCtrl = new FormControl('');
  public mensajeCtrl = new FormControl('');
  public estrategiaCtrl = new FormControl<'default' | 'ff-only' | 'no-ff'>('default');
  public pushAfterMergeCtrl = new FormControl<boolean>(false);

  public estrategiaOptions = [
    { id: 'default', label: 'Estándar (predeterminada)' },
    { id: 'no-ff', label: 'Crear registro de fusión (sin avance rápido)' },
    { id: 'ff-only', label: 'Solo avance rápido' },
  ];

  // Contexto de modal activo
  public selectedApp: any = null;
  public selectedRamas: string[] = [];
  public proyecto: string = '';

  // Historial Git estructurado (GET /v1/api/git/log-app/{proyecto})
  public isLogsLoading: boolean = false;
  public gitCommits: GitCommitInfo[] = [];
  public gitLogRamaCtrl = new FormControl('');
  public gitLogOffset: number = 0;
  public readonly gitLogLimit: number = 50;
  public gitLogHasMore: boolean = false;
  public gitLogError: string = '';
  public gitLogAuthorsCount: number = 0;
  public gitLogPeakDay: string = '—';
  public gitLogPeakCount: number = 0;

  public gitLogChartData: ChartData<'bar'> = {
    labels: [],
    datasets: [
      {
        label: 'Commits por día',
        data: [],
        backgroundColor: '#6e5fa8',
        hoverBackgroundColor: '#5b537d',
        borderRadius: 6,
        maxBarThickness: 28,
      },
    ],
  };

  public gitLogChartOptions: ChartConfiguration<'bar'>['options'] = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        callbacks: {
          label: (ctx) => `${ctx.parsed.y ?? 0} commit(s)`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: { color: '#64748b', font: { size: 10, weight: 600 } },
      },
      y: {
        beginAtZero: true,
        grid: { color: '#f1f5f9' },
        ticks: { stepSize: 1, precision: 0, color: '#64748b', font: { size: 10 } },
      },
    },
  };

  // Estado de Telemetría Digital en Vivo (inspirado en install.component)
  public gitOp: GitOpTelemetryState = {
    active: false,
    accion: 'idle',
    phase: 'idle',
    proyecto: '',
    branch: '',
    stageLabel: '',
    percent: null,
    statusLabel: '',
    elapsedSeconds: 0,
    longRunningNotice: '',
    lines: [],
    conflicts: [],
    commit: '',
    error: '',
  };

  constructor(
    private apiService: ApiService,
    private modalService: NgbModal,
    private utilservice: UtilService,
    private mensajeService: MensajeService,
    private cdr: ChangeDetectorRef,
    public dominioService: DominioService,
  ) {}

  public canWriteAppDominio(app: any): boolean {
    return this.dominioService.canWriteApp(app);
  }

  get totalApps(): number {
    return this.ListaAplicaciones ? this.ListaAplicaciones.length : 0;
  }

  get totalClonadas(): number {
    return this.ListaAplicaciones
      ? this.ListaAplicaciones.filter((a) => this.isAppClonada(a)).length
      : 0;
  }

  get totalPendientes(): number {
    return this.ListaAplicaciones
      ? this.ListaAplicaciones.filter((a) => !this.isAppClonada(a)).length
      : 0;
  }

  ngOnInit(): void {
    this.contentHeader = {
      headerTitle: 'Aplicaciones',
      actionButton: true,
      breadcrumb: {
        type: '',
        links: [
          { name: 'Principal', isLink: true, link: '/home' },
          { name: 'Aplicaciones', isLink: false },
          { name: 'Repositorios Git', isLink: false },
        ],
      },
    };

    this.CargarListaAplicaciones();
    this.suscribirCanalGitWS();
  }

  ngOnDestroy(): void {
    this.detenerGitTimer();
    this._unsubscribeAll.next();
    this._unsubscribeAll.complete();
  }

  // =========================================================================
  // Canal WebSocket en Vivo (from === 'git-app')
  // =========================================================================

  private obtenerWsUuid(): string {
    return localStorage.getItem('userId') || this.utilservice.uuidv4();
  }

  private suscribirCanalGitWS(): void {
    this.mensajeService.progreso$
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe((prog) => {
        if (!prog || prog.from !== 'git-app') return;

        const msg = prog.message || {};
        if (prog.type === 'git_app_progress') {
          this.gitOp.active = true;
          this.gitOp.phase = msg.stage === 'push' ? 'syncing' : 'running';
          this.gitOp.stageLabel = traducirEtapaGit(msg.stage || msg.accion);
          if (msg.proyecto) this.gitOp.proyecto = msg.proyecto;
          if (msg.branch) this.gitOp.branch = msg.branch;

          if (msg.line) {
            const sample = analizarProgresoGit(msg.line);
            if (!sample.translatedLine) return;

            if (sample.hasPercent) {
              const pctKey = `${sample.phaseKey}:${sample.percent}`;
              if (pctKey === this._lastProgressPercentKey) {
                return;
              }
              this._lastProgressPercentKey = pctKey;
              this.gitOp.percent = sample.percent;
              this.gitOp.statusLabel = sample.translatedLine;

              if (
                this._lastProgressPhaseKey === sample.phaseKey &&
                this.gitOp.lines.length > 0
              ) {
                const updated = [...this.gitOp.lines];
                updated[updated.length - 1] = sample.translatedLine;
                this.gitOp.lines = updated;
              } else {
                this._lastProgressPhaseKey = sample.phaseKey;
                this.gitOp.lines = [...this.gitOp.lines, sample.translatedLine].slice(-80);
              }
            } else {
              this._lastProgressPhaseKey = '';
              this.gitOp.statusLabel = sample.translatedLine;
              const lastLine = this.gitOp.lines[this.gitOp.lines.length - 1];
              if (lastLine !== sample.translatedLine) {
                this.gitOp.lines = [...this.gitOp.lines, sample.translatedLine].slice(-80);
              }
            }
          }
          this.cdr.detectChanges();
        } else if (prog.type === 'git_app_notice') {
          this.gitOp.longRunningNotice =
            traducirLineaGit(msg.msj) || 'La tarea continúa ejecutándose en segundo plano...';
          this.cdr.detectChanges();
        } else if (prog.type === 'git_app_finished') {
          this.detenerGitTimer();
          const isSuccess = msg.status === 'success';
          const accionEs = traducirAccionGit(msg.accion);
          const errorEs = traducirLineaGit(msg.error);
          this.gitOp.phase = isSuccess ? 'completed' : 'error';
          this.gitOp.stageLabel = isSuccess ? 'Completado' : 'Error';
          if (isSuccess) {
            this.gitOp.percent = 100;
          }
          this.gitOp.commit = msg.commit || '';
          this.gitOp.conflicts = Array.isArray(msg.conflicts) ? msg.conflicts : [];
          this.gitOp.error = errorEs;
          this.gitOp.statusLabel = isSuccess
            ? `Operación de ${accionEs} finalizada correctamente${msg.commit ? ' (' + msg.commit + ')' : ''}`
            : errorEs || 'La operación Git finalizó con observaciones';
          if (!isSuccess) {
            this.showGitDetails = true;
          }
          this.cdr.detectChanges();

          if (isSuccess) {
            if (msg.accion === 'clone-app' && this._activeAppForClone?.identificador) {
              this.marcarAppClonadaEnBD(this._activeAppForClone);
              this._activeAppForClone = null;
            }
            this.utilservice.AlertMini('top-end', 'success', this.gitOp.statusLabel, 3500);
            this.CargarListaAplicaciones();
            setTimeout(() => {
              this.cerrarTelemetriaGit();
            }, 3200);
          } else {
            this.utilservice.AlertMini(
              'top-end',
              msg.status === 'conflict' ? 'warning' : 'error',
              this.gitOp.statusLabel,
              5000,
            );
          }
        }
      });
  }

  private iniciarTelemetriaGit(
    accion: 'clone-app' | 'pull-app' | 'merge-app',
    proyecto: string,
    branch: string,
    initialLabel: string,
  ): void {
    this.detenerGitTimer();
    this._lastProgressPercentKey = '';
    this._lastProgressPhaseKey = '';
    this.showGitDetails = false;
    this.gitOp = {
      active: true,
      accion,
      phase: 'connecting',
      proyecto,
      branch,
      stageLabel: 'Conectando',
      percent: null,
      statusLabel: initialLabel,
      elapsedSeconds: 0,
      longRunningNotice: '',
      lines: [initialLabel],
      conflicts: [],
      commit: '',
      error: '',
    };
    this._gitTimer = setInterval(() => {
      this.gitOp.elapsedSeconds++;
      this.cdr.detectChanges();
    }, 1000);
    this.cdr.detectChanges();
  }

  public toggleGitDetails(): void {
    this.showGitDetails = !this.showGitDetails;
    this.cdr.detectChanges();
  }

  public getGitHubCaption(): string {
    switch (this.gitOp.accion) {
      case 'clone-app':
        return 'CLONACIÓN';
      case 'pull-app':
        return 'ACTUALIZACIÓN';
      case 'merge-app':
        return 'FUSIÓN';
      default:
        return 'REPOSITORIO';
    }
  }

  private detenerGitTimer(): void {
    if (this._gitTimer) {
      clearInterval(this._gitTimer);
      this._gitTimer = null;
    }
  }

  public cerrarTelemetriaGit(): void {
    this.detenerGitTimer();
    this.gitOp.active = false;
    this.gitOp.phase = 'idle';
    this.gitOp.accion = 'idle';
    this.lastRetryAction = null;
    this.cdr.detectChanges();
  }

  public reintentarUltimaOperacion(): void {
    if (this.lastRetryAction) {
      this.lastRetryAction();
    }
  }

  public getRemoteRepoUrl(row: any): string {
    const repo = String(row?.repositorio || '').trim();
    if (/^https?:\/\//i.test(repo)) {
      return repo;
    }
    const host = String(row?.origen || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    const path = (repo || String(row?.proyecto || '').trim()).replace(/^\/+/, '');
    if (!host || !path) return '';
    return `https://${host}/${path}`;
  }

  private resolverParametrosRepositorio(app: any): { servidor: string; repositorio: string; url_remota?: string } {
    const rawRepo = String(app?.repositorio || '').trim();
    const rawHost = String(app?.origen || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');

    if (/^https?:\/\//i.test(rawRepo)) {
      try {
        const parsed = new URL(rawRepo);
        const cleanPath = parsed.pathname.replace(/^\/+/, '').replace(/\/+$/, '');
        return {
          servidor: parsed.host,
          repositorio: cleanPath,
          url_remota: rawRepo,
        };
      } catch {
        return { servidor: rawHost, repositorio: rawRepo, url_remota: rawRepo };
      }
    }

    let cleanRepo = rawRepo.replace(/^\/+/, '').replace(/\/+$/, '');
    if (rawHost && cleanRepo.toLowerCase().startsWith(rawHost.toLowerCase() + '/')) {
      cleanRepo = cleanRepo.substring(rawHost.length + 1);
    }
    return {
      servidor: rawHost || 'github.com',
      repositorio: cleanRepo,
    };
  }

  private extractGitError(err: any, fallback: string): string {
    return (
      err?.error?.error ||
      err?.error?.msj ||
      err?.error?.message ||
      (typeof err?.error === 'string' ? err.error : '') ||
      err?.message ||
      fallback
    );
  }

  public getGitActionTitle(): string {
    switch (this.gitOp.accion) {
      case 'clone-app':
        return 'CLONACIÓN DIGITAL SINCRONIZADA';
      case 'pull-app':
        return 'ACTUALIZACIÓN DE REPOSITORIO EN CURSO';
      case 'merge-app':
        return 'FUSIÓN DE RAMAS EN CURSO';
      default:
        return 'OPERACIÓN DE REPOSITORIO SANDRA';
    }
  }

  // =========================================================================
  // Operaciones Git Migradas (/v1/api/git/*)
  // =========================================================================

  public Clonar(app: any): void {
    (document.activeElement as HTMLElement)?.blur();
    const primeraRama = app?.rama ? String(app.rama).split(',')[0].trim() : '';

    Swal.fire({
      title: 'Clonar Repositorio',
      text: `¿Está seguro de clonar "${app.proyecto}" en el servidor y enlazar su punto de montaje (${app.puntoMontaje || 'raíz'})?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonText: 'Sí, clonar ahora',
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-primary',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((result) => {
      if (!result.isConfirmed) return;

      const wsId = this.obtenerWsUuid();
      const repoInfo = this.resolverParametrosRepositorio(app);
      const payload: GitCloneAppRequest = {
        id: wsId,
        servidor: repoInfo.servidor,
        repositorio: repoInfo.repositorio,
        url_remota: repoInfo.url_remota,
        usuario: app.usuario,
        clave: app.clave,
        rama: primeraRama || undefined,
        punto_montaje: app.puntoMontaje || '',
        alias: app.proyecto,
        paquete: app.nombre,
        reemplazar_symlink: true,
      };

      this._activeAppForClone = app;
      this.lastRetryAction = () => this.Clonar(app);
      this.iniciarTelemetriaGit(
        'clone-app',
        app.proyecto,
        primeraRama || 'principal',
        `Verificando conectividad y clonando ${app.proyecto}...`,
      );

      this.apiService.GitCloneApp(payload).subscribe({
        next: (res) => {
          this.gitOp.phase = 'running';
          this.gitOp.stageLabel = 'Clonando';
          this.gitOp.statusLabel = traducirLineaGit(res?.message) || `Clonando ${app.proyecto} en segundo plano...`;
          this.cdr.detectChanges();
        },
        error: (err) => {
          this._activeAppForClone = null;
          this.detenerGitTimer();
          const errMsg = traducirLineaGit(
            this.extractGitError(err, 'Error al iniciar la clonación del repositorio.'),
          );
          this.gitOp.phase = 'error';
          this.gitOp.stageLabel = 'Error';
          this.gitOp.error = errMsg;
          this.gitOp.statusLabel = 'No se pudo completar la clonación';
          this.gitOp.lines = [...this.gitOp.lines, `ERROR: ${errMsg}`].slice(-80);
          this.showGitDetails = true;
          this.utilservice.AlertMini('top-end', 'error', errMsg, 4500);
          this.cdr.detectChanges();
        },
      });
    });
  }

  private marcarAppClonadaEnBD(app: any): void {
    const req: IAPICore = {
      funcion: '_SYS_U_Aplicaciones',
      parametros: `${app.identificador},1`,
      valores: {},
    };
    this.apiService.Ejecutar(req).subscribe({
      next: () => this.CargarListaAplicaciones(),
      error: (err) => console.warn('No se pudo actualizar estatus de app tras clonado:', err),
    });
  }

  public Pull(app: any): void {
    (document.activeElement as HTMLElement)?.blur();
    const ramasList = app?.rama
      ? String(app.rama)
          .split(',')
          .map((r) => r.trim())
          .filter(Boolean)
      : [];

    Swal.fire({
      title: 'Actualizar Repositorio',
      text: `Se descargarán los últimos cambios para "${app.proyecto}"${ramasList.length ? ' en rama(s): ' + ramasList.join(', ') : ''}.`,
      icon: 'info',
      showCancelButton: true,
      confirmButtonText: 'Sí, actualizar',
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-primary',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((result) => {
      if (!result.isConfirmed) return;

      const payload: GitPullAppRequest = {
        id: this.obtenerWsUuid(),
        proyecto: app.proyecto,
        paquete: app.nombre || app.paquete || undefined,
        ramas: ramasList,
        usuario: app.usuario,
        clave: app.clave,
      };

      this.lastRetryAction = () => this.Pull(app);
      this.iniciarTelemetriaGit(
        'pull-app',
        app.proyecto,
        ramasList.join(', ') || 'actual',
        `Conectando con el repositorio remoto para actualizar ${app.proyecto}...`,
      );

      this.apiService.GitPullApp(payload).subscribe({
        next: (res) => {
          this.gitOp.phase = 'running';
          this.gitOp.stageLabel = 'Actualizando';
          this.gitOp.statusLabel = traducirLineaGit(res?.message) || `Actualizando ${app.proyecto}...`;
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.detenerGitTimer();
          const errMsg = traducirLineaGit(
            this.extractGitError(err, 'Error al solicitar la actualización del repositorio.'),
          );
          this.gitOp.phase = 'error';
          this.gitOp.stageLabel = 'Error';
          this.gitOp.error = errMsg;
          this.gitOp.statusLabel = 'No se pudo completar la actualización';
          this.gitOp.lines = [...this.gitOp.lines, `ERROR: ${errMsg}`].slice(-80);
          this.showGitDetails = true;
          this.utilservice.AlertMini('top-end', 'error', errMsg, 4500);
          this.cdr.detectChanges();
        },
      });
    });
  }

  public Merge(): void {
    const origen = String(this.origenCtrl.value || '').trim();
    const destino = String(this.destinoCtrl.value || '').trim();
    const mensaje = String(this.mensajeCtrl.value || '').trim();

    if (!origen || !destino || !mensaje) {
      this.utilservice.AlertMini(
        'top-end',
        'warning',
        'Debe indicar rama origen, rama destino y comentario de fusión.',
        3000,
      );
      return;
    }
    if (origen === destino) {
      this.utilservice.AlertMini(
        'top-end',
        'warning',
        'La rama origen y destino deben ser distintas.',
        3000,
      );
      return;
    }

    (document.activeElement as HTMLElement)?.blur();
    Swal.fire({
      title: 'Confirmar Fusión de Ramas',
      text: `¿Está seguro de fusionar "${origen}" → "${destino}" en "${this.proyecto}"?${this.pushAfterMergeCtrl.value ? ' Se publicarán los cambios automáticamente en el repositorio remoto.' : ''}`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, fusionar',
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-primary',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((result) => {
      if (!result.isConfirmed) return;

      this.modalService.dismissAll('Ejecutando fusión');

      const payload: GitMergeAppRequest = {
        id: this.obtenerWsUuid(),
        proyecto: this.proyecto,
        paquete: this.selectedApp?.nombre || this.selectedApp?.paquete || undefined,
        rama_origen: origen,
        rama_destino: destino,
        estrategia: this.estrategiaCtrl.value || 'default',
        mensaje,
        push: Boolean(this.pushAfterMergeCtrl.value),
        usuario: this.selectedApp?.usuario,
        clave: this.selectedApp?.clave,
      };

      this.iniciarTelemetriaGit(
        'merge-app',
        this.proyecto,
        `${origen} → ${destino}`,
        `Iniciando fusión ${origen} → ${destino} en ${this.proyecto}...`,
      );

      this.apiService.GitMergeApp(payload).subscribe({
        next: (res) => {
          this.gitOp.phase = 'running';
          this.gitOp.stageLabel = 'Fusionando';
          this.gitOp.statusLabel = traducirLineaGit(res?.message) || `Fusionando ${origen} → ${destino}...`;
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.detenerGitTimer();
          const errMsg = traducirLineaGit(
            err?.error?.error ||
              err?.error?.msj ||
              err?.error?.message ||
              'Error al ejecutar la fusión de ramas.',
          );
          this.gitOp.phase = 'error';
          this.gitOp.stageLabel = 'Error';
          this.gitOp.error = errMsg;
          this.gitOp.statusLabel = errMsg;
          this.showGitDetails = true;
          this.utilservice.AlertMini('top-end', 'error', errMsg, 4500);
          this.cdr.detectChanges();
        },
      });
    });
  }

  // =========================================================================
  // Historial Git Estructurado (GET /v1/api/git/log-app/{proyecto})
  // =========================================================================

  public ModalExePlay(modal: any, data: any): void {
    this.selectedApp = data;
    this.proyecto = data.proyecto;
    this.selectedRamas = data?.rama
      ? String(data.rama)
          .split(',')
          .map((r: string) => r.trim())
          .filter(Boolean)
      : [];
    this.gitLogRamaCtrl.setValue(this.selectedRamas[0] || '');
    this.verLogs(data, true);
    (document.activeElement as HTMLElement)?.blur();
    this.modalService.open(modal, {
      centered: true,
      size: 'xl',
      scrollable: true,
      keyboard: true,
      windowClass: 'git-wide-modal',
    });
  }

  public verLogs(app: any, reset: boolean = true): void {
    if (!app?.proyecto) return;
    if (reset) {
      this.gitCommits = [];
      this.gitLogOffset = 0;
    }
    this.isLogsLoading = true;
    this.gitLogError = '';
    this.cdr.detectChanges();

    const rama = String(this.gitLogRamaCtrl.value || '').trim();
    this.apiService
      .GitLogApp(app.proyecto, {
        rama: rama || undefined,
        paquete: app.nombre || app.paquete || undefined,
        limit: this.gitLogLimit,
        offset: this.gitLogOffset,
      })
      .subscribe({
        next: (res) => {
          this.isLogsLoading = false;
          const incoming = Array.isArray(res?.commits) ? res.commits : [];
          this.gitCommits = reset ? incoming : [...this.gitCommits, ...incoming];
          this.gitLogHasMore = incoming.length >= this.gitLogLimit;
          this.gitLogOffset += incoming.length;
          this.actualizarGraficaCommits();
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isLogsLoading = false;
          this.gitLogError =
            err?.error?.error ||
            err?.error?.message ||
            'No se pudo obtener el historial Git del proyecto.';
          this.cdr.detectChanges();
        },
      });
  }

  private actualizarGraficaCommits(): void {
    const byDay = new Map<string, number>();
    const authors = new Set<string>();

    for (const c of this.gitCommits) {
      const autor = String(c.autor || c.author || '').trim();
      if (autor) authors.add(autor);

      const rawDate = String(c.fecha || c.date || '').trim();
      if (!rawDate) continue;
      const d = new Date(rawDate);
      const dayKey = !isNaN(d.getTime())
        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        : rawDate.slice(0, 10);
      byDay.set(dayKey, (byDay.get(dayKey) || 0) + 1);
    }

    this.gitLogAuthorsCount = authors.size;

    const sortedDays = Array.from(byDay.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .slice(-14);

    let peakDay = '—';
    let peakCount = 0;
    for (const [day, count] of sortedDays) {
      if (count > peakCount) {
        peakCount = count;
        peakDay = day;
      }
    }
    this.gitLogPeakDay = peakDay;
    this.gitLogPeakCount = peakCount;

    this.gitLogChartData = {
      labels: sortedDays.map(([day]) => {
        const parts = day.split('-');
        return parts.length === 3 ? `${parts[2]}/${parts[1]}` : day;
      }),
      datasets: [
        {
          label: 'Commits por día',
          data: sortedDays.map(([, count]) => count),
          backgroundColor: sortedDays.map(([day]) =>
            day === peakDay ? '#5b537d' : '#a79be0',
          ),
          hoverBackgroundColor: '#6e5fa8',
          borderRadius: 6,
          maxBarThickness: 28,
        },
      ],
    };
  }

  public copiarCommitsHistorial(): void {
    if (this.gitCommits.length === 0) return;
    const text = this.gitCommits
      .map(
        (c) =>
          `${c.short_hash || c.hash || ''} | ${c.fecha || c.date || ''} | ${c.autor || c.author || ''} | ${c.mensaje || c.message || c.subject || ''}`,
      )
      .join('\n');
    navigator.clipboard.writeText(text).then(() => {
      this.utilservice.AlertMini('top-end', 'success', 'Historial de commits copiado', 2000);
    });
  }

  // =========================================================================
  // Inventario Combinado (_SYS_LstAplicaciones + GET /v1/api/git/apps)
  // =========================================================================

  public CargarListaAplicaciones(): void {
    this._isLoading.set(true);
    this.xAPI.funcion = '_SYS_LstAplicaciones';
    this.xAPI.parametros = '';

    forkJoin({
      dbApps: this.apiService.Ejecutar(this.xAPI).pipe(catchError(() => of({ Cuerpo: [] }))),
      diskApps: this.apiService.GitListApps().pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ dbApps, diskApps }) => {
        this.diskAppsMap.clear();
        const summary = diskApps as AppsDiskSummary | null;
        const diskList: AppDiskInfo[] = Array.isArray(summary?.proyectos)
          ? summary.proyectos
          : Array.isArray((summary as any)?.Cuerpo)
            ? (summary as any).Cuerpo
            : [];

        this.diskProjects = diskList;
        this.diskTotalApps = Number(summary?.total_proyectos ?? diskList.length);
        this.diskTotalFiles = Number(summary?.total_archivos ?? 0);
        this.diskTotalSpace = summary?.espacio_total_humano || '0 B';

        for (const item of diskList) {
          const key = this.normalizarClaveProyecto(item?.proyecto);
          if (key) {
            this.diskAppsMap.set(key, item);
          }
        }

        const raw = Array.isArray(dbApps?.Cuerpo) ? dbApps.Cuerpo : [];
        const filtradas = this.dominioService.filterByDominio(raw, (a: any) => a);
        this.ListaAplicaciones = filtradas
          .map((app: any) => ({
            ...app,
            diskInfo: this.vincularDiskInfoPorProyecto(app, diskList),
          }));

        this.rowData = [...this.ListaAplicaciones];
        this.tempData = [...this.ListaAplicaciones];

        const dynamicLanguages = Array.from(
          new Set(this.ListaAplicaciones.map((a) => a.lenguaje).filter(Boolean)),
        ).map((lang, idx) => ({ id: idx + 1, name: String(lang) }));

        this.lenguaje = [
          { id: 0, name: 'Todos los Lenguajes' },
          ...dynamicLanguages,
        ];

        this.applyCombinedFilters();
        this._isLoading.set(false);
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error(err);
        this._isLoading.set(false);
        this.cdr.detectChanges();
      },
    });
  }

  public isAppClonada(app: any): boolean {
    if (!app) return false;
    return String(app.status ?? app.estatus ?? '0') === '1' || Boolean(app.diskInfo);
  }

  public hasMultipleBranches(app: any): boolean {
    if (!app?.rama) return false;
    const branches = String(app.rama)
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);
    return branches.length > 1;
  }

  public extractSymlinkAlias(symlink: string): string {
    const left = String(symlink || '').split('->')[0].trim();
    const parts = left.split('/').filter(Boolean);
    return parts.length > 0 ? parts[parts.length - 1] : left;
  }

  private normalizarClaveProyecto(valor?: string): string {
    return String(valor || '')
      .trim()
      .replace(/^\/+|\/+$/g, '')
      .replace(/\.git$/i, '')
      .toLowerCase();
  }

  private vincularDiskInfoPorProyecto(app: any, diskList: AppDiskInfo[]): AppDiskInfo | null {
    const appProyecto = this.normalizarClaveProyecto(app?.proyecto);
    if (!appProyecto) return null;

    // 1. Coincidencia exacta por el campo proyecto
    const exact = this.diskAppsMap.get(appProyecto);
    if (exact) return exact;

    // 2. Coincidencia por segmento final si el directorio en disco viene anidado (ej: paquete/proyecto)
    for (const item of diskList) {
      const diskProyecto = this.normalizarClaveProyecto(item?.proyecto);
      if (!diskProyecto) continue;

      const diskSlashSeg = diskProyecto.split('/').filter(Boolean).pop() || '';
      if (diskSlashSeg === appProyecto) return item;

      // 3. Coincidencia por sufijo de paquete si el proyecto en disco incluye prefijo con puntos
      if (
        diskProyecto.endsWith('.' + appProyecto) ||
        appProyecto.endsWith('.' + diskProyecto)
      ) {
        return item;
      }

      // 4. Coincidencia contra app.nombre (paquete) cuando el backend clonó usando paquete como carpeta
      const appPaquete = this.normalizarClaveProyecto(app?.nombre || app?.paquete);
      if (appPaquete && diskProyecto === appPaquete) {
        return item;
      }
    }

    return null;
  }

  public getDiskAppAdapter(disk: AppDiskInfo): any {
    const matched = this.ListaAplicaciones.find((a) => a.diskInfo?.proyecto === disk.proyecto);
    if (matched) return matched;
    return {
      proyecto: disk.proyecto,
      nombre: disk.proyecto,
      rama: disk.rama || 'main',
      status: '1',
      diskInfo: disk,
    };
  }

  public isConsola(app: any): boolean {
    if (!app) return false;
    const nombre = (app.nombre || '').toLowerCase().trim();
    const proyecto = (app.proyecto || '').toLowerCase().trim();
    const aplicacion = (app.aplicacion || '').toLowerCase().trim();
    return nombre === 'consola' || proyecto === 'consola' || aplicacion === 'consola';
  }

  public applyCombinedFilters(): void {
    const searchVal = (this.searchValueCtrl.value || '').toLowerCase().trim();
    const langVal =
      this.selectedLenguaje && this.selectedLenguaje !== 'Todos los Lenguajes'
        ? this.selectedLenguaje.toLowerCase()
        : '';
    const statusVal = this.selectedStatusFilter;

    this.rowData = this.tempData.filter((d) => {
      if (this.isConsola(d)) return false;

      const matchSearch =
        !searchVal ||
        (d.nombre && d.nombre.toLowerCase().includes(searchVal)) ||
        (d.proyecto && d.proyecto.toLowerCase().includes(searchVal)) ||
        (d.rama && d.rama.toLowerCase().includes(searchVal)) ||
        (d.origen && d.origen.toLowerCase().includes(searchVal));

      const matchLang =
        !langVal || (d.lenguaje && d.lenguaje.toLowerCase() === langVal);

      let matchStatus = true;
      if (statusVal === 'clonadas') {
        matchStatus = this.isAppClonada(d);
      } else if (statusVal === 'sin-clonar') {
        matchStatus = !this.isAppClonada(d);
      }

      return matchSearch && matchLang && matchStatus;
    });

    // Ordenar primero las aplicaciones que ya están clonadas (y luego alfabéticamente por nombre)
    this.rowData.sort((a, b) => {
      const aClon = this.isAppClonada(a) ? 1 : 0;
      const bClon = this.isAppClonada(b) ? 1 : 0;
      if (bClon !== aClon) return bClon - aClon;
      return String(a?.nombre || '').localeCompare(String(b?.nombre || ''), 'es');
    });

    if (this.table) {
      this.table.offset = 0;
    }
  }

  public filterUpdate(): void {
    this.applyCombinedFilters();
  }

  public clearSearch(): void {
    this.searchValueCtrl.setValue('');
    this.applyCombinedFilters();
  }

  public filterLenguaje(event: any): void {
    this.selectedLenguaje = event?.name || null;
    this.applyCombinedFilters();
  }

  public setStatusFilter(status: 'all' | 'clonadas' | 'sin-clonar'): void {
    this.selectedStatusFilter = status;
    this.applyCombinedFilters();
  }

  public verTodos(): void {
    this.searchValueCtrl.setValue('');
    this.selectedLenguaje = null;
    this.selectedStatusFilter = 'all';
    this.applyCombinedFilters();
  }

  public recargar(): void {
    this.CargarListaAplicaciones();
    this.utilservice.AlertMini('top-end', 'info', 'Actualizando repositorios...', 1500);
  }

  // =========================================================================
  // Modal de Merge
  // =========================================================================

  public Modal(modal: any, app: any): void {
    this.selectedApp = app;
    this.proyecto = app.proyecto;
    this.selectedRamas = app.rama
      ? String(app.rama)
          .split(',')
          .map((r: string) => r.trim())
          .filter(Boolean)
      : [];

    if (this.selectedRamas.length >= 2) {
      this.origenCtrl.setValue(this.selectedRamas[1]);
      this.destinoCtrl.setValue(this.selectedRamas[0]);
    } else if (this.selectedRamas.length === 1) {
      this.origenCtrl.setValue(this.selectedRamas[0]);
      this.destinoCtrl.setValue('');
    } else {
      this.origenCtrl.setValue('');
      this.destinoCtrl.setValue('');
    }

    this.estrategiaCtrl.setValue('default');
    this.pushAfterMergeCtrl.setValue(false);
    this.updateDefaultCommitMessage();

    (document.activeElement as HTMLElement)?.blur();
    this.modalService.open(modal, {
      centered: true,
      size: 'lg',
      keyboard: true,
      windowClass: 'git-merge-modal',
    });
  }

  public selectOrigenRama(rama: string): void {
    this.origenCtrl.setValue(rama);
    this.updateDefaultCommitMessage();
  }

  public selectDestinoRama(rama: string): void {
    this.destinoCtrl.setValue(rama);
    this.updateDefaultCommitMessage();
  }

  public swapRamas(): void {
    const orig = this.origenCtrl.value;
    const dest = this.destinoCtrl.value;
    this.origenCtrl.setValue(dest);
    this.destinoCtrl.setValue(orig);
    this.updateDefaultCommitMessage();
  }

  public updateDefaultCommitMessage(): void {
    const o = this.origenCtrl.value || 'origen';
    const d = this.destinoCtrl.value || 'destino';
    this.mensajeCtrl.setValue(`Fusión de ${o} en ${d}`);
  }
}
