import {
  Component,
  OnDestroy,
  OnInit,
  HostBinding,
  HostListener,
  ViewEncapsulation,
  ChangeDetectorRef,
  ViewChildren,
  ViewChild,
  QueryList,
  ElementRef,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { FormControl, ReactiveFormsModule } from "@angular/forms";
import { RouterModule, Router } from "@angular/router";
import { NgbModule, NgbModal, NgbModalRef } from "@ng-bootstrap/ng-bootstrap";
import { CoreDirectivesModule } from "@core/directives/directives";
import { BreakpointObserver } from "@angular/cdk/layout";
import { Subject, timer } from "rxjs";
import { takeUntil } from "rxjs/operators";
import { TranslateService } from "@ngx-translate/core";
import { CoreSidebarService } from "@core/components/core-sidebar/core-sidebar.service";
import { CoreConfigService } from "@core/services/config.service";
import { CoreMediaService } from "@core/services/media.service";
import { resolveBreakpoint } from "app/layout/custom-breakpoints";
import jwt_decode from "jwt-decode";
import { coreConfig } from "app/app-config";
import { LoginService } from "@services/seguridad/login.service";
import { BrandIdentityService } from "@services/util/brand-identity.service";
import { WsocketsService } from "@services/websockets/wsockets.service";
import { TaskService } from "@services/apicore/task.service";
import Swal from "sweetalert2";
import { environment } from "environments/environment";
import { ApiService, IAPICore } from "@services/apicore/api.service";
import { UtilService } from "@services/util/util.service";
import { SandraGuideService } from "@services/util/sandra-guide.service";
import { Sha256Service } from "@services/util/sha256";
import { IdleService, IIdleState } from '@services/seguridad/idle.service';
import { DominioService } from '@services/seguridad/dominio.service';
import { AppWizardModalComponent } from 'app/shared/components/app-wizard-modal/app-wizard-modal.component';
import { WsSandraService } from "@services/seguridad/ws-sandra.service";


interface Change {
  usuario: string;
  clave: string;
  nueva: string;
  repite: string;
}

export type TotpFlowState =
  | 'IDLE'
  | 'QR_GENERATED_UNVERIFIED'
  | 'VERIFYING'
  | 'ACTIVE'
  | 'DISABLING_CHALLENGE';

@Component({
    selector: "app-navbar",
    templateUrl: "./navbar.component.html",
    styleUrls: ["./navbar.component.scss"],
    encapsulation: ViewEncapsulation.None,
    standalone: true,
    imports: [CommonModule, ReactiveFormsModule, RouterModule, NgbModule, CoreDirectivesModule]
})
export class NavbarComponent implements OnInit, OnDestroy {
  public horizontalMenu: boolean;
  public hiddenMenu: boolean;

  public coreConfig = coreConfig;
  public currentSkin: string;
  public prevSkin: string;

  public token;
  public usuario;
  public tipo;
  public blCargando = false;

  public languageOptions: any;
  public navigation: any;
  public selectedLanguage: any;

  public progressPercentage: number = 0;
  public circumference: number = 2 * Math.PI * 16; // 2 * π * r (nuevo radio = 16)
  public strokeOffset: number = this.circumference;

  @HostBinding("class.fixed-top")
  public isFixed = false;

  @HostBinding("class.navbar-static-style-on-scroll")
  public windowScrolled = false;


  @HostListener("window:scroll", [])
  onWindowScroll() {
    if (
      (window.pageYOffset ||
        document.documentElement.scrollTop ||
        document.body.scrollTop > 100) &&
      this.coreConfig.layout.navbar.type == "navbar-static-top" &&
      this.coreConfig.layout.type == "horizontal"
    ) {
      this.windowScrolled = true;
    } else if (
      (this.windowScrolled && window.pageYOffset) ||
      document.documentElement.scrollTop ||
      document.body.scrollTop < 10
    ) {
      this.windowScrolled = false;
    }
  }

  // Private
  private _unsubscribeAll: Subject<any>;

  public showClave = false;
  public showNueva = false;
  public showRepite = false;


  public Change: Change = {
    usuario: "",
    clave: "",
    nueva: "",
    repite: "",
  }
  changeClaveCtrl = new FormControl('');
  changeNuevaCtrl = new FormControl('');
  changeRepiteCtrl = new FormControl('');
  get changeNuevaLength() { return (this.changeNuevaCtrl.value as string)?.length || 0; }
  get changeRepiteLength() { return (this.changeRepiteCtrl.value as string)?.length || 0; }
  get passwordsMatch() { return this.changeNuevaCtrl.value !== this.changeRepiteCtrl.value && this.changeRepiteLength > 0; }

  public bDirectorioActivo: boolean = false;
  public logo: string = ''
  public isBDV: boolean = false
  public isBDT: boolean = false
  public icono: string = ''

  // Password Strength properties
  public passwordStrength: number = 0;
  public passwordStrengthLabel: string = 'Sin seguridad';
  public passwordStrengthColor: string = '';
  public passwordStrengthWidth: number = 0;

  // Propiedades para versión de la aplicación en Navbar (Glassmorphic)
  public appVersion: string = '3.0.0';
  public appBuild: string = environment.version || 'Broglie 1.0.1-1b419f3';
  public buildDate: string = environment.buildDateTime || '';
  public appDate: string = '';
  public appTime: string = '';
  public formattedDateTime: string = '';

  // Propiedades para Vigencia de Firma Digital en Navbar (Glassmorphic Discreto)
  public vigenciaDias: number | null = null;
  public vigenciaTooltip: string = '';
  public vigenciaStatusClass: string = 'vigencia-normal';
  public tokenExpired: boolean = false;
  public tokenExpiringSoon: boolean = false;
  public tokenCountdownLabel: string = '';
  public userStatusClass: 'user-status-ok' | 'user-status-warn' | 'user-status-expired' = 'user-status-ok';
  public userAlertLabel: string = '';

  // Estado y cuenta regresiva de inactividad de sesión (Navbar Glassmorphic)
  public idleState: IIdleState = null;

  // Modal de Seguridad de Cuenta: Credenciales + 2FA / TOTP
  public activeSecurityTab: 'credentials' | 'totp' = 'credentials';
  public totpState: TotpFlowState = 'IDLE';
  public pendingTotpVerification: boolean = false;
  public showExitGuardModal: boolean = false;
  public isRollingBackTotp: boolean = false;
  public isGeneratingTotp: boolean = false;
  public totpOtpDigits: string[] = ['', '', '', '', '', ''];
  public otpStatus: 'idle' | 'verifying' | 'success' | 'error' = 'idle';
  public otpErrorMessage: string = '';

  public showTotpSection: boolean = false;
  public totpQrCodeUrl: string = '';
  public totpSecret: string = '';
  public isTotpSecretCopied: boolean = false;
  public isTotpActive: boolean = false;

  private securityModalRef: NgbModalRef | null = null;
  private allowForcedDismiss: boolean = false;

  @ViewChildren('otpInput') otpInputs!: QueryList<ElementRef<HTMLInputElement>>;
  @ViewChild('claveActualInput') claveActualInput?: ElementRef<HTMLInputElement>;
  @ViewChild('totpSetupBtn') totpSetupBtn?: ElementRef<HTMLButtonElement>;

  public xAPI: IAPICore = {
    funcion: '',
    parametros: ''
  };



  /**
   * Constructor
   *
   * @param {Router} _router
   * @param {CoreConfigService} _coreConfigService
   * @param {CoreSidebarService} _coreSidebarService
   * @param {CoreMediaService} _coreMediaService
   * @param {BreakpointObserver} _breakpointObserver
   * @param {TranslateService} _translateService
   */
  constructor(
    private msjService: WsocketsService,
    private taskService: TaskService,
    private _coreConfigService: CoreConfigService,
    private _coreMediaService: CoreMediaService,
    private _coreSidebarService: CoreSidebarService,
    private _breakpointObserver: BreakpointObserver,
    public _translateService: TranslateService,
    private loginService: LoginService,
    private apiService: ApiService,
    private brandIdentity: BrandIdentityService,
    private utilservice: UtilService,
    private modalService: NgbModal,
    private sha256: Sha256Service,
    private router: Router,
    private idleService: IdleService,
    private dominioService: DominioService,
    private ws: WsSandraService,
    private cdr: ChangeDetectorRef,
    public sandraGuide: SandraGuideService
  ) {
    this.languageOptions = {
      en: {
        title: "English",
        flag: "us",
      },
      es: {
        title: "Espanish",
        flag: "es",
      },
    };


    // Set the private defaults
    this._unsubscribeAll = new Subject();
  }

  get isRootUser(): boolean {
    return (
      this.dominioService.isRoot() ||
      String(this.usuario || '').trim().toLowerCase() === 'root'
    );
  }

  public abrirWizardAplicacion(): void {
    this.modalService.open(AppWizardModalComponent, {
      centered: true,
      size: 'lg',
      backdrop: 'static',
      keyboard: true,
    });
  }

  public abrirGuiaGlobal(event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.sandraGuide.open();
  }



  /**
   * On init
   */
  ngOnInit(): void {
    this.initAppVersionDateTime();

    this.accionesGenerales()


    // Initialize Idle Service & subscribe to inactivity countdown
    this.idleService.init();
    this.idleService.idleState$
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe((state) => {
        this.idleState = state;
        this.cdr.markForCheck();
      });

    this.bDirectorioActivo =
      this.usuario.startsWith("NM") || this.usuario.startsWith("CT");

    // get the currentUser details from localStorage

    // Subscribe to the config changes
    this._coreConfigService.config
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe((config) => {
        this.coreConfig = config;
        this.horizontalMenu = config.layout.type === "horizontal";
        this.hiddenMenu = config.layout.menu.hidden === true;
        this.currentSkin = config.layout.skin;
        // Fix: for vertical layout if default navbar fixed-top than set isFixed = true
        if (this.coreConfig.layout.type === "vertical") {
          setTimeout(() => {
            if (this.coreConfig.layout.navbar.type === "fixed-top") {
              this.isFixed = true;
            }
          }, 0);
        }
      });

    // Horizontal Layout Only: Add class fixed-top to navbar below large screen
    if (this.coreConfig.layout.type == "horizontal") {
      // On every media(screen) change
      this._coreMediaService.onMediaUpdate
        .pipe(takeUntil(this._unsubscribeAll))
        .subscribe(() => {
          const isFixedTop = this._breakpointObserver.isMatched(resolveBreakpoint("bs-gt-xl"));
          if (isFixedTop) {
            this.isFixed = false;
          } else {
            this.isFixed = true;
          }
        });
    }

    // Set the selected language from default languageOptions
    const langList = Array.isArray(this.languageOptions)
      ? this.languageOptions
      : Object.values(this.languageOptions || {});
    this.selectedLanguage = langList.find(
      (item: any) => item?.id === this._translateService.currentLang
    );


    this.changeNuevaCtrl.valueChanges.subscribe(val =>
      this.checkPasswordStrength(val as string)
    );

    this.isBDV = this.brandIdentity.isBDV;
    this.isBDT = this.brandIdentity.isBDT;
    if (this.isBDV) {
      this.coreConfig.app.appName = '';
      this.logo = this.brandIdentity.navbarLogo;
      this.icono = this.brandIdentity.navbarIcon;
    } else if (this.isBDT) {
      this.coreConfig.app.appName = '';
      this.logo = this.brandIdentity.navbarLogo;
      this.icono = this.brandIdentity.navbarIcon;
    } else {
      this.logo = this.brandIdentity.navbarLogo;
      this.icono = this.brandIdentity.navbarIcon;
    }




  }


  accionesGenerales() {

    const token = sessionStorage.getItem("token");
    if (token !== null) {
      try {
        this.token = jwt_decode(token);
        this.usuario = this.token.Usuario.usuario;
        this.tipo = this.token.Usuario.nombre;
        if (this.token.Usuario.token !== undefined && this.token.Usuario.token !== '') {
          this.showTotpSection = true
          this.totpSecret = this.token.Usuario.token
          this.activarSinEvento()
        }


        // console.log('Iniciando conexion')
        this.msjService.lstpid$.subscribe((pid) => {
          this.blCargando = pid.estatus;
          this.updateProgress(pid.progress || 0);

          if (!pid.estatus) {
            this.taskService.update(pid.id);
            this.ok("Sandra Server", pid);
            // Opcional: Ocultar y resetear después de un tiempo
            setTimeout(() => { this.blCargando = false; this.updateProgress(0); }, 2000);
          }
        });

        this.msjService.pidDevice$.subscribe((pid) => {
          this.blCargando = pid.estatus;
          if (!pid.estatus) {
            this.taskService.update(pid.id);
          }
        });
        // console.log(this.token.Usuario)
        this.ws.Run(this.token.usuario);

        // Inicializar indicador de vigencia de firma digital y token
        this.initVigencia(this.token);
        timer(5000, 5000)
          .pipe(takeUntil(this._unsubscribeAll))
          .subscribe(() => {
            if (this.token) {
              this.initVigencia(this.token);
              this.cdr.markForCheck();
            }
          });



      } catch (error) {
        console.error("Error decoding token in Navbar:", error);
        // Optional: Redirect to login or handle invalid session
      }
    } else {
      // Handle case where there is no token (e.g. redirect to login)
      // For now, ensure variables used later are safe
      this.usuario = '';
    }

  }



  activarSinEvento() {
    this.isTotpActive = true;
    this.totpState = 'ACTIVE';
    this.pendingTotpVerification = false;
    this.apiService.GetImageQR(this.totpSecret).subscribe(
      (data) => {
        this.totpQrCodeUrl = data.contenido;
      },
      (error) => {
        console.error('Error al generar el código TOTP', error);
      }
    )
  }

  // Public Methods
  // -----------------------------------------------------------------------------------------------------

  /**
   * Toggle sidebar open
   *
   * @param key
   */
  toggleSidebar(key): void {
    this._coreSidebarService.getSidebarRegistry(key).toggleOpen();
  }

  /**
   * Set the language
   *
   * @param language
   */
  setLanguage(language): void {
    // Set the selected language for the navbar on change
    this.selectedLanguage = language;

    // Use the selected language id for translations
    this._translateService.use(language);

    this._coreConfigService.setConfig(
      { app: { appLanguage: language } },
      { emitEvent: true }
    );
  }

  /**
   * Toggle Dark Skin
   */
  toggleDarkSkin() {
    // Get the current skin
    this._coreConfigService
      .getConfig()
      .pipe(takeUntil(this._unsubscribeAll))
      .subscribe((config) => {
        this.currentSkin = config.layout.skin;
      });

    // Toggle Dark skin with prevSkin skin
    this.prevSkin = localStorage.getItem("prevSkin");

    if (this.currentSkin === "dark") {
      this._coreConfigService.setConfig(
        { layout: { skin: this.prevSkin ? this.prevSkin : "default" } },
        { emitEvent: true }
      );
    } else {
      localStorage.setItem("prevSkin", this.currentSkin);
      this._coreConfigService.setConfig(
        { layout: { skin: "dark" } },
        { emitEvent: true }
      );
    }
  }

  /**
 * Check Password Strength
 * @param password 
 */
  checkPasswordStrength(password: string): void {
    let result = 0;
    if (password.length >= 8) result += 20;
    if (password.match(/[A-Z]/)) result += 20;
    if (password.match(/[a-z]/)) result += 20;
    if (password.match(/[0-9]/)) result += 20;
    if (password.match(/[@$!%*?&]/)) result += 20;

    this.passwordStrengthWidth = result;

    if (result < 40) {
      this.passwordStrengthLabel = 'Débil';
      this.passwordStrengthColor = 'bg-danger';
    } else if (result < 80) {
      this.passwordStrengthLabel = 'Media';
      this.passwordStrengthColor = 'bg-warning';
    } else if (result === 100) {
      this.passwordStrengthLabel = 'Fuerte';
      this.passwordStrengthColor = 'bg-success';
    } else {
      this.passwordStrengthLabel = 'Buena';
      this.passwordStrengthColor = 'bg-info';
    }
  }


  /**
   * Logout method
   */
  logout() {
    this.loginService.logout();
  }

  // Lifecycle Hooks
  // -----------------------------------------------------------------------------------------------------


  /**
   * On destroy
   */
  ngOnDestroy(): void {
    // Unsubscribe from all subscriptions
    this._unsubscribeAll.next(undefined);
    this._unsubscribeAll.complete();
  }

  /**
   * Actualiza el valor del anillo de progreso
   * @param percentage El nuevo porcentaje (0-100)
   */
  private updateProgress(percentage: number): void {
    const num = Number(percentage ?? 0);
    this.progressPercentage = Number.isFinite(num) ? parseFloat(num.toFixed(3)) : 0;
    const offset = this.circumference - (this.progressPercentage / 100) * this.circumference;
    this.strokeOffset = offset;
  }

  ok(titulo: string, PID: any) {
    let contenido = "";
    let textoBoton = "";
    let bCancel = true;
    switch (PID.contenido) {
      case "Descargando api":
        contenido = `Proceso finalizado`;
        textoBoton = "Descargar";
        break;
      case "Descargando funciones":
        contenido = `Proceso finalizado`;
        textoBoton = "Descargar";
        break;

      case "Restaurando api":
        contenido = `Proceso finalizado, las API's se han restaurado`;
        textoBoton = "Ok";
        bCancel = false;
        break;
      case "Restaurando funciones":
        contenido = `Proceso finalizado, las Funciones se han restaurado`;
        textoBoton = "Ok";
        bCancel = false;
        break;
      case "BackupLogs":
        contenido = `Proceso finalizado, los logs se han respaldado`;
        textoBoton = "Ok";
        bCancel = false;
        break;
      default:
        contenido = `Su proyecto a sido clonado exitosamente!`;
        textoBoton = "Ir al proyecto!";
        break;
    }

    Swal.fire({
      title: titulo,
      text: contenido,
      icon: "success",
      showCancelButton: bCancel,
      confirmButtonColor: "#3085d6",
      cancelButtonColor: "#d33",
      confirmButtonText: textoBoton,
    }).then((result) => {
      if (result.isConfirmed) {
        switch (PID.contenido) {
          case "Descargando api":
            this.utilservice.AlertMini(
              "bottom-end",
              "success",
              "APIs Generadas",
              3000
            );
            this.apiService.DwsCdn(
              "bck-export/" + environment.driver.API_CORE_ZIP, "application/zip", ""
            );
            break;
          case "Descargando funciones":
            this.utilservice.AlertMini(
              "bottom-end",
              "success",
              "Funciones Generadas",
              3000
            );
            this.apiService.DwsCdn(
              "bck-export/" + environment.driver.SYS_FUNCION_ZIP, "application/zip", ""
            );
            break;
          case "Restaurando api":
            this.utilservice.AlertMini(
              "bottom-end",
              "success",
              "Restauracion exitosa",
              3000
            );
            break;
          case "Restaurando funciones":
            this.utilservice.AlertMini(
              "bottom-end",
              "success",
              "Restauracion exitosa",
              3000
            );
            break;
          case "Fusionando proyecto":
            this.utilservice.AlertMini(
              "bottom-end",
              "success",
              "Fusion exitosa",
              3000
            );
            break;
          case "BackupLogs":

            break;
          default:
            let dir = PID.contenido.split('|')
            window.open(`https://${dir[0]}/${dir[1]}`);
            break;
        }
      }
    });
  }

  ModalChangePassword(modal) {
    this.Change.usuario = this.usuario;
    this.changeClaveCtrl.setValue('');
    this.changeNuevaCtrl.setValue('');
    this.changeRepiteCtrl.setValue('');
    this.passwordStrength = 0;
    this.passwordStrengthWidth = 0;
    this.passwordStrengthLabel = 'Sin seguridad';
    this.passwordStrengthColor = '';

    this.activeSecurityTab = 'credentials';
    this.showExitGuardModal = false;
    this.isRollingBackTotp = false;
    this.allowForcedDismiss = false;
    this.pendingTotpVerification = false;
    this.otpStatus = 'idle';
    this.otpErrorMessage = '';
    this.resetOtpInputs();
    this.totpState = this.isTotpActive ? 'ACTIVE' : 'IDLE';

    this.securityModalRef = this.modalService.open(modal, {
      centered: true,
      size: "lg",
      backdrop: true,
      keyboard: true,
      windowClass: 'fondo-modal modal-change-pass-enhanced modal-security-animated',
      beforeDismiss: () => this.canCloseSecurityModal(),
    });

    this.securityModalRef.result.finally(() => {
      this.securityModalRef = null;
      this.allowForcedDismiss = false;
      this.showExitGuardModal = false;
    });

    setTimeout(() => this.claveActualInput?.nativeElement?.focus(), 120);
  }

  public selectSecurityTab(tab: 'credentials' | 'totp'): void {
    this.activeSecurityTab = tab;
    this.cdr.detectChanges();
    setTimeout(() => {
      if (tab === 'credentials') {
        this.claveActualInput?.nativeElement?.focus();
      } else if (
        this.totpState === 'QR_GENERATED_UNVERIFIED' ||
        this.totpState === 'DISABLING_CHALLENGE'
      ) {
        this.focusOtpInput(0);
      } else if (this.totpState === 'IDLE') {
        this.totpSetupBtn?.nativeElement?.focus();
      }
    }, 60);
  }

  public canCloseSecurityModal(): boolean {
    if (this.allowForcedDismiss || !this.pendingTotpVerification) {
      return true;
    }
    this.activeSecurityTab = 'totp';
    this.showExitGuardModal = true;
    this.cdr.detectChanges();
    return false;
  }

  public requestCloseModal(reason: string = 'cancel'): void {
    if (!this.canCloseSecurityModal()) {
      return;
    }
    this.securityModalRef?.close(reason);
  }

  public continueTotpVerificationFromGuard(): void {
    this.showExitGuardModal = false;
    this.activeSecurityTab = 'totp';
    this.cdr.detectChanges();
    setTimeout(() => this.focusOtpInput(0), 60);
  }

  /**
   * Cancela u omite la vinculación en curso: revierte el token en backend (_SYS_UUserTOTP)
   * y vuelve al estado IDLE sin cerrar el modal.
   */
  public cancelTotpSetup(): void {
    if (!this.totpSecret) {
      this.totpQrCodeUrl = '';
      this.pendingTotpVerification = false;
      this.totpState = 'IDLE';
      this.resetOtpInputs();
      this.cdr.detectChanges();
      return;
    }

    this.isRollingBackTotp = true;
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.ACTUALIZAR_TOTP;
    this.xAPI.parametros = String(this.totpSecret).trim();

    this.apiService.Ejecutar(this.xAPI).subscribe({
      next: () => {
        this.isRollingBackTotp = false;
        this.totpQrCodeUrl = '';
        this.totpSecret = '';
        this.isTotpActive = false;
        this.showTotpSection = false;
        this.pendingTotpVerification = false;
        this.totpState = 'IDLE';
        this.otpStatus = 'idle';
        this.otpErrorMessage = '';
        this.resetOtpInputs();
        this.utilservice.AlertMini(
          'top-end',
          'info',
          'Configuración 2FA cancelada y token temporal eliminado.',
          2800
        );
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isRollingBackTotp = false;
        console.error('Error al cancelar token TOTP:', err);
        this.utilservice.AlertMini(
          'top-end',
          'error',
          'No se pudo eliminar el token temporal en el servidor.',
          3500
        );
        this.cdr.detectChanges();
      },
    });
  }

  public discardTotpAndClose(): void {
    if (!this.totpSecret) {
      this.pendingTotpVerification = false;
      this.totpState = 'IDLE';
      this.showExitGuardModal = false;
      this.allowForcedDismiss = true;
      this.securityModalRef?.close('discarded');
      return;
    }

    this.isRollingBackTotp = true;
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.ACTUALIZAR_TOTP;
    this.xAPI.parametros = String(this.totpSecret).trim();

    this.apiService.Ejecutar(this.xAPI).subscribe({
      next: () => {
        this.isRollingBackTotp = false;
        this.totpQrCodeUrl = '';
        this.totpSecret = '';
        this.isTotpActive = false;
        this.showTotpSection = false;
        this.pendingTotpVerification = false;
        this.totpState = 'IDLE';
        this.showExitGuardModal = false;
        this.resetOtpInputs();
        this.allowForcedDismiss = true;
        this.utilservice.AlertMini(
          'top-end',
          'info',
          'Vinculación 2FA cancelada y token temporal eliminado.',
          3000
        );
        this.securityModalRef?.close('discarded');
      },
      error: (err) => {
        this.isRollingBackTotp = false;
        console.error('Error al revertir token TOTP:', err);
        this.utilservice.AlertMini(
          'top-end',
          'error',
          'No se pudo eliminar el token temporal en el servidor. Intente nuevamente.',
          4000
        );
        this.cdr.detectChanges();
      },
    });
  }

  async ChangesPassword() {
    if (!this.Change.usuario) {
      this.utilservice.AlertMini("top-end", "error", "No existe un usuario", 3000);
      return;
    }

    if (this.changeNuevaCtrl.value !== this.changeRepiteCtrl.value) {
      this.utilservice.AlertMini(
        "top-end",
        "error",
        "La nueva contraseña y su repetición no coinciden.",
        3000
      );
      return;
    }

    const password = this.changeNuevaCtrl.value as string;
    const passwordRegex =
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,16}$/;

    if (!passwordRegex.test(password)) {
      this.utilservice.AlertMini(
        "top-end",
        "error",
        "La clave no cumple con los requisitos de complejidad.",
        5000
      );
      this.utilservice.AlertMini(
        "top-end",
        "info",
        "Debe tener entre 8 y 16 caracteres, incluir mayúsculas, minúsculas, números y caracteres especiales (@$!%*?&).",
        8000
      );
      return;
    }


    await this.sha256.hash(this.changeClaveCtrl.value).then(hash => {
      this.changeClaveCtrl.setValue(hash)
    })

    await this.sha256.hash(this.changeNuevaCtrl.value).then(hash => {
      this.changeNuevaCtrl.setValue(hash)
    })


    let xApi = {
      funcion: environment.functions.ACTUALIZAR_CLAVE_USUARIO,
      parametros: `${this.Change.usuario},${this.changeClaveCtrl.value},${this.changeNuevaCtrl.value}`,
    }

    this.apiService.Ejecutar(xApi).subscribe(
      (data) => {
        // console.log(data.ModifiedCount)
        if (data.ModifiedCount > 0) {
          this.utilservice.AlertMini("top-end", "success", "Contraseña actualizada exitosamente", 3000);
          window.sessionStorage.clear();
          this.router.navigate(['/login']);
        }
        this.clearModal();
      },
      (error) => {
        // console.log(error)
        this.clearModal();
      }
    )


  }

  clearModal() {
    this.Change = {
      usuario: "",
      clave: "",
      nueva: "",
      repite: "",
    }
    this.modalService.dismissAll();
  }





  // ... (dentro de la clase NavbarComponent)

  /**
   * Inicia la configuración 2FA generando el secreto y código QR (Escenario A).
   */
  public startTotpSetup(): void {
    this.isGeneratingTotp = true;
    this.totpQrCodeUrl = '';
    this.totpSecret = '';
    this.otpStatus = 'idle';
    this.otpErrorMessage = '';
    this.resetOtpInputs();

    this.apiService.GenerarQR_TOTP('base64').subscribe({
      next: (data) => {
        this.isGeneratingTotp = false;
        this.totpQrCodeUrl = data?.contenido || '';
        this.totpSecret = data?.msj || '';
        this.totpState = 'QR_GENERATED_UNVERIFIED';
        this.pendingTotpVerification = true;
        this.showTotpSection = true;
        this.cdr.detectChanges();
        setTimeout(() => this.focusOtpInput(0), 80);
      },
      error: (error) => {
        this.isGeneratingTotp = false;
        this.totpState = 'IDLE';
        this.pendingTotpVerification = false;
        console.error('Error al generar el código TOTP', error);
        this.utilservice.AlertMini(
          'top-end',
          'error',
          'No se pudo generar el código QR 2FA. Intente nuevamente.',
          4000
        );
        this.cdr.detectChanges();
      },
    });
  }

  /**
   * Inicia el reto de seguridad de 6 dígitos antes de desactivar 2FA (Escenario B).
   */
  public startDisableTotpChallenge(): void {
    this.resetOtpInputs();
    this.otpStatus = 'idle';
    this.otpErrorMessage = '';
    this.totpState = 'DISABLING_CHALLENGE';
    this.cdr.detectChanges();
    setTimeout(() => this.focusOtpInput(0), 60);
  }

  public cancelDisableTotpChallenge(): void {
    this.resetOtpInputs();
    this.otpStatus = 'idle';
    this.otpErrorMessage = '';
    this.totpState = 'ACTIVE';
    this.cdr.detectChanges();
  }

  public focusOtpInput(index: number): void {
    const el = this.otpInputs?.get(index)?.nativeElement;
    if (el) {
      el.focus();
      el.select();
    }
  }

  public resetOtpInputs(): void {
    this.totpOtpDigits = ['', '', '', '', '', ''];
    this.otpInputs?.forEach((ref) => {
      if (ref?.nativeElement) ref.nativeElement.value = '';
    });
  }

  public onOtpInput(event: Event, index: number): void {
    const input = event.target as HTMLInputElement;
    const digits = (input.value || '').replace(/\D/g, '');
    const digit = digits ? digits.slice(-1) : '';
    input.value = digit;
    this.totpOtpDigits[index] = digit;
    if (this.otpStatus === 'error') {
      this.otpStatus = 'idle';
    }
    this.otpErrorMessage = '';

    if (digit && index < 5) {
      this.focusOtpInput(index + 1);
    }

    const fullCode = this.totpOtpDigits.join('');
    if (fullCode.length === 6) {
      this.verifyTotpCode(fullCode);
    }
  }

  public onOtpKeydown(event: KeyboardEvent, index: number): void {
    const input = event.target as HTMLInputElement;
    if (event.key === 'Backspace') {
      if (input.value) {
        input.value = '';
        this.totpOtpDigits[index] = '';
      } else if (index > 0) {
        event.preventDefault();
        this.totpOtpDigits[index - 1] = '';
        const prev = this.otpInputs?.get(index - 1)?.nativeElement;
        if (prev) {
          prev.value = '';
          prev.focus();
        }
      }
      this.otpStatus = 'idle';
      this.otpErrorMessage = '';
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      this.focusOtpInput(index - 1);
    } else if (event.key === 'ArrowRight' && index < 5) {
      event.preventDefault();
      this.focusOtpInput(index + 1);
    }
  }

  public onOtpPaste(event: ClipboardEvent): void {
    event.preventDefault();
    const raw = event.clipboardData?.getData('text') || '';
    const digits = raw.replace(/\D/g, '').slice(0, 6).split('');
    if (digits.length === 0) return;

    this.resetOtpInputs();
    digits.forEach((d, idx) => {
      this.totpOtpDigits[idx] = d;
      const el = this.otpInputs?.get(idx)?.nativeElement;
      if (el) el.value = d;
    });
    this.otpStatus = 'idle';
    this.otpErrorMessage = '';

    const focusIdx = Math.min(digits.length, 5);
    this.focusOtpInput(focusIdx);

    if (digits.length === 6) {
      this.verifyTotpCode(digits.join(''));
    }
  }

  private verifyTotpCode(code: string): void {
    if (code.length !== 6 || this.totpState === 'VERIFYING') return;

    const originState =
      this.totpState === 'DISABLING_CHALLENGE'
        ? 'DISABLING_CHALLENGE'
        : 'QR_GENERATED_UNVERIFIED';

    this.totpState = 'VERIFYING';
    this.otpStatus = 'verifying';
    this.otpErrorMessage = '';
    const authToken = sessionStorage.getItem('token') || '';

    this.apiService.Validar_TOTP(code, authToken).subscribe({
      next: (data) => {
        if (data?.msj === 'Ok') {
          this.otpStatus = 'success';
          if (originState === 'QR_GENERATED_UNVERIFIED') {
            this.pendingTotpVerification = false;
            this.isTotpActive = true;
            this.showTotpSection = true;
            this.cdr.detectChanges();
            setTimeout(() => {
              this.totpState = 'ACTIVE';
              this.otpStatus = 'idle';
              this.resetOtpInputs();
              this.utilservice.AlertMini(
                'top-end',
                'success',
                'Autenticación en dos pasos (2FA) activada y verificada.',
                3500
              );
              this.cdr.detectChanges();
            }, 700);
          } else {
            this.executeDisableTotp();
          }
        } else {
          this.handleTotpVerificationError(
            originState,
            data?.msj || 'Código de 6 dígitos incorrecto. Intente nuevamente.'
          );
        }
      },
      error: (err) => {
        const msg =
          err?.error?.msj ||
          'No se pudo validar el código 2FA. Verifica tu app autenticadora o conexión.';
        this.handleTotpVerificationError(originState, msg);
      },
    });
  }

  private handleTotpVerificationError(
    restoreState: 'QR_GENERATED_UNVERIFIED' | 'DISABLING_CHALLENGE',
    message: string
  ): void {
    this.totpState = restoreState;
    this.otpStatus = 'error';
    this.otpErrorMessage = message;
    this.resetOtpInputs();
    this.cdr.detectChanges();
    setTimeout(() => this.focusOtpInput(0), 60);
  }

  private executeDisableTotp(): void {
    this.xAPI = {} as IAPICore;
    this.xAPI.funcion = environment.functions.ACTUALIZAR_TOTP;
    this.xAPI.parametros = String(this.totpSecret || '').trim();

    this.apiService.Ejecutar(this.xAPI).subscribe({
      next: () => {
        this.totpQrCodeUrl = '';
        this.totpSecret = '';
        this.isTotpActive = false;
        this.showTotpSection = false;
        this.pendingTotpVerification = false;
        this.cdr.detectChanges();
        setTimeout(() => {
          this.totpState = 'IDLE';
          this.otpStatus = 'idle';
          this.resetOtpInputs();
          this.utilservice.AlertMini(
            'top-end',
            'success',
            'Autenticación en dos pasos (2FA) desactivada correctamente.',
            3500
          );
          this.cdr.detectChanges();
        }, 650);
      },
      error: (err) => {
        console.error('Error al desactivar TOTP:', err);
        this.totpState = 'ACTIVE';
        this.otpStatus = 'error';
        this.otpErrorMessage = 'Código verificado, pero ocurrió un error al desactivar 2FA en el servidor.';
        this.utilservice.AlertMini('top-end', 'error', this.otpErrorMessage, 4000);
        this.cdr.detectChanges();
      },
    });
  }

  /**
   * Copia la clave secreta de TOTP al portapapeles del usuario.
   */
  copyTotpSecret() {
    if (!this.totpSecret) return;

    navigator.clipboard.writeText(this.totpSecret).then(() => {
      this.isTotpSecretCopied = true;
      setTimeout(() => {
        this.isTotpSecretCopied = false;
      }, 2500);
    }).catch(err => {
      console.error('Error al copiar la clave TOTP:', err);
      this.utilservice.AlertMini('top-end', 'error', 'No se pudo copiar la clave.', 3000);
    });
  }

  /**
   * Inicializa la fecha y hora de la versión para el área glassmórfica del navbar
   */
  private initAppVersionDateTime(): void {
    try {
      if (environment.buildDateTime) {
        const d = new Date(environment.buildDateTime);
        if (!isNaN(d.getTime())) {
          const day = String(d.getDate()).padStart(2, '0');
          const month = String(d.getMonth() + 1).padStart(2, '0');
          const year = d.getFullYear();
          const hours = String(d.getHours()).padStart(2, '0');
          const minutes = String(d.getMinutes()).padStart(2, '0');
          const seconds = String(d.getSeconds()).padStart(2, '0');
          this.appDate = `${day}/${month}/${year}`;
          this.appTime = `${hours}:${minutes}:${seconds}`;
          this.formattedDateTime = `${this.appDate} ${this.appTime}`;
          return;
        }
      }
      if (environment.fecha) {
        this.formattedDateTime = environment.fecha;
        const parts = environment.fecha.split(' ');
        this.appDate = parts[0] || '';
        this.appTime = parts[1] || '';
      }
    } catch {
      this.formattedDateTime = environment.fecha || '';
      this.appDate = environment.fecha || '';
    }
  }

  /**
   * Inicializa el contador de vigencia en días a partir del JWT de firma digital
   */
  private initVigencia(tokenDecoded: any): void {
    try {
      const usuario = tokenDecoded?.Usuario || tokenDecoded;
      const firma = usuario?.FirmaDigital || usuario?.firmadigital;

      // 1. Evaluar expiración del JWT (claim exp)
      const nowMs = Date.now();
      this.tokenExpired = false;
      this.tokenExpiringSoon = false;
      this.tokenCountdownLabel = '';

      if (typeof tokenDecoded?.exp === 'number') {
        const expMs = tokenDecoded.exp * 1000;
        const diffMs = expMs - nowMs;
        if (diffMs <= 0) {
          this.tokenExpired = true;
          this.tokenCountdownLabel = 'Expiró';
        } else {
          const totalSec = Math.floor(diffMs / 1000);
          const hrs = Math.floor(totalSec / 3600);
          const mins = Math.floor((totalSec % 3600) / 60);
          const secs = totalSec % 60;
          const pad = (n: number) => String(n).padStart(2, '0');
          this.tokenCountdownLabel = hrs > 0 ? `${pad(hrs)}h ${pad(mins)}m` : `${pad(mins)}m ${pad(secs)}s`;
          if (diffMs <= 10 * 60 * 1000) {
            this.tokenExpiringSoon = true;
          }
        }
      }

      // 2. Evaluar vencimiento de cuenta (Usuario.expirar) y FirmaDigital
      let diasRestantes: number | null = null;
      let fechaFin: Date | null = null;

      if (usuario?.expirar && String(usuario.expirar).trim() !== '') {
        const expCuenta = new Date(String(usuario.expirar).trim());
        if (!isNaN(expCuenta.getTime())) {
          fechaFin = expCuenta;
          diasRestantes = Math.ceil((expCuenta.getTime() - nowMs) / (1000 * 60 * 60 * 24));
        }
      }

      if (diasRestantes === null && firma) {
        const rawTiempo = firma.tiempo?.$date || firma.tiempo;
        const diasVigencia = Number(firma.vigencia || 180);

        if (rawTiempo) {
          const fechaInicio = new Date(rawTiempo);
          if (!isNaN(fechaInicio.getTime())) {
            fechaFin = new Date(fechaInicio.getTime() + diasVigencia * 24 * 60 * 60 * 1000);
            const diffMs = fechaFin.getTime() - nowMs;
            diasRestantes = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
          }
        }

        if (diasRestantes === null && !isNaN(diasVigencia) && diasVigencia > 0) {
          diasRestantes = diasVigencia;
        }
      }

      if (diasRestantes === null && tokenDecoded?.exp) {
        const expDate = new Date(tokenDecoded.exp * 1000);
        diasRestantes = Math.ceil((expDate.getTime() - nowMs) / (1000 * 60 * 60 * 24));
        fechaFin = expDate;
      }

      if (diasRestantes === null) {
        diasRestantes = 180;
      }

      this.vigenciaDias = Math.max(0, diasRestantes);

      // 3. Evaluar alertas, fondo del usuario y etiquetas
      if (this.tokenExpired) {
        this.vigenciaStatusClass = 'vigencia-danger';
        this.userStatusClass = 'user-status-expired';
        this.userAlertLabel = 'Token Expiró';
        this.vigenciaTooltip = 'El token de sesión expiró. Vuelve a iniciar sesión para renovar.';
      } else if (this.vigenciaDias <= 0) {
        this.vigenciaStatusClass = 'vigencia-danger';
        this.userStatusClass = 'user-status-expired';
        this.userAlertLabel = 'Cuenta Vencida';
        this.vigenciaTooltip = 'Certificado o cuenta vencida';
      } else if (this.tokenExpiringSoon) {
        this.vigenciaStatusClass = 'vigencia-warning';
        this.userStatusClass = 'user-status-warn';
        this.userAlertLabel = `Expira ${this.tokenCountdownLabel}`;
        this.vigenciaTooltip = `Token próximo a expirar (${this.tokenCountdownLabel})`;
      } else if (this.vigenciaDias <= 15) {
        this.vigenciaStatusClass = 'vigencia-warning';
        this.userStatusClass = 'user-status-warn';
        this.userAlertLabel = `Vence en ${this.vigenciaDias}d`;
        this.vigenciaTooltip = `Vigencia próxima a expirar (${this.vigenciaDias} días restantes)`;
      } else {
        this.vigenciaStatusClass = 'vigencia-normal';
        this.userStatusClass = 'user-status-ok';
        this.userAlertLabel = '';
        this.vigenciaTooltip = `Sesión y vigencia activas (${this.vigenciaDias} días restantes)`;
      }

      if (!this.tokenExpired && fechaFin && !isNaN(fechaFin.getTime())) {
        const dd = String(fechaFin.getDate()).padStart(2, '0');
        const mm = String(fechaFin.getMonth() + 1).padStart(2, '0');
        const yy = fechaFin.getFullYear();
        this.vigenciaTooltip += ` • Vence: ${dd}/${mm}/${yy}`;
      }
    } catch (e) {
      console.warn('Error calculando vigencia en navbar:', e);
      this.vigenciaDias = null;
    }
  }
}

