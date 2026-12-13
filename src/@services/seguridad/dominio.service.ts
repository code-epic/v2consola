import { Injectable } from '@angular/core';
import jwt_decode from 'jwt-decode';

export type AccesoDominio = 'SOLO_LECTURA' | 'LECTURA_ESCRITURA' | 'DELEGADO' | string;

export interface SistemaAutorizadoParsed {
  id: string;
  idLower: string;
  acceso: AccesoDominio;
  contextos: Set<string>;
}

export interface DominioParsed {
  modo: string;
  sistemas: SistemaAutorizadoParsed[];
}

@Injectable({
  providedIn: 'root',
})
export class DominioService {
  private cachedTokenRaw: string | null = null;
  private cachedDominio: DominioParsed | null = null;

  /**
   * Lee y parsea `Usuario.Dominio` (o `Usuario.dominio`) del JWT en sessionStorage.
   * Retorna null si no existe dominio o si el modo es SIN_DOMINIO.
   */
  public getDominio(): DominioParsed | null {
    const tokenRaw = sessionStorage.getItem('token');
    if (!tokenRaw || tokenRaw === 'undefined' || tokenRaw === 'null') {
      this.cachedTokenRaw = null;
      this.cachedDominio = null;
      return null;
    }

    if (tokenRaw === this.cachedTokenRaw) {
      return this.cachedDominio;
    }

    this.cachedTokenRaw = tokenRaw;
    try {
      const decoded: any = jwt_decode(tokenRaw);
      const rawDom = decoded?.Usuario?.Dominio ?? decoded?.Usuario?.dominio ?? null;
      if (!rawDom || typeof rawDom !== 'object') {
        this.cachedDominio = null;
        return null;
      }

      const modo = String(rawDom.modo || '').trim().toUpperCase();
      if (modo === 'SIN_DOMINIO') {
        this.cachedDominio = null;
        return null;
      }

      const rawList = Array.isArray(rawDom.sistemas_autorizados)
        ? rawDom.sistemas_autorizados
        : [];

      if (!modo && rawList.length === 0) {
        this.cachedDominio = null;
        return null;
      }

      const sistemas: SistemaAutorizadoParsed[] = rawList
        .map((s: any) => {
          const id = String(s?.id || '').trim();
          if (!id) return null;
          const acceso = String(s?.acceso || 'SOLO_LECTURA').trim().toUpperCase();
          const ctxTokens = String(s?.contexto || '')
            .split(',')
            .map((c) => c.trim().toUpperCase())
            .filter(Boolean);
          return {
            id,
            idLower: id.toLowerCase(),
            acceso,
            contextos: new Set<string>(ctxTokens),
          };
        })
        .filter((x: SistemaAutorizadoParsed | null): x is SistemaAutorizadoParsed => x !== null);

      this.cachedDominio = { modo: modo || 'FEDERADO', sistemas };
      return this.cachedDominio;
    } catch {
      this.cachedDominio = null;
      return null;
    }
  }

  /** Indica si el usuario conectado es root (gobernanza total). */
  public isRoot(): boolean {
    const tokenRaw = sessionStorage.getItem('token');
    if (!tokenRaw || tokenRaw === 'undefined' || tokenRaw === 'null') {
      return false;
    }
    try {
      const decoded: any = jwt_decode(tokenRaw);
      const u = String(
        decoded?.Usuario?.usuario ?? decoded?.Usuario?.login ?? '',
      )
        .trim()
        .toLowerCase();
      return u === 'root';
    } catch {
      return false;
    }
  }

  /** Indica si el usuario conectado tiene restricciones de Dominio activas. */
  public hasDominio(): boolean {
    return this.getDominio() !== null;
  }

