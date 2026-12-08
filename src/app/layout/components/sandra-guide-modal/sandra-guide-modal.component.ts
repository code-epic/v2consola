import {
  ChangeDetectorRef,
  Component,
  HostListener,
  OnDestroy,
  OnInit,
  ViewEncapsulation,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { CoreDirectivesModule } from '@core/directives/directives';
import {
  SandraGuideService,
  SandraGuideTopic,
} from '@services/util/sandra-guide.service';
import {
  SandraModuleGuide,
  SandraModuleSubTopic,
} from '@services/util/sandra-module-guides.data';

@Component({
  selector: 'app-sandra-guide-modal',
  standalone: true,
  encapsulation: ViewEncapsulation.None,
  imports: [CommonModule, FormsModule, CoreDirectivesModule],
  templateUrl: './sandra-guide-modal.component.html',
  styleUrls: ['./sandra-guide-modal.component.scss'],
})
export class SandraGuideModalComponent implements OnInit, OnDestroy {
  public searchTerm: string = '';
  private _sub?: Subscription;

  constructor(
    public guideService: SandraGuideService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this._sub = this.guideService.state$.subscribe((st) => {
      if (st.isOpen) {
        this.searchTerm = '';
      }
      this.cdr.detectChanges();
    });
  }

  ngOnDestroy(): void {
    this._sub?.unsubscribe();
  }

  public get state() {
    return this.guideService.state();
  }

  public get isModuleMode(): boolean {
    return this.state.mode === 'module' && !!this.activeModuleGuide;
  }

  public get activeModuleGuide(): SandraModuleGuide | null {
    return this.guideService.getModuleGuide(this.state.moduleId);
  }

  public get activeModuleSubTopic(): SandraModuleSubTopic | null {
    const mod = this.activeModuleGuide;
    if (!mod || !mod.topics.length) return null;
    return mod.topics.find((t) => t.id === this.state.activeTopicId) || mod.topics[0];
  }

  public get filteredTopics(): SandraGuideTopic[] {
    const q = (this.searchTerm || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    if (!q) return this.guideService.topics;

    return this.guideService.topics.filter((t) => {
      const hay = [
        t.shortTitle,
        t.title,
        t.category,
        t.badge,
        t.summary,
        ...(t.keywords || []),
      ]
        .join(' ')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      return hay.includes(q);
    });
  }

  public get activeTopic(): SandraGuideTopic {
    const curId = this.guideService.state().activeTopicId;
    return (
      this.guideService.topics.find((t) => t.id === curId) ||
      this.guideService.topics[0]
    );
  }

  @HostListener('document:keydown.escape', ['$event'])
  public onEscape(event: KeyboardEvent): void {
    if (this.guideService.state().isOpen) {
      event.preventDefault();
      event.stopPropagation();
      this.guideService.close();
    }
  }
}
