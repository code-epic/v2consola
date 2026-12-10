import { Injectable, Inject, DOCUMENT } from '@angular/core';

export interface SandraAccessErrorContenido {
  aplicacion_requerida?: string;
  codigo?: string;
  distribucion?: number;
  dominios_token?: string[];
  funcion?: string;
  version?: string;
  [key: string]: any;
}

export interface SandraBackendPayload {
  msj?: string;
  Mensaje?: string;
  tipo?: number | string;
  fecha?: string;
  contenido?: SandraAccessErrorContenido;
  funcion?: string;
  [key: string]: any;
}

export type PriorityToastVariant = 'access-denied' | 'function-error';

export interface PriorityToastOptions {
  variant: PriorityToastVariant;
  title: string;
  message: string;
  badges?: Array<{ label: string; value: string }>;
  durationMs?: number;
  dedupeKey?: string;
}

@Injectable({
  providedIn: 'root',
})
export class SandraPriorityToastService {
  private readonly PORTAL_ID = 'sandra-priority-toast-portal';
  private readonly STYLE_ID = 'sandra-priority-toast-styles';
  private readonly DEFAULT_DURATION_MS = 120000; // 2 minutos exactos
  private readonly MAX_VISIBLE = 5;
  private readonly DEDUPE_WINDOW_MS = 2000;

  private recentKeys = new Map<string, number>();

  constructor(@Inject(DOCUMENT) private document: Document) {}

  /**
   * Evalúa globalmente cualquier payload de respuesta o error HTTP del backend.
   * Detecta:
   *  - Caso A: tipo === 403 || contenido?.codigo === 'ERR_ACCESS_LEVEL'
   *  - Caso B: tipo === 77
   * @returns true si disparó un toast prioritario
   */
  public evaluarRespuesta(rawPayload: any, funcionContexto?: string): boolean {
    const payload = this.parsePayload(rawPayload);
    if (!payload || typeof payload !== 'object') {
      return false;
    }

    const tipoNum =
      payload.tipo !== undefined && payload.tipo !== null && payload.tipo !== ''
        ? Number(payload.tipo)
        : NaN;
    const codigo = String(payload.contenido?.codigo || '').trim().toUpperCase();

    // Caso A: Error de Nivel de Acceso (tipo === 403 o ERR_ACCESS_LEVEL)
    if (tipoNum === 403 || codigo === 'ERR_ACCESS_LEVEL') {
      this.mostrarAccesoDenegado(payload, funcionContexto);
      return true;
    }

    // Caso B: Error en la función (tipo === 77)
    if (tipoNum === 77) {
      this.mostrarErrorFuncion(funcionContexto, payload);
      return true;
    }

    return false;
  }

  /**
   * Caso A: Toast de Acceso Denegado (ERR_ACCESS_LEVEL / tipo 403)
   */
  public mostrarAccesoDenegado(
    payload: SandraBackendPayload,
    funcionContexto?: string,
  ): void {
    const contenido = payload?.contenido || {};
    const funcion = String(
      contenido.funcion || payload?.funcion || funcionContexto || '',
    ).trim();
    const title = funcion
      ? `Acceso Denegado: ${funcion}`
      : 'Acceso Denegado (Nivel de Dominio)';

    const message =
      String(payload?.msj || payload?.Mensaje || '').trim() ||
      'No posee permisos de dominio para ejecutar esta función privada.';

    const badges: Array<{ label: string; value: string }> = [];
    if (contenido.aplicacion_requerida) {
      badges.push({
        label: 'App requerida',
        value: String(contenido.aplicacion_requerida),
      });
    }
    if (Array.isArray(contenido.dominios_token) && contenido.dominios_token.length > 0) {
      badges.push({
        label: 'Dominio token',
        value: contenido.dominios_token.join(', '),
      });
    }
    if (contenido.codigo) {
      badges.push({
        label: 'Código',
        value: String(contenido.codigo),
      });
    }

    this.show({
      variant: 'access-denied',
      title,
      message,
      badges,
      durationMs: this.DEFAULT_DURATION_MS,
      dedupeKey: `403:${funcion}:${contenido.codigo || ''}:${message.slice(0, 60)}`,
    });
  }

  /**
   * Caso B: Toast de Error en la función (tipo 77)
   */
  public mostrarErrorFuncion(
    funcionContexto?: string,
    payload?: SandraBackendPayload,
  ): void {
    const funcion = String(
      funcionContexto || payload?.contenido?.funcion || payload?.funcion || '',
    ).trim();
    const title = funcion
      ? `Error en la función: ${funcion}`
      : 'Error en la función';

    this.show({
      variant: 'function-error',
      title,
      message:
        'Fallo en la ejecución del servicio. Por favor, intente nuevamente o contacte a soporte.',
      badges: [{ label: 'Código', value: 'TIPO 77' }],
      durationMs: this.DEFAULT_DURATION_MS,
      dedupeKey: `77:${funcion}`,
    });
  }

