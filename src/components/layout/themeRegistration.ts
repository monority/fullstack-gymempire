/** Enregistrement Alpine extrait du shell (ratchet script). */
import { registerAlpine } from '../../lib/alpine';
import { createThemeApp } from './themeApp';

export function registerTheme(): void {
  registerAlpine('themeApp', () =>
    createThemeApp({
      readTheme: () =>
        document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light',
      setThemeAttr: (theme) => document.documentElement.setAttribute('data-theme', theme),
      storeTheme: (theme) => {
        try {
          window.localStorage.setItem('muscu-theme', theme);
        } catch {}
      },
      readCollapsed: () => [],
      storeCollapsed: () => {},
    })
  );
}