  /**
   * Extrae posibles identificadores de un objeto de aplicación o string
   * y busca la entrada correspondiente en `sistemas_autorizados`.
   */
  public getSistema(appOrId: any): SistemaAutorizadoParsed | null {
    const dom = this.getDominio();
    if (!dom) return null;

    const candidates: string[] = [];
    if (typeof appOrId === 'string') {
      candidates.push(appOrId);
    } else if (appOrId && typeof appOrId === 'object') {
      for (const key of ['id', 'identificador', 'aplicacion', 'proyecto', 'nombre']) {
        if (appOrId[key]) candidates.push(String(appOrId[key]));
      }
    }

    const norm = candidates.map((c) => c.trim().toLowerCase()).filter(Boolean);
    if (norm.length === 0) return null;

    // 1. Coincidencia exacta
    for (const c of norm) {
      const exact = dom.sistemas.find((s) => s.idLower === c);
      if (exact) return exact;
    }

    // 2. Coincidencia por segmento final (ej. nombre "sicoex" -> "sandra.bdt.sicoex")
    for (const c of norm) {
      if (c.includes('.')) continue;
      const suffixMatch = dom.sistemas.find(
        (s) => s.idLower.endsWith(`.${c}`),
      );
      if (suffixMatch) return suffixMatch;
    }

    return null;
  }

  /** Verifica si la aplicación está autorizada (y opcionalmente si posee el contexto requerido). */
  public canAccessApp(appOrId: any, requiredContext?: string): boolean {
    const dom = this.getDominio();
    if (!dom) return true;

    const sys = this.getSistema(appOrId);
    if (!sys) return false;

    if (!requiredContext) return true;
    const ctx = requiredContext.trim().toUpperCase();
    return sys.contextos.size === 0 ? false : sys.contextos.has(ctx);
  }

  /** Verifica si la aplicación está autorizada y posee al menos uno de los contextos requeridos. */
  public canAccessAnyContext(appOrId: any, requiredContexts: string[]): boolean {
    const dom = this.getDominio();
    if (!dom) return true;
    const sys = this.getSistema(appOrId);
    if (!sys) return false;
    if (!requiredContexts || requiredContexts.length === 0) return true;
    return requiredContexts.some((c) => sys.contextos.has(c.trim().toUpperCase()));
  }

  /** Verifica si el acceso sobre la aplicación permite escritura (LECTURA_ESCRITURA o DELEGADO). */
  public canWriteApp(appOrId: any, requiredContext?: string): boolean {
    const dom = this.getDominio();
    if (!dom) return true;

    if (!this.canAccessApp(appOrId, requiredContext)) return false;
    const sys = this.getSistema(appOrId);
    if (!sys) return false;

    return sys.acceso === 'LECTURA_ESCRITURA' || sys.acceso === 'DELEGADO';
  }

  /** Indica si la aplicación está autorizada únicamente en modo SOLO_LECTURA. */
  public isReadOnlyApp(appOrId: any): boolean {
    const sys = this.getSistema(appOrId);
    return !!sys && sys.acceso === 'SOLO_LECTURA';
  }

  /** Verifica si al menos un sistema autorizado posee el contexto indicado. */
  public hasAnyContext(requiredContext: string): boolean {
    const dom = this.getDominio();
    if (!dom) return true;
    const ctx = requiredContext.trim().toUpperCase();
    return dom.sistemas.some((s) => s.contextos.has(ctx));
  }

  /** Verifica si al menos un sistema autorizado (con contexto opcional) tiene acceso de escritura. */
  public canWriteAny(requiredContext?: string): boolean {
    const dom = this.getDominio();
    if (!dom) return true;
    const ctx = requiredContext?.trim().toUpperCase();
    return dom.sistemas.some((s) => {
      const hasCtx = !ctx || s.contextos.has(ctx);
      return hasCtx && (s.acceso === 'LECTURA_ESCRITURA' || s.acceso === 'DELEGADO');
    });
  }

  /** Filtra una lista de aplicaciones o APIs según el Dominio y el contexto requerido. */
  public filterByDominio<T>(
    items: T[],
    resolver: (item: T) => any = (x) => x,
    requiredContext?: string,
  ): T[] {
    if (!Array.isArray(items)) return [];
    if (!this.hasDominio()) return items;
    return items.filter((item) => this.canAccessApp(resolver(item), requiredContext));
  }
}