  /**
   * Renderiza el toast en un Portal aislado directamente en document.body (z-index: 99999)
   */
  public show(opts: PriorityToastOptions): void {
    if (!this.document || !this.document.body) return;

    // Anti-duplicación rápida para evitar ráfagas idénticas en el mismo segundo
    if (opts.dedupeKey) {
      const now = Date.now();
      const last = this.recentKeys.get(opts.dedupeKey) || 0;
      if (now - last < this.DEDUPE_WINDOW_MS) {
        return;
      }
      this.recentKeys.set(opts.dedupeKey, now);
    }

    this.ensureStyles();
    const portal = this.ensurePortal();

    // Limitar pila visible removiendo el más antiguo si excede MAX_VISIBLE
    while (portal.children.length >= this.MAX_VISIBLE) {
      const oldest = portal.firstElementChild as HTMLElement | null;
      if (oldest) {
        oldest.remove();
      } else {
        break;
      }
    }

    const durationMs = opts.durationMs ?? this.DEFAULT_DURATION_MS;
    const isAccess = opts.variant === 'access-denied';

    const toastEl = this.document.createElement('div');
    toastEl.className = `sandra-pt-card sandra-pt-${opts.variant}`;
    toastEl.setAttribute('role', 'alert');
    toastEl.setAttribute('aria-live', 'assertive');

    const iconSvg = isAccess
      ? `<svg class="sandra-pt-svg sandra-pt-svg-shield" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
           <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
           <line x1="9.5" y1="9.5" x2="14.5" y2="14.5"></line>
           <line x1="14.5" y1="9.5" x2="9.5" y2="14.5"></line>
         </svg>`
      : `<svg class="sandra-pt-svg sandra-pt-svg-warn" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
           <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path>
           <line x1="12" y1="9" x2="12" y2="13"></line>
           <line x1="12" y1="17" x2="12.01" y2="17"></line>
         </svg>`;

    const badgesHtml =
      opts.badges && opts.badges.length > 0
        ? `<div class="sandra-pt-badges">${opts.badges
            .map(
              (b) =>
                `<span class="sandra-pt-badge"><strong>${this.escapeHtml(b.label)}:</strong> ${this.escapeHtml(b.value)}</span>`,
            )
            .join('')}</div>`
        : '';

    toastEl.innerHTML = `
      <div class="sandra-pt-row">
        <div class="sandra-pt-icon-wrap">
          ${iconSvg}
        </div>
        <div class="sandra-pt-body">
          <div class="sandra-pt-title">${this.escapeHtml(opts.title)}</div>
          <div class="sandra-pt-msg">${this.escapeHtml(opts.message)}</div>
          ${badgesHtml}
        </div>
        <button type="button" class="sandra-pt-close" aria-label="Cerrar notificación" title="Cerrar">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <line x1="18" y1="6" x2="6" y2="18"></line>
            <line x1="6" y1="6" x2="18" y2="18"></line>
          </svg>
        </button>
      </div>
      <div class="sandra-pt-progress-track">
        <div class="sandra-pt-progress-bar" style="animation-duration: ${durationMs}ms;"></div>
      </div>
    `;

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      clearTimeout(timerId);
      toastEl.classList.add('sandra-pt-leaving');
      setTimeout(() => {
        if (toastEl.parentNode) {
          toastEl.parentNode.removeChild(toastEl);
        }
      }, 280);
    };

