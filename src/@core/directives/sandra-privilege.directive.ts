import {
  Directive,
  ElementRef,
  Input,
  OnChanges,
  OnInit,
  Renderer2,
  TemplateRef,
  ViewContainerRef,
} from '@angular/core';
import { AbstractControl } from '@angular/forms';
import { LoginService } from '@services/seguridad/login.service';

/**
 * Directiva estructural moderna *sandraPriv
 *
 * Renderiza el elemento únicamente si el usuario tiene el privilegio indicado
 * en el menú en memoria para la ruta actual (o la ruta explícita indicada).
 *
 * Ejemplos:
 *   <button *sandraPriv="'agregar_dispositivo'">Agregar</button>
 *   <button *sandraPriv="'nuevaApi'; route: 'tools/applications'">Nueva API</button>
 *   <button *sandraPriv="['editar', 'salvar']; route: 'tools/workflow'">Guardar</button>
 */
@Directive({
  selector: '[sandraPriv]',
  standalone: true,
})
export class SandraPrivilegeDirective implements OnInit, OnChanges {
  private _privileges: string[] = [];
  private _route?: string;
  private _defaultAllow = false;
  private _hasView = false;

  @Input('sandraPriv')
  set sandraPriv(value: string | string[]) {
    this._privileges = Array.isArray(value) ? value : value ? [value] : [];
    this.updateView();
  }

  @Input('sandraPrivRoute')
  set sandraPrivRoute(route: string | undefined) {
    this._route = route;
    this.updateView();
  }

  @Input('sandraPrivDefaultAllow')
  set sandraPrivDefaultAllow(allow: boolean) {
    this._defaultAllow = Boolean(allow);
    this.updateView();
  }

  constructor(
    private templateRef: TemplateRef<any>,
    private viewContainer: ViewContainerRef,
    private loginService: LoginService,
  ) {}

  ngOnInit(): void {
    this.updateView();
  }

  ngOnChanges(): void {
    this.updateView();
  }

  private updateView(): void {
    const allowed = this.checkAllowed();
    if (allowed && !this._hasView) {
      this.viewContainer.createEmbeddedView(this.templateRef);
      this._hasView = true;
    } else if (!allowed && this._hasView) {
      this.viewContainer.clear();
      this._hasView = false;
    }
  }

  private checkAllowed(): boolean {
    if (this._privileges.length === 0) return true;
    return this._privileges.some((p) =>
      this.loginService.tienePrivilegio(this._route || '', p, this._defaultAllow),
    );
  }
}

/**
 * Directiva moderna de blindaje para formularios [sandraFormPriv]
 *
 * Si el usuario NO posee el privilegio de escritura/edición indicado,
 * deshabilita automáticamente el FormGroup (modo solo lectura) y marca el
 * contenedor con la clase `.sandra-form-readonly`.
 *
 * Ejemplo:
 *   <form [formGroup]="loginForm"
 *         [sandraFormPriv]="'actualizar_conexion'"
 *         [sandraFormGroup]="loginForm"
 *         [sandraFormRoute]="'networks/connections'">
 */
@Directive({
  selector: '[sandraFormPriv]',
  standalone: true,
})
export class SandraFormPrivilegeDirective implements OnInit, OnChanges {
  @Input('sandraFormPriv') privilege: string | string[] = '';
  @Input() sandraFormGroup?: AbstractControl | null;
  @Input() sandraFormRoute?: string;
  @Input() sandraFormEnabled: boolean = true;
  @Input() sandraFormDefaultAllow: boolean = false;

  constructor(
    private el: ElementRef<HTMLElement>,
    private renderer: Renderer2,
    private loginService: LoginService,
  ) {}

  ngOnInit(): void {
    this.applyState();
  }

  ngOnChanges(): void {
    this.applyState();
  }

  private applyState(): void {
    if (!this.sandraFormEnabled || !this.privilege) return;
    const reqs = Array.isArray(this.privilege) ? this.privilege : [this.privilege];
    const allowed = reqs.some((p) =>
      this.loginService.tienePrivilegio(this.sandraFormRoute || '', p, this.sandraFormDefaultAllow),
    );

    if (!allowed) {
      this.renderer.addClass(this.el.nativeElement, 'sandra-form-readonly');
      this.renderer.setAttribute(this.el.nativeElement, 'data-readonly-reason', 'sin-privilegio');
      if (this.sandraFormGroup && !this.sandraFormGroup.disabled) {
        this.sandraFormGroup.disable({ emitEvent: false });
      }
    } else {
      this.renderer.removeClass(this.el.nativeElement, 'sandra-form-readonly');
      this.renderer.removeAttribute(this.el.nativeElement, 'data-readonly-reason');
    }
  }
}
