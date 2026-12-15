import { Pipe, PipeTransform, SecurityContext } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { marked } from 'marked';

@Pipe({
  name: 'sandraMarkdown',
  standalone: true,
})
export class SandraMarkdownPipe implements PipeTransform {
  constructor(private readonly sanitizer: DomSanitizer) {}

  transform(value: string | null | undefined): SafeHtml | string {
    const raw = String(value || '').replace(/\r\n?/g, '\n').trim();
    if (!raw) return '';
    try {
      const parsed = marked.parse(raw, { async: false, gfm: true, breaks: true }) as string;
      const safe = this.sanitizer.sanitize(SecurityContext.HTML, parsed) || '';
      const enhanced = safe
        .replace(/<table(\s|>)/gi, '<div class="md-table-scroll"><table$1')
        .replace(/<\/table>/gi, '</table></div>');
      return this.sanitizer.bypassSecurityTrustHtml(enhanced);
    } catch {
      return raw;
    }
  }
}
