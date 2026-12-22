import { animate, style, transition, trigger } from '@angular/animations';

/**
 * Crossfade suave para cambio de pestañas (tabs) y vistas segmentadas.
 */
export const sandraTabCrossfade = trigger('sandraTabCrossfade', [
  transition(':enter', [
    style({ opacity: 0, transform: 'translateY(4px)' }),
    animate('200ms cubic-bezier(0.22, 1, 0.36, 1)', style({ opacity: 1, transform: 'translateY(0)' })),
  ]),
  transition(':leave', [
    animate('130ms cubic-bezier(0.4, 0, 1, 1)', style({ opacity: 0 })),
  ]),
]);

/**
 * Expansión/entrada sutil para tarjetas y paneles de detalle.
 */
export const sandraCardExpand = trigger('sandraCardExpand', [
  transition(':enter', [
    style({ opacity: 0, transform: 'scale(0.985) translateY(6px)' }),
    animate('220ms cubic-bezier(0.22, 1, 0.36, 1)', style({ opacity: 1, transform: 'scale(1) translateY(0)' })),
  ]),
]);

/**
 * Ejecuta una transición Shared Element nativa mediante View Transitions API
 * con degradación automática e inmediata en navegadores sin soporte.
 */
export function runSharedTransition(updateFn: () => void): void {
  const doc = typeof document !== 'undefined' ? (document as any) : null;
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (doc && typeof doc.startViewTransition === 'function' && !reducedMotion) {
    try {
      doc.startViewTransition(() => {
        updateFn();
      });
      return;
    } catch {
      // Fallback directo si el navegador rechaza la transición concurrente
    }
  }
  updateFn();
}
