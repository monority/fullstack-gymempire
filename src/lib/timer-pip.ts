/**
 * Helpers for the Picture-in-Picture timer document.
 *
 * A `documentPictureInPicture` window is an about:blank document: it receives
 * no stylesheet from the host. These helpers copy the host CSS and resolve
 * the active background token so the widget renders with the same theme.
 */

export function copyHostStyles(source: Document, target: Document): void {
  for (const sheet of Array.from(source.styleSheets)) {
    try {
      const rules = Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .join('\n');
      if (!rules) continue;
      const style = target.createElement('style');
      style.textContent = rules;
      target.head.appendChild(style);
    } catch {
      // Cross-origin stylesheet: its rules are not exposed. Ignore it.
    }
  }
}

export function hostBackgroundValue(source: Document, fallback = '#0d0d0d'): string {
  return getComputedStyle(source.documentElement).getPropertyValue('--color-bg').trim() || fallback;
}
