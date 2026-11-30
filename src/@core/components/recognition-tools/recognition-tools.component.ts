import {
  Component,
  OnInit,
  OnDestroy,
  ChangeDetectorRef,
  signal,
  computed,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import {
  ApiService,
  ResumenRecognitionTools,
  BinarioToolInfo,
  AnalisisUsoTool,
  RecognitionToolDetailResponse,
} from '@services/apicore/api.service';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-recognition-tools',
  templateUrl: './recognition-tools.component.html',
  styleUrls: ['./recognition-tools.component.scss'],
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
})
export class RecognitionToolsComponent implements OnInit, OnDestroy {
  searchCtrl = new FormControl('');
  private _search = signal<string>('');
  private _onlyActive = signal<boolean>(false);
  get onlyActive() { return this._onlyActive(); }
  private _onlyExecutable = signal<boolean>(true);
  get onlyExecutable() { return this._onlyExecutable(); }

  private _loading = signal<boolean>(false);
  get loading() { return this._loading(); }

  private _error = signal<string>('');
  get error() { return this._error(); }

  private _resumen = signal<ResumenRecognitionTools | null>(null);
  get resumen() { return this._resumen(); }

  public filteredToolsSignal = computed<BinarioToolInfo[]>(() => {
    const res = this._resumen();
    const list = res?.herramientas || [];
    const term = this._search().toLowerCase().trim();
    const act = this._onlyActive();
    const execOnly = this._onlyExecutable();

    return list
      .filter((t) => {
        if (execOnly && !t.ejecutable) return false;
        if (act && !t.activo) return false;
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
  get filteredTools() { return this.filteredToolsSignal(); }

  // Drill-down detail view inside drawer
  private _loadingDetail = signal<boolean>(false);
  get loadingDetail() { return this._loadingDetail(); }

  private _selectedTool = signal<BinarioToolInfo | null>(null);
  get selectedTool() { return this._selectedTool(); }

  private _selectedUsage = signal<AnalisisUsoTool | null>(null);
  get selectedUsage() { return this._selectedUsage(); }

  private _detailTab = signal<'procesos' | 'funciones' | 'uso'>('uso');
  get detailTab() { return this._detailTab(); }

  private _lastSync = signal<Date | null>(null);
  get lastSync() { return this._lastSync(); }

  private destroy$ = new Subject<void>();

  constructor(
    private apiService: ApiService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.searchCtrl.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe((val) => {
        this._search.set(val || '');
        this.cdr.markForCheck();
      });

    if (sessionStorage.getItem('token')) {
      this.cargarHerramientas();
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next(undefined);
    this.destroy$.complete();
  }

  toggleOnlyActive() {
    this._onlyActive.update((v) => !v);
  }

  toggleOnlyExecutable() {
    this._onlyExecutable.update((v) => !v);
  }

  setDetailTab(tab: 'procesos' | 'funciones' | 'uso') {
    this._detailTab.set(tab);
  }

  cargarHerramientas() {
    this._loading.set(true);
    this._error.set('');

    this.apiService.GetRecognitionTools().subscribe({
      next: (res: any) => {
        this._loading.set(false);
        const payload: ResumenRecognitionTools =
          res?.contenido ?? res?.Contenido ?? res;
        if (payload && Array.isArray(payload.herramientas)) {
          this._resumen.set(payload);
        } else {
          this._resumen.set(null);
          this._error.set(
            res?.msj || res?.Msj || 'No se encontraron herramientas en ./bin.',
          );
        }
        this.cdr.markForCheck();
      },
      error: (err) => {
        this._loading.set(false);
        this._error.set(
          err?.error?.msj ||
            err?.error?.Msj ||
            'Error al consultar recognition/tools en Sandra.',
        );
        this.cdr.markForCheck();
      },
    });
  }

  verDetalle(tool: BinarioToolInfo, preserveTab: boolean = false) {
    this._selectedTool.set(tool);
    if (!preserveTab) {
      this._selectedUsage.set(null);
      this._detailTab.set(tool.activo ? 'procesos' : 'uso');
    }
    this._loadingDetail.set(true);

    this.apiService.GetRecognitionToolDetail(tool.nombre).subscribe({
      next: (res: any) => {
        this._loadingDetail.set(false);
        this._lastSync.set(new Date());
        const detail: RecognitionToolDetailResponse =
          res?.contenido ?? res?.Contenido ?? res;
        if (detail?.herramienta) {
          this._selectedTool.set(detail.herramienta);
          this._resumen.update((curr) => {
            if (!curr) return curr;
            const herramientas = curr.herramientas.map((h) =>
              h.nombre === detail.herramienta.nombre ? detail.herramienta : h,
            );
            const activos = herramientas.filter((h) => h.activo).length;
            return {
              ...curr,
              herramientas,
              activos,
              inactivos: herramientas.length - activos,
            };
          });
        }
        if (detail?.uso) this._selectedUsage.set(detail.uso);
        this.cdr.markForCheck();
      },
      error: () => {
        this._loadingDetail.set(false);
        this.cdr.markForCheck();
      },
    });
  }

  verUsoGlobal() {
    this._selectedTool.set(null);
    this._loadingDetail.set(true);
    this._detailTab.set('uso');

    this.apiService.GetRecognitionToolUsage('all', 40).subscribe({
      next: (res: any) => {
        this._loadingDetail.set(false);
        this._lastSync.set(new Date());
        const uso: AnalisisUsoTool = res?.contenido ?? res?.Contenido ?? res;
        if (uso) this._selectedUsage.set(uso);
        this.cdr.markForCheck();
      },
      error: () => {
        this._loadingDetail.set(false);
        this.cdr.markForCheck();
      },
    });
  }

  refrescarDetalle() {
    const tool = this._selectedTool();
    if (tool) {
      this.verDetalle(tool, true);
    } else if (this._selectedUsage()) {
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
            Se detendrá el proceso del binario <strong style="color:#5b4c91;">${tool.nombre}</strong>.
          </p>
          <div style="background:#faf9fd; border:1px solid #e3dff2; border-radius:10px; padding:10px 12px; margin-bottom:10px;">
            <div style="display:flex; justify-content:space-between; gap:8px;">
              <span style="color:#6b7280; font-weight:600;">PID / Usuario:</span>
              <span style="color:#1f2937; font-weight:700; font-family:monospace;">${pidNum} · ${proc.usuario_so || '---'}</span>
            </div>
            <div style="padding-top:6px; margin-top:6px; border-top:1px dashed #e5e2f0;">
              <div style="color:#6b7280; font-weight:600; margin-bottom:2px;">Comando:</div>
              <div style="font-family:monospace; font-size:0.75rem; color:#334155; word-break:break-all;">${proc.comando || tool.nombre}</div>
            </div>
          </div>
          <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:0.8rem; color:#844453; background:#f8f1f3; border:1px solid #e4cdd3; border-radius:8px; padding:8px 10px; margin:0;">
            <input type="checkbox" id="swal-kill-force-rt" style="width:15px; height:15px; accent-color:#844453;" />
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
        const chk = document.getElementById('swal-kill-force-rt') as HTMLInputElement | null;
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
            timer: 3500,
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
            this.verDetalle(tool, true);
            this.cargarHerramientas();
          }, 450);
          this.cdr.markForCheck();
        },
        error: (err) => {
          this._killingPid.set(null);
          const errMsg =
            err?.error?.msj ||
            err?.error?.Msj ||
            `No se pudo detener el PID ${pidNum}.`;
          Swal.fire({
            toast: true,
            position: 'top-end',
            icon: 'error',
            showConfirmButton: false,
            timer: 4200,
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

  volverLista() {
    this._selectedTool.set(null);
    this._selectedUsage.set(null);
    this._lastSync.set(null);
  }
}
