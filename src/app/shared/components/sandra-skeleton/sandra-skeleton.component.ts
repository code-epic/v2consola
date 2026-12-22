import { CommonModule } from '@angular/common';
import { Component, Input } from '@angular/core';

export type SandraSkeletonVariant =
  | 'cards'
  | 'table'
  | 'split'
  | 'detail'
  | 'form'
  | 'stats-table';

@Component({
  selector: 'app-sandra-skeleton',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="sandra-skel-wrap" [attr.aria-label]="label || 'Cargando contenido...'" aria-busy="true">
      @switch (variant) {
        @case ('cards') {
          <div class="skel-toolbar-bar mb-150">
            <div class="skel-shimmer skel-search"></div>
            <div class="d-flex align-items-center" style="gap: 0.5rem;">
              <div class="skel-shimmer skel-chip"></div>
              <div class="skel-shimmer skel-chip"></div>
              <div class="skel-shimmer skel-btn"></div>
            </div>
          </div>
          <div class="skel-cards-grid">
            @for (i of itemsArray(count); track i) {
              <div class="skel-card">
                <div class="skel-card-accent"></div>
                <div class="skel-card-head">
                  <div class="d-flex align-items-center" style="gap: 0.65rem; flex: 1;">
                    <div class="skel-shimmer skel-avatar-sq"></div>
                    <div class="flex-grow-1">
                      <div class="skel-shimmer skel-line w-45 mb-50"></div>
                      <div class="skel-shimmer skel-line lg w-75"></div>
                    </div>
                  </div>
                  <div class="skel-shimmer skel-pill"></div>
                </div>
                <div class="skel-card-body">
                  <div class="skel-meta-row">
                    <div class="skel-shimmer skel-line w-35"></div>
                    <div class="skel-shimmer skel-pill sm"></div>
                  </div>
                  <div class="skel-meta-row">
                    <div class="skel-shimmer skel-line w-40"></div>
                    <div class="skel-shimmer skel-line w-30"></div>
                  </div>
                  <div class="skel-meta-row">
                    <div class="skel-shimmer skel-line w-30"></div>
                    <div class="skel-shimmer skel-line w-35"></div>
                  </div>
                </div>
                <div class="skel-card-foot">
                  <div class="skel-shimmer skel-line w-45"></div>
                  <div class="skel-shimmer skel-avatar-xs"></div>
                </div>
              </div>
            }
          </div>
        }

        @case ('stats-table') {
          <div class="skel-kpi-grid mb-150">
            @for (k of itemsArray(4); track k) {
              <div class="skel-kpi-card">
                <div class="skel-shimmer skel-avatar-sq"></div>
                <div class="flex-grow-1">
                  <div class="skel-shimmer skel-line w-55 mb-50"></div>
                  <div class="skel-shimmer skel-line lg w-40"></div>
                </div>
              </div>
            }
          </div>
          <div class="skel-table-card">
            <div class="skel-toolbar-bar p-1 border-bottom-soft">
              <div class="skel-shimmer skel-search"></div>
              <div class="d-flex align-items-center" style="gap: 0.5rem;">
                <div class="skel-shimmer skel-chip"></div>
                <div class="skel-shimmer skel-btn"></div>
              </div>
            </div>
            @for (r of itemsArray(rows); track r) {
              <div class="skel-table-row">
                <div class="skel-shimmer skel-avatar-sm"></div>
                <div class="skel-shimmer skel-line w-25"></div>
                <div class="skel-shimmer skel-line w-30"></div>
                <div class="skel-shimmer skel-pill"></div>
                <div class="skel-shimmer skel-line w-15 ml-auto"></div>
              </div>
            }
          </div>
        }

        @case ('table') {
          <div class="skel-table-card">
            <div class="skel-toolbar-bar p-1 border-bottom-soft">
              <div class="skel-shimmer skel-search"></div>
              <div class="d-flex align-items-center" style="gap: 0.5rem;">
                <div class="skel-shimmer skel-chip"></div>
                <div class="skel-shimmer skel-chip"></div>
                <div class="skel-shimmer skel-btn"></div>
              </div>
            </div>
            <div class="skel-table-head">
              <div class="skel-shimmer skel-line w-15"></div>
              <div class="skel-shimmer skel-line w-25"></div>
              <div class="skel-shimmer skel-line w-20"></div>
              <div class="skel-shimmer skel-line w-15 ml-auto"></div>
            </div>
            @for (r of itemsArray(rows); track r) {
              <div class="skel-table-row">
                <div class="skel-shimmer skel-avatar-sm"></div>
                <div class="skel-shimmer skel-line w-25"></div>
                <div class="skel-shimmer skel-line w-30"></div>
                <div class="skel-shimmer skel-pill"></div>
                <div class="skel-shimmer skel-line w-15 ml-auto"></div>
              </div>
            }
          </div>
        }

        @case ('split') {
          <div class="skel-split-grid">
            <div class="skel-panel">
              <div class="skel-shimmer skel-search w-100 mb-1"></div>
              @for (s of itemsArray(rows); track s) {
                <div class="skel-side-item">
                  <div class="skel-shimmer skel-avatar-xs"></div>
                  <div class="flex-grow-1">
                    <div class="skel-shimmer skel-line w-70 mb-25"></div>
                    <div class="skel-shimmer skel-line sm w-45"></div>
                  </div>
                </div>
              }
            </div>
            <div class="skel-panel">
              <div class="d-flex justify-content-between align-items-center mb-1 pb-75 border-bottom-soft">
                <div class="skel-shimmer skel-line lg w-40"></div>
                <div class="d-flex" style="gap: 0.45rem;">
                  <div class="skel-shimmer skel-chip"></div>
                  <div class="skel-shimmer skel-btn"></div>
                </div>
              </div>
              @for (b of itemsArray(4); track b) {
                <div class="skel-block mb-75">
                  <div class="skel-shimmer skel-line w-30 mb-50"></div>
                  <div class="skel-shimmer skel-line w-90 mb-25"></div>
                  <div class="skel-shimmer skel-line w-65"></div>
                </div>
              }
            </div>
          </div>
        }

        @case ('detail') {
          <div class="skel-panel mb-150">
            <div class="d-flex align-items-center justify-content-between flex-wrap" style="gap: 0.75rem;">
              <div class="d-flex align-items-center" style="gap: 0.75rem; flex: 1;">
                <div class="skel-shimmer skel-avatar-sq"></div>
                <div class="flex-grow-1">
                  <div class="skel-shimmer skel-line lg w-45 mb-50"></div>
                  <div class="skel-shimmer skel-line w-65"></div>
                </div>
              </div>
              <div class="d-flex" style="gap: 0.5rem;">
                <div class="skel-shimmer skel-btn"></div>
                <div class="skel-shimmer skel-btn"></div>
              </div>
            </div>
          </div>
          <div class="skel-detail-grid">
            <div class="skel-panel">
              <div class="skel-shimmer skel-line lg w-35 mb-1"></div>
              <div class="skel-shimmer skel-line w-95 mb-50"></div>
              <div class="skel-shimmer skel-line w-85 mb-50"></div>
              <div class="skel-shimmer skel-line w-70 mb-1"></div>
              <div class="skel-shimmer skel-block-tall"></div>
            </div>
            <div class="skel-panel">
              <div class="skel-shimmer skel-line lg w-55 mb-1"></div>
              @for (a of itemsArray(4); track a) {
                <div class="skel-shimmer skel-btn-wide mb-75"></div>
              }
            </div>
          </div>
        }

        @case ('form') {
          <div class="skel-panel">
            <div class="skel-shimmer skel-line lg w-35 mb-150"></div>
            <div class="skel-form-grid">
              @for (f of itemsArray(6); track f) {
                <div>
                  <div class="skel-shimmer skel-line sm w-40 mb-50"></div>
                  <div class="skel-shimmer skel-input"></div>
                </div>
              }
            </div>
          </div>
        }
      }
    </div>
  `,
  styles: [`
    .sandra-skel-wrap {
      width: 100%;
      animation: sandraSkelFade 0.25s ease-out;
    }

    @keyframes sandraSkelFade {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .skel-shimmer {
      position: relative;
      overflow: hidden;
      background-color: #e2e8f0;
      background-image: linear-gradient(180deg, #e2e8f0 0%, #e9eef5 100%);
      border-radius: 6px;
    }

    .skel-shimmer::after {
      content: '';
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      left: 0;
      transform: translateX(-100%);
      background: linear-gradient(
        90deg,
        rgba(255, 255, 255, 0) 0%,
        rgba(255, 255, 255, 0.88) 34%,
        rgba(115, 103, 240, 0.22) 50%,
        rgba(255, 255, 255, 0.88) 66%,
        rgba(255, 255, 255, 0) 100%
      );
      animation: sandraSkeletonWave 1.35s infinite cubic-bezier(0.4, 0, 0.2, 1);
      will-change: transform;
    }

    @keyframes sandraSkeletonWave {
      0% { transform: translateX(-100%); }
      100% { transform: translateX(100%); }
    }

    .skel-toolbar-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.75rem;
    }

    .border-bottom-soft { border-bottom: 1px solid #eef0f6; }

    .skel-search { height: 34px; width: 240px; max-width: 100%; border-radius: 9px; }
    .skel-chip { height: 28px; width: 76px; border-radius: 999px; }
    .skel-btn { height: 32px; width: 105px; border-radius: 9px; }
    .skel-btn-wide { height: 42px; width: 100%; border-radius: 10px; }
    .skel-input { height: 38px; width: 100%; border-radius: 9px; }
    .skel-pill { height: 20px; width: 68px; border-radius: 999px; flex-shrink: 0; }
    .skel-pill.sm { width: 52px; height: 18px; }
    .skel-avatar-sq { width: 38px; height: 38px; border-radius: 10px; flex-shrink: 0; }
    .skel-avatar-sm { width: 32px; height: 32px; border-radius: 50%; flex-shrink: 0; }
    .skel-avatar-xs { width: 24px; height: 24px; border-radius: 7px; flex-shrink: 0; }

    .skel-line { height: 11px; border-radius: 6px; }
    .skel-line.lg { height: 15px; }
    .skel-line.sm { height: 9px; }
    .w-15 { width: 15%; }
    .w-20 { width: 20%; }
    .w-25 { width: 25%; }
    .w-30 { width: 30%; }
    .w-35 { width: 35%; }
    .w-40 { width: 40%; }
    .w-45 { width: 45%; }
    .w-55 { width: 55%; }
    .w-65 { width: 65%; }
    .w-70 { width: 70%; }
    .w-75 { width: 75%; }
    .w-85 { width: 85%; }
    .w-90 { width: 90%; }
    .w-95 { width: 95%; }

    .skel-cards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(305px, 1fr));
      gap: 1.05rem;
    }

    .skel-card {
      background: #ffffff;
      border: 1px solid #e6e9f2;
      border-radius: 10px;
      overflow: hidden;
    }

    .skel-card-accent { height: 2px; background: #e2dff4; }

    .skel-card-head {
      padding: 0.85rem 1rem;
      background: #fafbfe;
      border-bottom: 1px solid #eef2f6;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.6rem;
    }

    .skel-card-body {
      padding: 0.85rem 1rem;
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
    }

    .skel-meta-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-bottom: 0.4rem;
      border-bottom: 1px dashed #f0f3f7;
    }
    .skel-meta-row:last-child { padding-bottom: 0; border-bottom: none; }

    .skel-card-foot {
      padding: 0.65rem 1rem;
      background: #fafbfe;
      border-top: 1px solid #eef2f6;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .skel-kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 0.85rem;
    }
    @media (max-width: 991.98px) {
      .skel-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 575.98px) {
      .skel-kpi-grid { grid-template-columns: 1fr; }
    }

    .skel-kpi-card {
      background: #ffffff;
      border: 1px solid #e6e9f2;
      border-radius: 12px;
      padding: 0.9rem 1rem;
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }

    .skel-table-card, .skel-panel {
      background: #ffffff;
      border: 1px solid #e6e9f2;
      border-radius: 12px;
      overflow: hidden;
    }
    .skel-panel { padding: 1.1rem 1.25rem; }

    .skel-table-head {
      display: flex;
      align-items: center;
      gap: 1rem;
      padding: 0.75rem 1rem;
      background: #fafbfe;
      border-bottom: 1px solid #eef0f6;
    }

    .skel-table-row {
      display: flex;
      align-items: center;
      gap: 1rem;
      padding: 0.85rem 1rem;
      border-bottom: 1px solid #f2f4f8;
    }
    .skel-table-row:last-child { border-bottom: none; }

    .skel-split-grid {
      display: grid;
      grid-template-columns: 300px minmax(0, 1fr);
      gap: 1rem;
    }
    @media (max-width: 991.98px) {
      .skel-split-grid { grid-template-columns: 1fr; }
    }

    .skel-side-item {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      padding: 0.6rem;
      border-radius: 9px;
      border: 1px solid #f1f3f8;
      margin-bottom: 0.5rem;
    }

    .skel-block {
      padding: 0.75rem;
      border-radius: 9px;
      border: 1px solid #f1f3f8;
    }
    .skel-block-tall { height: 140px; border-radius: 10px; }

    .skel-detail-grid {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
      gap: 1rem;
    }
    @media (max-width: 991.98px) {
      .skel-detail-grid { grid-template-columns: 1fr; }
    }

    .skel-form-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1rem;
    }
    @media (max-width: 767.98px) {
      .skel-form-grid { grid-template-columns: 1fr; }
    }
  `],
})
export class SandraSkeletonComponent {
  @Input() variant: SandraSkeletonVariant = 'table';
  @Input() count: number = 6;
  @Input() rows: number = 6;
  @Input() label: string = 'Cargando contenido...';

  public itemsArray(n: number): number[] {
    const len = Math.max(1, Math.min(20, Number(n || 4)));
    return Array.from({ length: len }, (_, i) => i);
  }
}
