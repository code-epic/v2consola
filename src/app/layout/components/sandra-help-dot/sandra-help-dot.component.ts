import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NgbTooltipModule } from '@ng-bootstrap/ng-bootstrap';
import { SandraGuideService } from '@services/util/sandra-guide.service';

@Component({
  selector: 'app-help-dot',
  standalone: true,
  imports: [CommonModule, NgbTooltipModule],
  template: `
    <button
      type="button"
      class="sandra-help-dot"
      [class.sm]="size === 'sm'"
      (click)="onClick($event)"
      [ngbTooltip]="tooltip || 'Abrir guía interactiva de esta sección'"
      placement="top"
      container="body"
      [attr.aria-label]="tooltip || 'Ayuda interactiva'">
      ?
    </button>
  `,
  styles: [`
    .sandra-help-dot {
      width: 20px;
      height: 20px;
      border-radius: 50%;
      border: 1px solid rgba(110, 95, 168, 0.36);
      background: rgba(110, 95, 168, 0.1);
      color: #5f4f9c;
      font-size: 0.68rem;
      font-weight: 800;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      vertical-align: middle;
      transition: all 0.16s ease;
      padding: 0;
    }
    .sandra-help-dot.sm {
      width: 17px;
      height: 17px;
      font-size: 0.62rem;
    }
    .sandra-help-dot:hover {
      background: #6e5fa8;
      border-color: #6e5fa8;
      color: #ffffff;
      transform: scale(1.08);
    }
  `],
})
export class SandraHelpDotComponent {
  @Input() module?: string;
  @Input() topic?: string;
  @Input() tooltip?: string;
  @Input() size: 'sm' | 'md' = 'md';

  constructor(private sandraGuide: SandraGuideService) {}

  public onClick(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.sandraGuide.openModule(this.module, this.topic);
  }
}
