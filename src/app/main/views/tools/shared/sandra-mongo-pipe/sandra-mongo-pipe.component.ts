import { Component, EventEmitter, Input, Output, ViewEncapsulation } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { CoreDirectivesModule } from '@core/directives/directives';

export interface SandraMongoPipeState {
  active: boolean;
  mode: 'export' | 'import';
  phase: 'idle' | 'uploading' | 'processing' | 'syncing' | 'completed' | 'error';
  coleccion: string;
  fileName: string;
  statusLabel: string;
  bytesText: string;
  speedText: string;
  progress: number | null;
  elapsedSeconds: number;
  error: string;
}

@Component({
  selector: 'app-sandra-mongo-pipe',
  templateUrl: './sandra-mongo-pipe.component.html',
  styleUrls: ['./sandra-mongo-pipe.component.scss'],
  encapsulation: ViewEncapsulation.None,
  standalone: true,
  imports: [CommonModule, NgbModule, CoreDirectivesModule],
})
export class SandraMongoPipeComponent {
  @Input() state!: SandraMongoPipeState;
  @Output() dismiss = new EventEmitter<void>();

  get actionTitle(): string {
    if (!this.state) return 'PROCESO SANDRA';
    return this.state.mode === 'export'
      ? 'EXPORTACIÓN MONGODB EN TIEMPO REAL'
      : 'IMPORTACIÓN MONGODB EN TIEMPO REAL';
  }

  get targetCaption(): string {
    if (!this.state) return 'MONGODB';
    return (this.state.coleccion || 'MONGODB').toUpperCase();
  }

  get isWorking(): boolean {
    return (
      this.state?.phase === 'uploading' ||
      this.state?.phase === 'processing' ||
      this.state?.phase === 'syncing'
    );
  }
}
