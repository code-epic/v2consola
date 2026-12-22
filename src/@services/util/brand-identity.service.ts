import { Injectable } from '@angular/core';
import { ApiService } from '@services/apicore/api.service';

export type BrandKey = 'default' | 'bdv' | 'bdt';

export interface SandraBrandInfo {
  key: BrandKey;
  title: string;
  logo: string;
  favicon: string;
}

@Injectable({
  providedIn: 'root',
})
export class BrandIdentityService {
  constructor(private apiService: ApiService) {}

  get brandKey(): BrandKey {
    const winBrand = (typeof window !== 'undefined' ? (window as any).__SANDRA_BRAND__ : null) as SandraBrandInfo | null;
    if (winBrand?.key === 'bdv' || winBrand?.key === 'bdt' || winBrand?.key === 'default') {
      return winBrand.key;
    }
    if (this.apiService.ConsultaSistemaBDV()) {
      return 'bdv';
    }
    if (typeof window !== 'undefined') {
      const url = window.location.href.toLowerCase();
      if (['sandra01', 'bdt', '10.112.120.4'].some((k) => url.includes(k))) {
        return 'bdt';
      }
    }
    return 'default';
  }

  get isBDV(): boolean {
    return this.brandKey === 'bdv';
  }

  get isBDT(): boolean {
    return this.brandKey === 'bdt';
  }

  get appTitle(): string {
    switch (this.brandKey) {
      case 'bdv':
        return 'BDV Server';
      case 'bdt':
        return 'BDT Server';
      default:
        return 'Sandra Server';
    }
  }

  /**
   * Logo principal de Login:
   * - En BDT usa logo-bdt.webp (excepción de marca)
   * - En Sandra (default) usa sandra.webp
   */
  get loginLogo(): string {
    return this.isBDT ? 'assets/images/logo/logo-bdt.webp' : 'assets/images/logo/sandra.webp';
  }

  get navbarLogo(): string {
    switch (this.brandKey) {
      case 'bdv':
        return 'assets/images/bdv/logobdv.webp';
      case 'bdt':
        return 'assets/images/logo/logo-bdt.webp';
      default:
        return 'assets/images/logo/logo.webp';
    }
  }

  get navbarIcon(): string {
    switch (this.brandKey) {
      case 'bdv':
        return 'assets/images/bdv/icon.webp';
      case 'bdt':
        return 'assets/images/logo/logo-bdt.webp';
      default:
        return 'assets/images/logo/logo.webp';
    }
  }

  get menuLogo(): string {
    switch (this.brandKey) {
      case 'bdv':
        return 'assets/images/bdv/bdv.webp';
      case 'bdt':
        return 'assets/images/logo/logo-bdt.webp';
      default:
        return 'assets/images/logo/logo.webp';
    }
  }
}
