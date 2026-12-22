import { ChangeDetectorRef, Component, OnInit, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { NgSelectModule } from '@ng-select/ng-select';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
import { SandraHelpDotComponent } from 'app/layout/components/sandra-help-dot/sandra-help-dot.component';
import { CoreDirectivesModule } from '@core/directives/directives';
import { CorePipesModule } from '@core/pipes/pipes.module';
import { ForensicExplorerComponent } from './forensic-explorer/forensic-explorer.component';
import { IniConfigComponent } from './ini-config/ini-config.component';
import { SandraSkeletonComponent } from 'app/shared/components/sandra-skeleton/sandra-skeleton.component';
import { ApiService, IAPICore, IConfiguracion } from '@services/apicore/api.service';
import { UtilService } from '@services/util/util.service';
import { DominioService } from '@services/seguridad/dominio.service';
import { environment } from 'environments/environment';
import Swal from 'sweetalert2';
import jwt_decode from "jwt-decode";





@Component({
    selector: 'app-rule',
    templateUrl: './rule.component.html',
    styleUrls: ['./rule.component.scss'],
    encapsulation: ViewEncapsulation.None,
    standalone: true,
    imports: [
        CommonModule,
        ReactiveFormsModule,
        NgbModule,
        NgSelectModule,
        ContentHeaderComponent,
        SandraHelpDotComponent,
        CoreDirectivesModule,
        CorePipesModule,
        ForensicExplorerComponent,
        IniConfigComponent,
        SandraSkeletonComponent,
    ]
})
export class RuleComponent implements OnInit {

  public contentHeader: object;
  public seccionActiva: 'forensic' | 'aplicaciones' | 'ini' = 'forensic';

  public xAPI: IAPICore = {
    funcion: '',
    parametros: '',
    valores: {},
  };

  // Propiedades para la nueva interfaz
  public lstAplicaciones = [];
  public aplicacionSeleccionada: any;
  public configuracion: IConfiguracion;
  public isLoadingApp = false;
  public isLoadingConfig = false;
  public isSaving = false;

  // Control del Stepper Híbrido (Pasos 1 al 4)
  public pasoActual = 1;
  public totalPasos = 4;
  public showCertPass = false;

  public aplicacionSeleccionadaCtrl = new FormControl('');
  public configuracionEstatusCtrl = new FormControl(false);
  public configuracionSesionTiempoCtrl = new FormControl(300);
  public configuracionSesionUnidadCtrl = new FormControl('segundos');
  public configuracionEncriptamientoCtrl = new FormControl('SHA256');
  public configuracionEndpointsLoginCtrl = new FormControl('');
  public configuracionEndpointsOficinasCtrl = new FormControl('');
  public configuracionEndpointsEstadosCtrl = new FormControl('');
  public configuracionEndpointsDirectorioActivoCtrl = new FormControl('');
  public configuracionTrazaNivelCtrl = new FormControl('MEDIA');
  public configuracionAuditorNombreCtrl = new FormControl('');
  public configuracionAuditorNacionalidadCtrl = new FormControl('V');
  public configuracionAuditorCedulaCtrl = new FormControl('');
  public configuracionDirectorNombreCtrl = new FormControl('');
  public configuracionDirectorNacionalidadCtrl = new FormControl('V');
  public configuracionDirectorCedulaCtrl = new FormControl('');
  public configuracionMembreteL1Ctrl = new FormControl('');
  public configuracionMembreteL2Ctrl = new FormControl('');
  public configuracionMembreteL3Ctrl = new FormControl('');
  public configuracionCertificadoPassCtrl = new FormControl('');

  public unidadesTiempo = [
    { id: 'horas', name: 'Horas', icon: 'clock' },
    { id: 'minutos', name: 'Minutos', icon: 'watch' },
    { id: 'segundos', name: 'Segundos', icon: 'watch' }
  ];

  public tiposEncriptamiento = [
    { id: 'MD5', name: 'MD5', nivel: 'Legado', desc: 'Compatibilidad con sistemas heredados' },
    { id: 'SHA256', name: 'SHA256', nivel: 'Recomendado', desc: 'Estándar equilibrado de seguridad y rendimiento' },
    { id: 'SHA512', name: 'SHA512', nivel: 'Máximo', desc: 'Hash criptográfico extendido de 512 bits' }
  ];

  public presetsSesion = [
    { label: '5 min', tiempo: 5, unidad: 'minutos' },
    { label: '15 min', tiempo: 15, unidad: 'minutos' },
    { label: '30 min', tiempo: 30, unidad: 'minutos' },
    { label: '1 hora', tiempo: 1, unidad: 'horas' },
    { label: '8 horas', tiempo: 8, unidad: 'horas' }
  ];

  public token: any

  constructor(
    private apiService: ApiService,
    private utilService: UtilService,
    private cdr: ChangeDetectorRef,
    public dominioService: DominioService
  ) { }

  get canWriteAppSeleccionada(): boolean {
    if (!this.aplicacionSeleccionada) return false;
    return this.dominioService.canWriteApp(this.aplicacionSeleccionada);
  }

  get isAppSeleccionadaSoloLectura(): boolean {
    if (!this.aplicacionSeleccionada) return false;
    return this.dominioService.isReadOnlyApp(this.aplicacionSeleccionada);
  }

  ngOnInit(): void {
    this.token = jwt_decode(sessionStorage.getItem("token"));

    this.contentHeader = {
      headerTitle: 'Reglas de Seguridad',
      actionButton: true,
      breadcrumb: {
        type: '',
        links: [
          { name: 'Principal', isLink: true, link: '/home' },
          { name: 'Seguridad', isLink: false },
          { name: 'Reglas', isLink: false },
        ],
      },
    };
    this.cargarAplicaciones();
  }

  cambiarSeccion(seccion: 'forensic' | 'aplicaciones' | 'ini'): void {
    this.seccionActiva = seccion;
  }

  cargarAplicaciones() {
    this.isLoadingApp = true;
    this.xAPI = {} as IAPICore
    this.xAPI.funcion = environment.functions.CONSULTAR_APLICACIONES;
    this.xAPI.parametros = '';
    this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        const filtradas = this.dominioService.filterByDominio(
          Array.isArray(data) ? data : [],
          (e) => e,
        );
        this.lstAplicaciones = filtradas.map((e) => {
          e.name = `${e.id}  (${e.nombre})`;
          e.soloLectura = this.dominioService.isReadOnlyApp(e);
          return e;
        });
        this.isLoadingApp = false;
        this.cdr.detectChanges();
      },
      (error) => {
        console.error('Error cargando las aplicaciones:', error);
        this.isLoadingApp = false;
        this.cdr.detectChanges();
      }
    );
  }

  /**
   * Carga la configuración de seguridad para la aplicación seleccionada.
   * Se ejecuta cada vez que el usuario cambia la selección en el dropdown.
   * @param event - El evento de cambio del ng-select, contiene el ID de la app.
   */
  cargarConfiguracionApp(event: any) {
    if (!event) {
      this.aplicacionSeleccionada = null;
      this.configuracion = null;
      this.isLoadingConfig = false;
      this.pasoActual = 1;
      return;
    }

    this.aplicacionSeleccionada = event;
    this.isLoadingConfig = true;
    this.configuracion = null;
    this.pasoActual = 1;
    const appId = event.id;
    this.xAPI = {} as IAPICore
    this.xAPI.funcion = environment.functions.CONSULTAR_CONFIGURACION_APP;
    this.xAPI.parametros = appId;
    this.xAPI.valores = {};

    this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        if (data != null && data.length > 0) {
          // Fusionar datos de API con valores por defecto para nunca tener undefined
          this.configuracion = { ...this.crearConfiguracionDefecto(appId), ...data[0] };
        } else {
          this.configuracion = this.crearConfiguracionDefecto(appId);
        }
        this.syncFormControlsFromConfig();
        this.isLoadingConfig = false;
        this.cdr.detectChanges();
      },
      (error) => {
        console.error('Error al cargar la configuración de la aplicación:', error);
        this.configuracion = this.crearConfiguracionDefecto(appId);
        this.syncFormControlsFromConfig();
        this.isLoadingConfig = false;
        this.utilService.AlertMini('top-end', 'error', 'No se pudo cargar la configuración.', 3000);
        this.cdr.detectChanges();
      }
    );
  }

  /**
   * Crea un objeto de configuración por defecto cuando no existe uno para la app.
   * @param appId - El ID de la aplicación.
   * @returns Un objeto de configuración por defecto.
   */
  crearConfiguracionDefecto(appId: string): IConfiguracion {

    const now = new Date().toISOString();
    const usuario = this.token?.Usuario?.nombre ?? '';

    return {
      id: appId,
      estatus: true,
      sesion: { tiempo: 300, unidad: 'segundos' },
      endpoints: { login: '', oficinas: '', estados: '', directorioActivo: '' },
      traza: { nivel: 'MEDIA' },
      creado: now,
      actualizado: now,
      usuariocreado: usuario,
      usuarioactualizado: usuario,
      encriptamiento: 'SHA256',
      certificado_digital: '',
      certificado_pass: '',
      // Auditor
      auditor_nombre: '',
      auditor_nacionalidad: 'V',
      auditor_cedula: '',
      auditor_firma: '',
      // Director
      director_nombre: '',
      director_nacionalidad: 'V',
      director_cedula: '',
      director_firma: '',
      // Membrete
      membrete_l1: '',
      membrete_l2: '',
      membrete_l3: '',
      logo_membrete: '',
    } as any;
  }

  // =========================================================================
  // Control de Navegación del Stepper Híbrido
  // =========================================================================
  irAPaso(paso: number) {
    if (paso >= 1 && paso <= this.totalPasos) {
      this.pasoActual = paso;
      this.cdr.detectChanges();
    }
  }

  siguientePaso() {
    if (this.pasoActual < this.totalPasos) {
      this.pasoActual++;
      this.cdr.detectChanges();
    }
  }

  anteriorPaso() {
    if (this.pasoActual > 1) {
      this.pasoActual--;
      this.cdr.detectChanges();
    }
  }

  toggleCertPass() {
    this.showCertPass = !this.showCertPass;
  }

  aplicarPresetSesion(tiempo: number, unidad: string): void {
    this.configuracionSesionTiempoCtrl.setValue(tiempo);
    this.configuracionSesionUnidadCtrl.setValue(unidad);
  }

  seleccionarAplicacionRapida(app: any): void {
    if (!app) return;
    this.aplicacionSeleccionadaCtrl.setValue(app.id);
    this.cargarConfiguracionApp(app);
  }

  get sesionEnSegundosLive(): number {
    const tiempo = Number(this.configuracionSesionTiempoCtrl.value) || 0;
    const unidad = this.configuracionSesionUnidadCtrl.value || 'segundos';
    switch (unidad) {
      case 'horas':
        return tiempo * 3600;
      case 'minutos':
        return tiempo * 60;
      default:
        return tiempo;
    }
  }

  get endpointsConfiguradosCount(): number {
    const vals = [
      this.configuracionEndpointsLoginCtrl.value,
      this.configuracionEndpointsOficinasCtrl.value,
      this.configuracionEndpointsEstadosCtrl.value,
      this.configuracionEndpointsDirectorioActivoCtrl.value,
    ];
    return vals.filter((v) => !!(v && String(v).trim().length > 0)).length;
  }

  esUrlValidaOGenerica(val: string | null): boolean {
    if (!val || !val.trim()) return true;
    const v = val.trim();
    return v.startsWith('http://') || v.startsWith('https://') || v.startsWith('/');
  }

  copiarValor(val: string | null): void {
    if (!val || !val.trim()) return;
    navigator.clipboard?.writeText(val.trim()).then(() => {
      this.utilService.AlertMini('top-end', 'success', 'Copiado al portapapeles', 1600);
    });
  }

  /**
   * Guarda la configuración actual en la base de datos.
   */
  guardarConfiguracion() {
    if (!this.canWriteAppSeleccionada) {
      this.utilService.AlertMini('top-end', 'warning', 'Tu dominio es de solo lectura para esta aplicación.', 3200);
      return;
    }
    if (this.isSaving) return;
    this.isSaving = true;
    this.syncConfigFromFormControls();
    this.configuracion.actualizado = new Date().toISOString();
    this.configuracion.usuarioactualizado = this.token?.Usuario?.nombre ?? 'Administrador';

    const fnx = {
      coleccion: environment.colecciones.SYS_CONFIG,
      objeto: this.configuracion,
      donde: JSON.stringify({ id: this.configuracion.id }),
      driver: environment.driver.PRINCIPAL,
      upsert: true,
    };

    this.apiService.ExecColeccion(fnx).subscribe(
      () => {
        this.ActualizarTokens();
      },
      (error) => {
        this.isSaving = false;
        console.error('Error al guardar la configuración:', error);
        this.utilService.AlertMini('top-end', 'error', 'Ocurrió un error al guardar.', 3000);
        this.cdr.detectChanges();
      }
    );
  }

  ActualizarTokens() {
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.ACTUALIZAR_TOKENS;
    let app = this.configuracion;
    this.xAPI.parametros = `${app.id},${this.convertirASegundos()},${this.convertirTraza(app.traza.nivel)},${app.traza.nivel}`;
    this.xAPI.valores = {};

    this.apiService.Ejecutar(this.xAPI).subscribe(
      () => {
        this.isSaving = false;
        this.utilService.AlertMini('top-end', 'success', '¡Configuración de seguridad guardada exitosamente!', 3000);
        this.cdr.detectChanges();
      },
      (error) => {
        this.isSaving = false;
        console.error('Error al actualizar tokens:', error);
        this.utilService.AlertMini('top-end', 'error', 'Ocurrió un error al actualizar tokens.', 3000);
        this.cdr.detectChanges();
      }
    );
  }


  syncFormControlsFromConfig() {
    if (!this.configuracion) return
    this.configuracionEstatusCtrl.setValue(this.configuracion.estatus === true)
    this.configuracionSesionTiempoCtrl.setValue(this.configuracion.sesion?.tiempo ?? 300)
    this.configuracionSesionUnidadCtrl.setValue(this.configuracion.sesion?.unidad ?? 'segundos')
    this.configuracionEncriptamientoCtrl.setValue(this.configuracion.encriptamiento ?? 'SHA256')
    this.configuracionEndpointsLoginCtrl.setValue(this.configuracion.endpoints?.login ?? '')
    this.configuracionEndpointsOficinasCtrl.setValue(this.configuracion.endpoints?.oficinas ?? '')
    this.configuracionEndpointsEstadosCtrl.setValue(this.configuracion.endpoints?.estados ?? '')
    this.configuracionEndpointsDirectorioActivoCtrl.setValue(this.configuracion.endpoints?.directorioActivo ?? '')
    this.configuracionTrazaNivelCtrl.setValue(this.configuracion.traza?.nivel ?? 'MEDIA')
    this.configuracionAuditorNombreCtrl.setValue(this.configuracion.auditor_nombre ?? '')
    this.configuracionAuditorNacionalidadCtrl.setValue(this.configuracion.auditor_nacionalidad ?? 'V')
    this.configuracionAuditorCedulaCtrl.setValue(this.configuracion.auditor_cedula ?? '')
    this.configuracionDirectorNombreCtrl.setValue(this.configuracion.director_nombre ?? '')
    this.configuracionDirectorNacionalidadCtrl.setValue(this.configuracion.director_nacionalidad ?? 'V')
    this.configuracionDirectorCedulaCtrl.setValue(this.configuracion.director_cedula ?? '')
    this.configuracionMembreteL1Ctrl.setValue(this.configuracion.membrete_l1 ?? '')
    this.configuracionMembreteL2Ctrl.setValue(this.configuracion.membrete_l2 ?? '')
    this.configuracionMembreteL3Ctrl.setValue(this.configuracion.membrete_l3 ?? '')
    this.configuracionCertificadoPassCtrl.setValue(this.configuracion.certificado_pass ?? '')
  }

  syncConfigFromFormControls() {
    if (!this.configuracion) return
    this.configuracion.estatus = !!this.configuracionEstatusCtrl.value
    if (this.configuracion.sesion) {
      this.configuracion.sesion.tiempo = this.configuracionSesionTiempoCtrl.value
      this.configuracion.sesion.unidad = this.configuracionSesionUnidadCtrl.value as 'horas' | 'minutos' | 'segundos'
    }
    this.configuracion.encriptamiento = this.configuracionEncriptamientoCtrl.value
    if (this.configuracion.endpoints) {
      this.configuracion.endpoints.login = this.configuracionEndpointsLoginCtrl.value
      this.configuracion.endpoints.oficinas = this.configuracionEndpointsOficinasCtrl.value
      this.configuracion.endpoints.estados = this.configuracionEndpointsEstadosCtrl.value
      this.configuracion.endpoints.directorioActivo = this.configuracionEndpointsDirectorioActivoCtrl.value
    }
    if (this.configuracion.traza) {
      this.configuracion.traza.nivel = this.configuracionTrazaNivelCtrl.value as 'BAJA' | 'MEDIA' | 'ALTA'
    }
    this.configuracion.auditor_nombre = this.configuracionAuditorNombreCtrl.value
    this.configuracion.auditor_nacionalidad = this.configuracionAuditorNacionalidadCtrl.value
    this.configuracion.auditor_cedula = this.configuracionAuditorCedulaCtrl.value
    this.configuracion.director_nombre = this.configuracionDirectorNombreCtrl.value
    this.configuracion.director_nacionalidad = this.configuracionDirectorNacionalidadCtrl.value
    this.configuracion.director_cedula = this.configuracionDirectorCedulaCtrl.value
    this.configuracion.membrete_l1 = this.configuracionMembreteL1Ctrl.value
    this.configuracion.membrete_l2 = this.configuracionMembreteL2Ctrl.value
    this.configuracion.membrete_l3 = this.configuracionMembreteL3Ctrl.value
    this.configuracion.certificado_pass = this.configuracionCertificadoPassCtrl.value
  }

  convertirASegundos(): number {
    let tiempo = this.configuracion.sesion.tiempo
    let unidad = this.configuracion.sesion.unidad

    switch (unidad) {
      case 'horas':
        return tiempo * 60 * 60;
      case 'minutos':
        return tiempo * 60;
      case 'segundos':
        return tiempo;
      default:
        return tiempo;
    }

  }

  convertirTraza(tipo: string): number {

    switch (tipo) {
      case 'BAJA':
        return 1;
      case 'MEDIA':
        return 2;
      case 'ALTA':
        return 3;
    }

  }

  onFileChange(event: any, field: string) {
    const reader = new FileReader();
    if (event.target.files && event.target.files.length) {
      const [file] = event.target.files;
      reader.readAsDataURL(file);
      reader.onload = () => {
        this.configuracion[field] = reader.result as string;
        this.cdr.detectChanges();
      };
    }
  }


}
