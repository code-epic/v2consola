import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  OnDestroy,
  OnInit,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { NgbActiveModal } from '@ng-bootstrap/ng-bootstrap';
import { NgSelectModule } from '@ng-select/ng-select';
import { Subject, of } from 'rxjs';
import { catchError, takeUntil } from 'rxjs/operators';
import { ApiService, IAPICore } from '@services/apicore/api.service';
import { ConexionesService } from '@services/networks/connections.service';
import { UtilService } from '@services/util/util.service';
import { environment } from 'environments/environment';

@Component({
  selector: 'app-wizard-modal',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, NgSelectModule],
  templateUrl: './app-wizard-modal.component.html',
  styleUrls: ['./app-wizard-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppWizardModalComponent implements OnInit, OnDestroy {
  private readonly destroy$ = new Subject<void>();

  public currentStep: 1 | 2 | 3 | 4 = 1;
  public isBusy: boolean = false;
  public isTestingConn: boolean = false;
  public showConnPassword: boolean = false;
  public testConnFeedback: { ok: boolean; message: string } | null = null;

  // Catálogos cargados
  public existingConnections: any[] = [];
  public existingSchemas: any[] = [];
  public serverHosts: any[] = [];

  public readonly tiposInstalacion = [
    { id: '1', descripcion: 'PRE-INSTALADA' },
    { id: '2', descripcion: 'INSTALAR' },
    { id: '3', descripcion: 'REPOSITORIO' },
  ];

  public readonly estatusAppOptions = [
    { id: 0, descripcion: 'PENDIENTE' },
    { id: 1, descripcion: 'CLONADO / PROCESADO' },
  ];

  public readonly sistemasOperativos = [
    { id: 'LINUX', descripcion: 'LINUX' },
    { id: 'WINNDOWS', descripcion: 'WINDOWS' },
    { id: 'MACOS', descripcion: 'MACOS' },
  ];

  public readonly basesDatosOptions = [
    { id: 'MONGODB', descripcion: 'MONGODB' },
    { id: 'POSTGRES', descripcion: 'POSTGRESQL' },
    { id: 'MYSQL', descripcion: 'MYSQL' },
    { id: 'MARIADB', descripcion: 'MARIADB' },
    { id: 'SQLSERVER', descripcion: 'SQL SERVER' },
    { id: 'ORACLE', descripcion: 'ORACLE' },
  ];

  public readonly lenguajesAppOptions = [
    { id: 'TSC', descripcion: 'ANGULAR' },
    { id: 'GO', descripcion: 'GOLANG' },
    { id: 'HCJS', descripcion: 'HTML / CSS3 / JS' },
    { id: 'PHP', descripcion: 'PHP' },
    { id: 'PYC', descripcion: 'PYTHON' },
    { id: 'J2EE', descripcion: 'JAVA J2EE' },
    { id: 'VBN', descripcion: 'VISUAL STUDIO .NET' },
  ];

  // Modo paso 2 y paso 3
  public connMode: 'new' | 'existing' = 'new';
  public menuMode: 'new' | 'clone' = 'new';
  public selectedExistingConnCtrl = new FormControl<string | null>(null);
  public selectedCloneSchemaCtrl = new FormControl<string | null>(null);

  // Estado resultante del Wizard
  public activeApp: { id: string; nombre: string; url: string; version: string } | null = null;
  public linkedConnection: { id: string; driver: string; host: string; basedatos?: string } | null = null;
  public savedMenuCount: number = 0;

  // Paso 1: Formulario de Aplicación (patrón completo applications/install)
  public appForm = new FormGroup({
    nombre: new FormControl<string>('', [Validators.required, Validators.minLength(2)]),
    proyecto: new FormControl<string>('', [Validators.required]),
    estatus: new FormControl<number>(0, [Validators.required]),
    tipo: new FormControl<string>('3', [Validators.required]),
    origen: new FormControl<string>('github.com', [Validators.required]),
    sistema: new FormControl<string>('LINUX', [Validators.required]),
    lenguaje: new FormControl<string>('TSC', [Validators.required]),
    basedatos: new FormControl<string>('MONGODB', [Validators.required]),
    version: new FormControl<string>('1.0.0', [Validators.required]),
    repositorio: new FormControl<string>('', [Validators.required]),
    rama: new FormControl<string>('main', [Validators.required]),
    usuario: new FormControl<string>('', [Validators.required]),
    clave: new FormControl<string>(''),
    puntomontaje: new FormControl<string>(''),
    observacion: new FormControl<string>('', [Validators.required]),
  });

  // Paso 2: Formulario de Conexión
  public readonly driverOptions = [
    { id: 'mongodb', name: 'MongoDB' },
    { id: 'postgres', name: 'PostgreSQL' },
    { id: 'mysql', name: 'MySQL / MariaDB' },
    { id: 'mssql', name: 'SQL Server' },
    { id: 'puenteurl', name: 'Puente URL / REST' },
  ];

  public connForm = new FormGroup({
    id: new FormControl<string>({ value: '', disabled: true }, [Validators.required, Validators.minLength(2)]),
    driver: new FormControl<string>('mongodb', [Validators.required]),
    host: new FormControl<string>('127.0.0.1', [Validators.required]),
    puerto: new FormControl<string>('27017', [Validators.required]),
    basedatos: new FormControl<string>('', [Validators.required]),
    usuario: new FormControl<string>(''),
    clave: new FormControl<string>(''),
    protocolo: new FormControl<string>('mongodb'),
    url: new FormControl<string>(''),
    descripcion: new FormControl<string>(''),
  });

  // Paso 3: Definición de Menú (Nuevo Esquema de Aplicación, id = nombre de la aplicación)
  public menuItems: { nombre: string; url: string; icono: string; clase: 'item' | 'collapsible'; color: string }[] = [
    {
      nombre: 'Inicio',
      url: '/home',
      icono: 'home',
      clase: 'item',
      color: '#7367f0',
    },
  ];

  public menuMetaForm = new FormGroup({
    version: new FormControl<string>('1.0.0', [Validators.required]),
    url: new FormControl<string>('https://localhost/app/'),
    autor: new FormControl<string>('Sandra Server'),
    comentario: new FormControl<string>(''),
  });

  public newMenuItemForm = new FormGroup({
    nombre: new FormControl<string>('', [Validators.required]),
    url: new FormControl<string>('/', [Validators.required]),
    icono: new FormControl<string>('layers'),
    clase: new FormControl<'item' | 'collapsible'>('item'),
  });

  public readonly iconChoices = [
    'home', 'layers', 'shield', 'users', 'database', 'activity', 'settings', 'file-text', 'folder', 'terminal',
  ];

  constructor(
    public activeModal: NgbActiveModal,
    private apiService: ApiService,
    private conexionesService: ConexionesService,
    private utilService: UtilService,
    private router: Router,
    private cdr: ChangeDetectorRef,
  ) {}

  get observacionLength(): number {
    return String(this.appForm.get('observacion')?.value || '').length;
  }

  get selectedExistingConnection(): any | null {
    const id = this.selectedExistingConnCtrl.value;
    if (!id) return null;
    return this.existingConnections.find((c) => c.id === id) || null;
  }

  getDriverMeta(driver?: string): { short: string; bg: string; color: string } {
    const d = String(driver || '').toLowerCase();
    if (d.includes('mongo')) return { short: 'MG', bg: '#dcfce7', color: '#15803d' };
    if (d.includes('post')) return { short: 'PG', bg: '#e0f2fe', color: '#0369a1' };
    if (d.includes('mysql') || d.includes('maria')) return { short: 'MY', bg: '#fef3c7', color: '#b45309' };
    if (d.includes('mssql') || d.includes('sqlserver')) return { short: 'MS', bg: '#fee2e2', color: '#b91c1c' };
    if (d.includes('puente')) return { short: 'WS', bg: '#ede9fe', color: '#63549c' };
    return { short: 'DB', bg: '#f1f5f9', color: '#475569' };
  }

  ngOnInit(): void {
    this.cargarCatalogos();

    this.appForm.get('nombre')?.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe((val) => {
        if (val && !this.appForm.get('proyecto')?.dirty) {
          this.appForm.get('proyecto')?.setValue(String(val).trim(), { emitEvent: false });
        }
      });

    this.connForm.get('driver')?.valueChanges
      .pipe(takeUntil(this.destroy$))
      .subscribe((drv) => {
        const defaultPorts: Record<string, string> = {
          mongodb: '27017',
          postgres: '5432',
          mysql: '3306',
          mssql: '1433',
          puenteurl: '443',
        };
        if (drv && defaultPorts[drv]) {
          this.connForm.get('puerto')?.setValue(defaultPorts[drv]);
          this.connForm.get('protocolo')?.setValue(drv === 'puenteurl' ? 'https' : drv);
        }
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  private cargarCatalogos(): void {
    const repoHosts = [
      { id: 'REPOSITORIO', host: 'github.com', descripcion: '@GITHUB' },
      { id: 'REPOSITORIO', host: 'gitlab.com', descripcion: '@GITLAB' },
      { id: 'REPOSITORIO', host: 'code-epic.io', descripcion: '@GITEA' },
    ];
    const reqHosts: IAPICore = { funcion: '_SYS_LstComunicaciones', parametros: '', valores: {} };
    this.apiService.Ejecutar(reqHosts).pipe(catchError(() => of([])), takeUntil(this.destroy$)).subscribe((res: any) => {
      const list = Array.isArray(res) ? res : (Array.isArray(res?.Cuerpo) ? res.Cuerpo : []);
      this.serverHosts = [...list, ...repoHosts].map((h: any) => ({
        ...h,
        host: h.host || h.ip || h.descripcion || '',
        label: `${h.host || h.ip || h.descripcion}${h.descripcion ? ' · ' + h.descripcion : ''}`,
      }));
      this.cdr.markForCheck();
    });

    const reqDrivers: IAPICore = { funcion: environment.functions.LISTAR_DRIVERS, parametros: '', valores: {} };
    this.apiService.Ejecutar(reqDrivers).pipe(catchError(() => of(null)), takeUntil(this.destroy$)).subscribe((res: any) => {
      const list = Array.isArray(res?.Cuerpo) ? res.Cuerpo : (Array.isArray(res) ? res : []);
      this.existingConnections = list.map((c: any) => ({
        ...c,
        id: c.id || c.basedatos || '',
        label: `${c.id || 'Conexión'} · ${c.driver || 'db'} (${c.host || 'localhost'})`,
      }));
      this.cdr.markForCheck();
    });

    const reqSchemas: IAPICore = { funcion: environment.functions.LISTAR_ESQUEMAS_APLICACIONES, parametros: '', valores: '' };
    this.apiService.Ejecutar(reqSchemas).pipe(catchError(() => of(null)), takeUntil(this.destroy$)).subscribe((res: any) => {
      let cuerpo = res?.Cuerpo !== undefined ? res.Cuerpo : res;
      if (typeof cuerpo === 'string') {
        try { cuerpo = JSON.parse(cuerpo); } catch { cuerpo = []; }
      }
      const list = Array.isArray(cuerpo) ? cuerpo : [];
      this.existingSchemas = list.map((s: any) => ({
        ...s,
        id: s.id || s.nombre,
        label: `${s.nombre || s.id} (${Array.isArray(s?.Rol?.Menu) ? s.Rol.Menu.length : 0} módulos)`,
      }));
      this.cdr.markForCheck();
    });
  }

  public goToStep(step: 1 | 2 | 3 | 4): void {
    if (step > 1 && !this.activeApp) return;
    this.currentStep = step;
    this.cdr.markForCheck();
  }

  // =========================================================================
  // PASO 1: REGISTRAR APLICACIÓN
  // =========================================================================
  public submitStep1(): void {
    if (this.appForm.invalid) {
      this.appForm.markAllAsTouched();
      this.utilService.AlertMini('top-end', 'warning', 'Complete los campos obligatorios de la aplicación.', 2800);
      return;
    }

    const v = this.appForm.getRawValue();
    const nombre = String(v.nombre || '').trim();
    const slug = nombre
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '');
    const appId = `sandra.app.${slug || 'custom'}`;

    const payload: any = {
      nombre,
      llave: `${nombre}.sse`,
      estatus: Number(v.estatus ?? 0),
      proyecto: String(v.proyecto || nombre).trim(),
      rama: String(v.rama || 'main').trim(),
      tipo: String(v.tipo || '3').trim(),
      origen: String(v.origen || '').trim(),
      sistema: String(v.sistema || 'LINUX').trim(),
      repositorio: String(v.repositorio || '').trim(),
      usuario: String(v.usuario || '').trim(),
      clave: String(v.clave || '').trim(),
      puntomontaje: String(v.puntomontaje || '').trim(),
      basedatos: String(v.basedatos || 'MONGODB').trim(),
      version: String(v.version || '1.0.0').trim(),
      lenguaje: String(v.lenguaje || 'TSC').trim(),
      observacion: String(v.observacion || '').trim().toUpperCase(),
    };

    const req: IAPICore = {
      funcion: environment.functions.INSERTAR_APLICACION,
      parametros: '',
      valores: JSON.stringify(payload),
    };

    this.isBusy = true;
    this.cdr.markForCheck();
    this.apiService.Ejecutar(req).pipe(takeUntil(this.destroy$)).subscribe({
      next: (data: any) => {
        this.isBusy = false;
        if (data?.tipo === 1 || data?.estatus === 'ok' || data?.msj) {
          this.activeApp = {
            id: String(data?.msj || appId),
            nombre: payload.nombre,
            url: payload.repositorio,
            version: payload.version,
          };
          this.menuMetaForm.patchValue({
            version: payload.version || '1.0.0',
            url: payload.puntomontaje || payload.repositorio || `https://localhost/app/${slug || 'app'}`,
            autor: payload.usuario || 'Sandra Server',
            comentario: payload.observacion || `Esquema inicial de ${payload.nombre}`,
          });
          this.utilService.AlertMini('top-end', 'success', `Aplicación "${payload.nombre}" registrada.`, 2500);
          this.prepararDefaultsPaso2();
          this.currentStep = 2;
        } else {
          this.utilService.AlertMini('top-end', 'error', 'No se pudo registrar la aplicación.', 3000);
        }
        this.cdr.markForCheck();
      },
      error: () => {
        this.isBusy = false;
        this.utilService.AlertMini('top-end', 'error', 'Error de red al registrar la aplicación.', 3000);
        this.cdr.markForCheck();
      },
    });
  }

  private generarIniciales4(nombre: string): string {
    const clean = String(nombre || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9\s]/g, ' ')
      .trim();
    const words = clean.split(/\s+/).filter((w) => w && !['DE', 'DEL', 'LA', 'LAS', 'EL', 'LOS', 'Y', 'EN'].includes(w));
    let initials = words.map((w) => w[0]).join('');
    if (initials.length < 4) {
      const compact = clean.replace(/\s+/g, '');
      for (const ch of compact) {
        if (initials.length >= 4) break;
        if (!initials.includes(ch) || words.length <= 1) {
          initials += ch;
        }
      }
      while (initials.length < 4) {
        initials += compact[initials.length % Math.max(1, compact.length)] || 'X';
      }
    }
    return initials.slice(0, 4);
  }

  private prepararDefaultsPaso2(): void {
    if (!this.activeApp) return;
    const initials4 = this.generarIniciales4(this.activeApp.nombre || this.activeApp.id);
    this.connForm.get('id')?.setValue(`SSA${initials4}`);

    const slug = this.activeApp.id.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!this.connForm.get('basedatos')?.value) {
      this.connForm.get('basedatos')?.setValue(slug);
    }
    if (!this.connForm.get('descripcion')?.value) {
      this.connForm.get('descripcion')?.setValue(`Conexión principal de ${this.activeApp.nombre}`);
    }
  }

  // =========================================================================
  // PASO 2: CREAR O ASOCIAR CONEXIÓN
  // =========================================================================
  private buildConnectionPayload(): any {
    const v = this.connForm.getRawValue();
    return {
      id: String(v.id || '').trim(),
      driver: String(v.driver || 'mongodb').trim(),
      host: String(v.host || '').trim(),
      puerto: String(v.puerto || '').trim(),
      basedatos: String(v.basedatos || '').trim(),
      usuario: String(v.usuario || '').trim(),
      clave: String(v.clave || '').trim(),
      protocolo: String(v.protocolo || v.driver || 'mongodb').trim(),
      url: String(v.url || '').trim(),
      descripcion: String(v.descripcion || '').trim(),
      aplicacion: this.activeApp?.nombre || this.activeApp?.id || '',
      estatus: true,
    };
  }

  public testConnection(): void {
    if (this.connForm.invalid) {
      this.connForm.markAllAsTouched();
      this.utilService.AlertMini('top-end', 'warning', 'Complete ID, driver, host, puerto y base de datos.', 2500);
      return;
    }
    this.isTestingConn = true;
    this.testConnFeedback = null;
    this.cdr.markForCheck();

    this.conexionesService
      .EvaluarConexion(this.buildConnectionPayload(), 'evaluarconexion')
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (res: any) => {
          this.isTestingConn = false;
          const ok = res?.estatus === 'ok' || res?.tipo === 1 || res?.conectado === true;
          this.testConnFeedback = {
            ok,
            message: res?.mensaje || res?.msj || (ok ? 'Conexión verificada correctamente.' : 'No se pudo establecer conexión.'),
          };
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.isTestingConn = false;
          this.testConnFeedback = {
            ok: false,
            message: err?.error?.error || 'Error probando conectividad con el servidor.',
          };
          this.cdr.markForCheck();
        },
      });
  }

  public submitStep2(): void {
    if (!this.activeApp) return;

    let payload: any;
    if (this.connMode === 'existing') {
      const found = this.selectedExistingConnection;
      if (!found) {
        this.utilService.AlertMini('top-end', 'warning', 'Seleccione una conexión existente.', 2500);
        return;
      }
      payload = {
        ...found,
        aplicacion: this.activeApp.nombre || this.activeApp.id,
      };
      delete payload.label;
    } else {
      if (this.connForm.invalid) {
        this.connForm.markAllAsTouched();
        this.utilService.AlertMini('top-end', 'warning', 'Complete los datos obligatorios de la conexión.', 2500);
        return;
      }
      payload = this.buildConnectionPayload();
    }

    const obj = {
      coleccion: environment.colecciones.SYS_DRIVERS,
      objeto: payload,
      donde: JSON.stringify({ id: payload.id }),
      driver: environment.driver.PRINCIPAL,
      upsert: true,
    };

    this.isBusy = true;
    this.cdr.markForCheck();
    this.apiService.ExecColeccion(obj).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.isBusy = false;
        this.linkedConnection = {
          id: payload.id,
          driver: payload.driver || 'db',
          host: payload.host || 'localhost',
          basedatos: payload.basedatos || '',
        };
        this.utilService.AlertMini('top-end', 'success', `Conexión "${payload.id}" asociada a ${this.activeApp?.nombre}.`, 2500);
        this.currentStep = 3;
        this.cdr.markForCheck();
      },
      error: () => {
        this.isBusy = false;
        this.utilService.AlertMini('top-end', 'error', 'Error al guardar/asociar la conexión.', 3000);
        this.cdr.markForCheck();
      },
    });
  }

  // =========================================================================
  // PASO 3: DEFINIR MENÚ (Nuevo Esquema de Aplicación, id = nombre app)
  // =========================================================================
  public addMenuItem(): void {
    if (this.newMenuItemForm.invalid) return;
    const v = this.newMenuItemForm.getRawValue();
    this.menuItems = [
      ...this.menuItems,
      {
        nombre: String(v.nombre || '').trim(),
        url: String(v.url || '/').trim(),
        icono: String(v.icono || 'layers').trim(),
        clase: v.clase === 'collapsible' ? 'collapsible' : 'item',
        color: '#7367f0',
      },
    ];
    this.newMenuItemForm.reset({ nombre: '', url: '/', icono: 'layers', clase: 'item' });
    this.cdr.markForCheck();
  }

  public removeMenuItem(idx: number): void {
    this.menuItems = this.menuItems.filter((_, i) => i !== idx);
    this.cdr.markForCheck();
  }

  public submitStep3(): void {
    if (!this.activeApp) return;

    let finalMenu: any[] = [];
    if (this.menuMode === 'clone') {
      const selId = this.selectedCloneSchemaCtrl.value;
      const found = this.existingSchemas.find((s) => s.id === selId);
      if (!found) {
        this.utilService.AlertMini('top-end', 'warning', 'Seleccione un esquema de menú para asociar.', 2500);
        return;
      }
      finalMenu = Array.isArray(found?.Rol?.Menu) ? JSON.parse(JSON.stringify(found.Rol.Menu)) : [];
    } else {
      if (this.menuItems.length === 0) {
        this.utilService.AlertMini('top-end', 'warning', 'Agregue al menos un ítem de menú.', 2500);
        return;
      }
      finalMenu = this.menuItems.map((m) => ({
        nombre: m.nombre,
        url: m.url,
        icono: m.icono,
        clase: m.clase,
        color: m.color,
        SubMenu: [],
        Privilegios: [],
      }));
    }

    // En Nuevo Esquema de Aplicación el id es el mismo nombre de la aplicación
    const schemaId = this.activeApp.nombre;
    const meta = this.menuMetaForm.getRawValue();
    const schemaObj = {
      id: schemaId,
      nombre: this.activeApp.nombre,
      version: String(meta.version || this.activeApp.version || '1.0.0').trim(),
      url: String(meta.url || this.activeApp.url || '').trim(),
      autor: String(meta.autor || 'Sandra Server').trim(),
      comentario: String(meta.comentario || '').trim(),
      Rol: {
        nombre: 'Administrador',
        descripcion: `Esquema base de ${this.activeApp.nombre}`,
        Menu: finalMenu,
      },
    };

    const fnx = {
      coleccion: environment.colecciones.SYS_SCHEMA,
      objeto: schemaObj,
      donde: JSON.stringify({ id: schemaId }),
      driver: environment.driver.PRINCIPAL,
      upsert: true,
    };

    this.isBusy = true;
    this.cdr.markForCheck();
    this.apiService.ExecColeccion(fnx).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.isBusy = false;
        this.savedMenuCount = finalMenu.length;
        this.utilService.AlertMini('top-end', 'success', `Esquema de menú "${schemaId}" guardado.`, 2600);
        this.currentStep = 4;
        this.cdr.markForCheck();
      },
      error: () => {
        this.isBusy = false;
        this.utilService.AlertMini('top-end', 'error', 'Error al guardar el esquema de menú.', 3000);
        this.cdr.markForCheck();
      },
    });
  }

  public navigateAndClose(route: string): void {
    this.activeModal.close('navigate');
    this.router.navigate([route]);
  }
}
