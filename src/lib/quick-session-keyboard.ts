/**
 * Keyboard handling for the quick session screen.
 *
 * Extracted from the Alpine factory so the key map is testable without a
 * full DOM tree. The returned function removes the listener.
 */

export type QuickSessionScreen = 'selecting' | 'working' | 'completed';

export interface QuickSessionKeyboardActions {
  readonly state: QuickSessionScreen;
  readonly isResting: boolean;
  skipRest(): void;
  completeSet(): void;
  nextSet(): void;
  prevSet(): void;
  reset(): void;
  exit(): void;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export function installQuickSessionKeyboard(
  actions: QuickSessionKeyboardActions,
  target: Window = window
): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (isTypingTarget(e.target)) return;

    if (actions.state === 'working') {
      if (actions.isResting && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault();
        actions.skipRest();
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        actions.completeSet();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        actions.nextSet();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        actions.prevSet();
      }
      return;
    }

    if ((actions.state === 'selecting' || actions.state === 'completed') && e.key === 'Escape') {
      if (actions.state === 'completed') actions.reset();
      else actions.exit();
    }
  };

  target.addEventListener('keydown', onKeyDown);
  return () => target.removeEventListener('keydown', onKeyDown);
}