    const closeBtn = toastEl.querySelector('.sandra-pt-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        dismiss();
      });
    }

    const timerId = setTimeout(dismiss, durationMs);
    portal.appendChild(toastEl);

    // Forzar reflow para disparar transición de entrada suave
    requestAnimationFrame(() => {
      toastEl.classList.add('sandra-pt-visible');
    });
  }

  private parsePayload(raw: any): SandraBackendPayload | null {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed.startsWith('{')) return null;
      try {
        return JSON.parse(trimmed);
      } catch {
        return null;
      }
    }
    if (typeof raw === 'object' && !Array.isArray(raw)) {
      return raw as SandraBackendPayload;
    }
    return null;
  }

  private escapeHtml(text: string): string {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private ensurePortal(): HTMLElement {
    let portal = this.document.getElementById(this.PORTAL_ID);
    if (!portal) {
      portal = this.document.createElement('div');
      portal.id = this.PORTAL_ID;
      portal.className = 'sandra-pt-portal';
      this.document.body.appendChild(portal);
    }
    return portal;
  }

  private ensureStyles(): void {
    if (this.document.getElementById(this.STYLE_ID)) return;

    const style = this.document.createElement('style');
    style.id = this.STYLE_ID;
    style.textContent = `
      .sandra-pt-portal {
        position: fixed;
        right: 20px;
        bottom: 20px;
        z-index: 99999;
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 12px;
        max-width: min(440px, calc(100vw - 32px));
        pointer-events: none;
        font-family: 'Montserrat', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      }

      .sandra-pt-card {
        pointer-events: auto;
        width: 100%;
        min-width: 320px;
        border-radius: 14px;
        overflow: hidden;
        color: #fffbf7;
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        transform: translateX(115%);
        opacity: 0;
        transition: transform 0.34s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.28s ease;
      }

      .sandra-pt-card.sandra-pt-visible {
        transform: translateX(0);
        opacity: 1;
      }

      .sandra-pt-card.sandra-pt-leaving {
        transform: translateX(115%);
        opacity: 0;
        transition: transform 0.26s ease-in, opacity 0.22s ease-in;
      }

      /* Caso A: Acceso Denegado — Carmesí / Borgoña mate elegante */
      .sandra-pt-access-denied {
        background: linear-gradient(135deg, rgba(153, 27, 27, 0.96) 0%, rgba(127, 29, 29, 0.97) 100%);
        border: 1px solid rgba(252, 165, 165, 0.32);
        box-shadow: 0 14px 34px rgba(69, 10, 10, 0.38), 0 4px 12px rgba(0, 0, 0, 0.18);
      }

      /* Caso B: Error en la función — Naranja / Ámbar mate sutil y elegante */
      .sandra-pt-function-error {
        background: linear-gradient(135deg, rgba(194, 65, 12, 0.96) 0%, rgba(217, 119, 6, 0.96) 100%);
        border: 1px solid rgba(254, 215, 170, 0.34);
        box-shadow: 0 14px 34px rgba(124, 45, 18, 0.34), 0 4px 12px rgba(0, 0, 0, 0.16);
      }

      .sandra-pt-row {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        padding: 14px 14px 13px 14px;
      }

      .sandra-pt-icon-wrap {
        width: 36px;
        height: 36px;
        border-radius: 10px;
        background: rgba(255, 255, 255, 0.14);
        border: 1px solid rgba(255, 255, 255, 0.2);
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        color: #fff7ed;
      }

      .sandra-pt-svg {
        width: 20px;
        height: 20px;
      }

      .sandra-pt-svg-shield {
        animation: sandraPtShieldPulse 2.4s ease-in-out infinite;
      }

      .sandra-pt-svg-warn {
        animation: sandraPtWarnFloat 2.2s ease-in-out infinite;
      }

      .sandra-pt-body {
        flex: 1 1 auto;
        min-width: 0;
      }

      .sandra-pt-title {
        font-size: 0.87rem;
        font-weight: 700;
        letter-spacing: 0.01em;
        color: #ffffff;
        line-height: 1.3;
        margin-bottom: 4px;
        word-break: break-word;
      }

      .sandra-pt-msg {
        font-size: 0.78rem;
        line-height: 1.45;
        color: rgba(255, 251, 247, 0.92);
        word-break: break-word;
      }

      .sandra-pt-badges {
        display: flex;
        flex-wrap: wrap;
        gap: 5px;
        margin-top: 8px;
      }

      .sandra-pt-badge {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        font-size: 0.69rem;
        line-height: 1.25;
        padding: 2px 7px;
        border-radius: 6px;
        background: rgba(0, 0, 0, 0.22);
        border: 1px solid rgba(255, 255, 255, 0.16);
        color: #fffbeb;
      }

      .sandra-pt-badge strong {
        font-weight: 700;
        opacity: 0.88;
      }

      .sandra-pt-close {
        margin-left: auto;
        flex-shrink: 0;
        width: 28px;
        height: 28px;
        border-radius: 8px;
        border: 1px solid rgba(255, 255, 255, 0.18);
        background: rgba(255, 255, 255, 0.1);
        color: #ffffff;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        padding: 0;
        transition: background 0.16s ease, transform 0.16s ease;
      }

      .sandra-pt-close:hover {
        background: rgba(255, 255, 255, 0.24);
        transform: scale(1.06);
      }

      .sandra-pt-close:active {
        transform: scale(0.95);
      }

      .sandra-pt-progress-track {
        width: 100%;
        height: 3px;
        background: rgba(255, 255, 255, 0.16);
      }

      .sandra-pt-progress-bar {
        height: 100%;
        width: 100%;
        transform-origin: left center;
        background: rgba(255, 255, 255, 0.78);
        animation-name: sandraPtProgress;
        animation-timing-function: linear;
        animation-fill-mode: forwards;
      }

      @keyframes sandraPtProgress {
        from { transform: scaleX(1); }
        to { transform: scaleX(0); }
      }

      @keyframes sandraPtShieldPulse {
        0%, 100% { transform: scale(1); opacity: 1; }
        50% { transform: scale(1.1); opacity: 0.88; }
      }

      @keyframes sandraPtWarnFloat {
        0%, 100% { transform: translateY(0) scale(1); }
        50% { transform: translateY(-2px) scale(1.08); }
      }

      @media (max-width: 575.98px) {
        .sandra-pt-portal {
          right: 12px;
          left: 12px;
          bottom: 12px;
          max-width: none;
        }
        .sandra-pt-card {
          min-width: 0;
        }
      }
    `;

    this.document.head.appendChild(style);
  }
}
