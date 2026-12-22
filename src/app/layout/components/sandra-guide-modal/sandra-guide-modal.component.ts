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
  public selectedCategory: string = 'ALL';
  public moduleSearchTerm: string = '';
  public moduleToneFilter: string = 'ALL';
  private _sub?: Subscription;

  constructor(
    public guideService: SandraGuideService,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    this._sub = this.guideService.state$.subscribe((st) => {
      if (st.isOpen) {
        this.searchTerm = '';
        this.selectedCategory = 'ALL';
        this.moduleSearchTerm = '';
        this.moduleToneFilter = 'ALL';
      }
      this.cdr.detectChanges();
    });
  }

  private normalizeText(val: string): string {
    return (val || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  public get globalCategories(): string[] {
    const set = new Set<string>();
    for (const t of this.guideService.topics) {
      if (t.category) set.add(t.category);
    }
    return Array.from(set);
  }

  public clearGlobalFilters(): void {
    this.searchTerm = '';
    this.selectedCategory = 'ALL';
  }

  public clearModuleFilters(): void {
    this.moduleSearchTerm = '';
    this.moduleToneFilter = 'ALL';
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

  public get filteredModuleTopics(): SandraModuleSubTopic[] {
    const mod = this.activeModuleGuide;
    if (!mod) return [];
    const q = this.normalizeText(this.moduleSearchTerm.trim());
    if (!q) return mod.topics;
    return mod.topics.filter((sub) => {
      const hay = this.normalizeText([
        sub.shortTitle,
        sub.title,
        sub.badge,
        sub.summary,
        sub.actionTip,
        ...(sub.fields || []).map((f) => `${f.name} ${f.meaning} ${f.example || ''}`),
        ...(sub.examples || []).map((e) => `${e.title} ${e.code} ${e.note || ''}`),
        ...(sub.points || []).map((p) => `${p.label} ${p.desc}`),
      ].join(' '));
      return hay.includes(q);
    });
  }

  public get filteredModulePoints() {
    const pts = this.activeModuleSubTopic?.points || [];
    const tone = this.moduleToneFilter;
    const q = this.normalizeText(this.moduleSearchTerm.trim());
    return pts.filter((p) => {
      if (tone !== 'ALL' && (p.tone || 'info') !== tone) return false;
      if (!q) return true;
      return this.normalizeText(`${p.label} ${p.desc}`).includes(q);
    });
  }

  public get filteredTopics(): SandraGuideTopic[] {
    const q = this.normalizeText(this.searchTerm.trim());
    return this.guideService.topics.filter((t) => {
      if (this.selectedCategory !== 'ALL' && t.category !== this.selectedCategory) {
        return false;
      }
      if (!q) return true;
      const hay = this.normalizeText([
        t.shortTitle,
        t.title,
        t.category,
        t.badge,
        t.summary,
        t.actionTip,
        ...(t.keywords || []),
        ...(t.steps || []),
        ...(t.points || []).map((p) => `${p.label} ${p.desc}`),
      ].join(' '));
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
