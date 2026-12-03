// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { hostBackgroundValue } from '../timer-pip';

afterEach(() => {
  document.documentElement.removeAttribute('style');
});

describe('timer Picture-in-Picture helpers', () => {
  it('reads the active background token', () => {
    document.documentElement.style.setProperty('--color-bg', 'hsl(220 8% 11%)');
    expect(hostBackgroundValue(document)).toBe('hsl(220 8% 11%)');
  });

  it('falls back when the token is missing', () => {
    expect(hostBackgroundValue(document, '#000000')).toBe('#000000');
  });
});
