import {
  ChangeDetectorRef,
  Component,
  HostListener,
  OnInit,
  ViewEncapsulation,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import Swal from 'sweetalert2';
import { CoreDirectivesModule } from '@core/directives/directives';
import {
  ApiService,
  INIKeyInfo,
  INIListResponse,
  INISectionReadResponse,
  INISectionSummary,
} from '@services/apicore/api.service';
import { UtilService } from '@services/util/util.service';
import { SandraHelpDotComponent } from 'app/layout/components/sandra-help-dot/sandra-help-dot.component';

const PROTECTED_INI_SECTIONS = new Set([
  'globals',
  'ports',
  'paths',
  'server',
  'database',
  'log',
]);

const RE_SECTION = /^[a-zA-Z0-9._-]{1,64}$/;
const RE_KEY = /^[a-zA-Z0-9._:/-]{1,128}$/;

@Component({
  selector: 'app-ini-config',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [
    CommonModule,
    FormsModule,
    NgbModule,
    CoreDirectivesModule,
    SandraHelpDotComponent,
  ],
  templateUrl: './ini-config.component.html',
  styleUrls: ['./ini-config.component.scss'],
})
export class IniConfigComponent implements OnInit {
  // Listado de secciones
  public listMeta: INIListResponse | null = null;
  public secciones: INISectionSummary[] = [];
  public searchSection: string = '';
  public hotFilter: '' | 'true' | 'false' = '';
  public isLoadingList: boolean = false;

  // Sección activa y claves
  public selectedSectionName: string = '';
  public activeSection: INISectionReadResponse | null = null;
  public keys: INIKeyInfo[] = [];
  public searchKey: string = '';
  public isLoadingSection: boolean = false;
  public isSavingBatch: boolean = false;
  public isReloading: boolean = false;

  // Edición inline en lote
  public draftValues: Record<string, string> = {};
  public dirtyKeys = new Set<string>();

  // Modal Crear / Editar Clave
  public showKeyModal: boolean = false;
  public modalIsEdit: boolean = false;
  public modalSeccion: string = '';
  public modalClave: string = '';
  public modalValor: string = '';
  public modalComentario: string = '';
  public modalEsSecreto: boolean = false;
  public isSavingKey: boolean = false;

  // Último aviso de recarga / reinicio
  public lastActionBanner: {
    tone: 'success' | 'warn';
    text: string;
    components?: string[];
  } | null = null;

  constructor(
    private apiService: ApiService,
    private utilService: UtilService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this.cargarSecciones(true);
  }

  @HostListener('document:keydown.escape', ['$event'])
  public onEscape(event: KeyboardEvent): void {
    if (this.showKeyModal) {
      event.preventDefault();
      event.stopPropagation();
      this.cerrarModalClave();
    }
  }

  public isProtectedSection(sec: string): boolean {
    return PROTECTED_INI_SECTIONS.has((sec || '').trim().toLowerCase());
  }

  public get countHotSections(): number {
    return this.secciones.filter((s) => s.hot_reload).length;
  }

  public get countRestartSections(): number {
    return this.secciones.filter((s) => s.requiere_reinicio).length;
  }

  public get filteredKeys(): INIKeyInfo[] {
    const q = (this.searchKey || '').trim().toLowerCase();
    if (!q) return this.keys;
    return this.keys.filter(
      (k) =>
        k.clave.toLowerCase().includes(q) ||
        (!k.es_secreto && (k.valor || '').toLowerCase().includes(q)) ||
        (k.comentario || '').toLowerCase().includes(q),
    );
  }

  public isBooleanValue(val: string): boolean {
    const v = (val || '').trim().toLowerCase();
    return v === 'true' || v === 'false';
  }

  public getBoolState(clave: string): boolean {
    return (this.draftValues[clave] || '').trim().toLowerCase() === 'true';
  }

  public toggleBoolKey(clave: string): void {
    const next = this.getBoolState(clave) ? 'false' : 'true';
    this.onDraftChange(clave, next);
  }

  public onDraftChange(clave: string, newVal: string): void {
    this.draftValues[clave] = newVal;
    const orig = this.keys.find((k) => k.clave === clave);
    if (orig && orig.valor === newVal) {
      this.dirtyKeys.delete(clave);
    } else {
      this.dirtyKeys.add(clave);
    }
  }

  public descartarCambiosLote(): void {
    this.draftValues = {};
    this.dirtyKeys.clear();
    for (const k of this.keys) {
      this.draftValues[k.clave] = k.valor;
    }
    this.cdr.detectChanges();
  }

  public cargarSecciones(autoSelectFirst: boolean = false): void {
    this.isLoadingList = true;
    this.apiService
      .ConfigINIList({
        q: this.searchSection.trim() || undefined,
        hot_reload: this.hotFilter,
        muestra: 5,
      })
      .subscribe({
        next: (res) => {
          this.isLoadingList = false;
          this.listMeta = res;
          this.secciones = Array.isArray(res?.secciones) ? res.secciones : [];

          if (this.secciones.length > 0) {
            const exists = this.secciones.some((s) => s.seccion === this.selectedSectionName);
            if (autoSelectFirst || !exists) {
              const preferred =
                this.secciones.find((s) => s.seccion.toLowerCase() === 'globals') ||
                this.secciones[0];
              this.seleccionarSeccion(preferred.seccion);
            }
          } else {
            this.selectedSectionName = '';
            this.activeSection = null;
            this.keys = [];
          }
          this.cdr.detectChanges();
        },
        error: (err) => {
          this.isLoadingList = false;
          const msg = err?.error?.error || 'No se pudo leer la configuración sandra.ini';
          this.utilService.AlertMini('top-end', 'error', msg, 3500);
          this.cdr.detectChanges();
        },
      });
  }

  public setHotFilter(mode: '' | 'true' | 'false'): void {
    this.hotFilter = mode;
    this.cargarSecciones(false);
  }

  public seleccionarSeccion(seccion: string): void {
    if (!seccion) return;
    this.selectedSectionName = seccion;
    this.searchKey = '';
    this.cargarClavesSeccion(seccion);
  }

  public cargarClavesSeccion(seccion: string): void {
    this.isLoadingSection = true;
    this.apiService.ConfigINIReadSection(seccion).subscribe({
      next: (res) => {
        this.isLoadingSection = false;
        this.activeSection = res;
        this.keys = Array.isArray(res?.claves) ? res.claves : [];
        this.draftValues = {};
        this.dirtyKeys.clear();
        for (const k of this.keys) {
          this.draftValues[k.clave] = k.valor;
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoadingSection = false;
        const msg = err?.error?.error || `No se pudo leer la sección [${seccion}]`;
        this.utilService.AlertMini('top-end', 'error', msg, 3500);
        this.cdr.detectChanges();
      },
    });
  }

  public guardarCambiosLote(): void {
    if (!this.selectedSectionName || this.dirtyKeys.size === 0) return;

    const claves: Record<string, string> = {};
    this.dirtyKeys.forEach((k) => {
      const info = this.keys.find((x) => x.clave === k);
      const val = this.draftValues[k] ?? '';
      // Nunca sobrescribir un secreto con la máscara literal "***"
      if (info?.es_secreto && val.trim() === '***') {
        return;
      }
      claves[k] = val;
    });

    if (Object.keys(claves).length === 0) {
      this.dirtyKeys.clear();
      return;
    }

    this.isSavingBatch = true;
    this.apiService.ConfigINIUpdateSection(this.selectedSectionName, claves).subscribe({
      next: (res) => {
        this.isSavingBatch = false;
        const applied = res?.aplicado_en_caliente;
        const restart = res?.requiere_reinicio;
        this.lastActionBanner = {
          tone: restart ? 'warn' : 'success',
          text: restart
            ? `Sección [${this.selectedSectionName}] guardada. Algunas claves requieren reinicio del servidor Sandra.`
            : `Sección [${this.selectedSectionName}] actualizada y aplicada en caliente.`,
          components: res?.componentes_recargados || [],
        };
        this.utilService.AlertMini(
          'top-end',
          restart ? 'warning' : 'success',
          res?.message || 'Sección actualizada en sandra.ini',
          3200,
        );
        this.cargarClavesSeccion(this.selectedSectionName);
        this.cargarSecciones(false);
      },
      error: (err) => {
        this.isSavingBatch = false;
        const msg = err?.error?.error || 'Error guardando cambios en sandra.ini';
        this.utilService.AlertMini('top-end', 'error', msg, 4000);
        this.cdr.detectChanges();
      },
    });
  }

  public abrirModalNuevaClave(nuevaSeccionVacia: boolean = false): void {
    (document.activeElement as HTMLElement)?.blur();
    this.modalIsEdit = false;
    this.modalSeccion = nuevaSeccionVacia ? '' : this.selectedSectionName || 'globals';
    this.modalClave = '';
    this.modalValor = '';
    this.modalComentario = '';
    this.modalEsSecreto = false;
    this.showKeyModal = true;
    this.cdr.detectChanges();
  }

  public abrirModalEditarClave(k: INIKeyInfo): void {
    (document.activeElement as HTMLElement)?.blur();
    this.modalIsEdit = true;
    this.modalSeccion = this.selectedSectionName;
    this.modalClave = k.clave;
    this.modalValor = k.es_secreto ? '' : k.valor;
    this.modalComentario = k.comentario || '';
    this.modalEsSecreto = Boolean(k.es_secreto);
    this.showKeyModal = true;
    this.cdr.detectChanges();
  }

  public cerrarModalClave(): void {
    this.showKeyModal = false;
    this.cdr.detectChanges();
  }

  public guardarClaveModal(): void {
    const sec = (this.modalSeccion || '').trim();
    const key = (this.modalClave || '').trim();
    const val = this.modalValor ?? '';
    const com = (this.modalComentario || '').trim();

    if (!RE_SECTION.test(sec)) {
      this.utilService.AlertMini(
        'top-end',
        'warning',
        'Nombre de sección inválido (use letras, números, punto, guión o guión bajo).',
        3200,
      );
      return;
    }
    if (!RE_KEY.test(key)) {
      this.utilService.AlertMini('top-end', 'warning', 'Nombre de clave inválido.', 3000);
      return;
    }
    if (this.modalEsSecreto && val.trim() === '') {
      this.utilService.AlertMini(
        'top-end',
        'warning',
        'Indique el nuevo valor secreto para reemplazar la clave enmascarada.',
        3200,
      );
      return;
    }

    this.isSavingKey = true;
    this.apiService
      .ConfigINIUpsertKey(sec, {
        clave: key,
        valor: val,
        comentario: com || undefined,
      })
      .subscribe({
        next: (res) => {
          this.isSavingKey = false;
          this.showKeyModal = false;
          const restart = res?.requiere_reinicio;
          this.lastActionBanner = {
            tone: restart ? 'warn' : 'success',
            text: restart
              ? `Clave [${sec}].${key} guardada. Requiere reinicio para surtir efecto.`
              : `Clave [${sec}].${key} guardada y aplicada en caliente.`,
            components: res?.componentes_recargados || [],
          };
          this.utilService.AlertMini(
            'top-end',
            restart ? 'warning' : 'success',
            res?.message || 'Clave guardada en sandra.ini',
            3000,
          );
          this.selectedSectionName = sec;
          this.cargarSecciones(false);
          this.cargarClavesSeccion(sec);
        },
        error: (err) => {
          this.isSavingKey = false;
          const msg = err?.error?.error || 'Error guardando la clave en sandra.ini';
          this.utilService.AlertMini('top-end', 'error', msg, 3800);
          this.cdr.detectChanges();
        },
      });
  }

  public eliminarClave(k: INIKeyInfo): void {
    if (!this.selectedSectionName) return;
    if (this.isProtectedSection(this.selectedSectionName)) {
      this.utilService.AlertMini(
        'top-end',
        'warning',
        `La sección [${this.selectedSectionName}] está protegida; edite el valor en lugar de eliminar la clave.`,
        3600,
      );
      return;
    }

    (document.activeElement as HTMLElement)?.blur();
    Swal.fire({
      title: `¿Eliminar clave "${k.clave}"?`,
      text: `Se eliminará de la sección [${this.selectedSectionName}] en sandra.ini de forma atómica.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Sí, eliminar',
      cancelButtonText: 'Cancelar',
      customClass: {
        confirmButton: 'btn btn-danger',
        cancelButton: 'btn btn-outline-secondary ml-1',
      },
      buttonsStyling: false,
    }).then((result) => {
      if (!result.isConfirmed) return;
      this.apiService.ConfigINIDeleteKey(this.selectedSectionName, k.clave).subscribe({
        next: (res) => {
          this.utilService.AlertMini('top-end', 'success', res?.message || 'Clave eliminada', 2600);
          this.cargarClavesSeccion(this.selectedSectionName);
          this.cargarSecciones(false);
        },
        error: (err) => {
          const msg = err?.error?.error || 'No se pudo eliminar la clave';
          this.utilService.AlertMini('top-end', 'error', msg, 3800);
        },
      });
    });
  }

  public recargarTodoEnCaliente(): void {
    this.isReloading = true;
    this.apiService.ConfigINIReload().subscribe({
      next: (res) => {
        this.isReloading = false;
        this.lastActionBanner = {
          tone: 'success',
          text: res?.message || 'Configuración sandra.ini recargada en caliente.',
          components: res?.componentes_recargados || [],
        };
        this.utilService.AlertMini('top-end', 'success', 'sandra.ini recargado en caliente', 2800);
        this.cargarSecciones(false);
        if (this.selectedSectionName) {
          this.cargarClavesSeccion(this.selectedSectionName);
        }
      },
      error: (err) => {
        this.isReloading = false;
        const msg = err?.error?.error || 'Error al recargar sandra.ini en caliente';
        this.utilService.AlertMini('top-end', 'error', msg, 3800);
        this.cdr.detectChanges();
      },
    });
  }
}
