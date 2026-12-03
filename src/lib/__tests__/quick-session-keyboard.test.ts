// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  installQuickSessionKeyboard,
  type QuickSessionKeyboardActions,
} from '../quick-session-keyboard';

function actions(overrides: Partial<QuickSessionKeyboardActions> = {}) {
  return {
    state: 'working' as const,
    isResting: false,
    skipRest: vi.fn(),
    completeSet: vi.fn(),
    nextSet: vi.fn(),
    prevSet: vi.fn(),
    reset: vi.fn(),
    exit: vi.fn(),
    ...overrides,
  };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('quick session keyboard', () => {
  it('maps space/enter to complete, arrows to navigation', () => {
    const a = actions();
    const cleanup = installQuickSessionKeyboard(a);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));

    expect(a.completeSet).toHaveBeenCalledOnce();
    expect(a.nextSet).toHaveBeenCalledOnce();
    expect(a.prevSet).toHaveBeenCalledOnce();
    cleanup();
  });

  it('skips rest instead of completing a set while resting', () => {
    const a = actions({ isResting: true });
    const cleanup = installQuickSessionKeyboard(a);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));

    expect(a.skipRest).toHaveBeenCalledOnce();
    expect(a.completeSet).not.toHaveBeenCalled();
    cleanup();
  });

  it('ignores keys typed inside form controls', () => {
    const a = actions();
    const cleanup = installQuickSessionKeyboard(a);
    const input = document.createElement('input');
    document.body.appendChild(input);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));

    expect(a.completeSet).not.toHaveBeenCalled();
    cleanup();
  });

  it('uses Escape to reset on the completion screen', () => {
    const a = actions({ state: 'completed' });
    const cleanup = installQuickSessionKeyboard(a);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(a.reset).toHaveBeenCalledOnce();
    expect(a.exit).not.toHaveBeenCalled();
    cleanup();
  });
});
