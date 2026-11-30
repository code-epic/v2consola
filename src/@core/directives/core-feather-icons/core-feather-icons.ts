import { Directive, ElementRef, Input, OnChanges, SimpleChanges } from '@angular/core';

import * as Feather from 'feather-icons';

@Directive({
    selector: '[data-feather]',
    standalone: true
})
export class FeatherIconDirective implements OnChanges {
  // Private
  private _nativeElement: any;

  @Input('data-feather') name!: string;
  @Input() class!: string;
  @Input() size!: string;
  @Input() inner!: boolean;

  /**
   * Constructor
   *
   * @param {ElementRef} _elementRef
   */
  constructor(private _elementRef: ElementRef) { }

  ngOnChanges(changes: SimpleChanges) {
    // Get the native element
    this._nativeElement = this._elementRef.nativeElement;

    // SVG parameter
    this.name = changes.name ? changes.name.currentValue : this.name;
    this.size = changes.size ? changes.size.currentValue : (this.size || '14');
    this.class = changes.class ? changes.class.currentValue : (this.class || '');

    // Check if icon exists
    if (!Feather.icons[this.name]) {
      return;
    }

    // Create SVG
    const svg = Feather.icons[this.name].toSvg({
      class: this.class,
      width: this.size,
      height: this.size
    });

    // Set SVG inside the host element so Angular's DOM references (ViewContainerRef / @if / @for anchors) are never detached
    this._nativeElement.innerHTML = svg;
    this._nativeElement.style.display = 'inline-flex';
    this._nativeElement.style.alignItems = 'center';
    this._nativeElement.style.justifyContent = 'center';
    this._nativeElement.style.lineHeight = '1';
  }
}
