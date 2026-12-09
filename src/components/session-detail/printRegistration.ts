/** Enregistrement Alpine extrait d'une page (ratchet script). */
import { registerAlpine } from '../../lib/alpine';
import { registerI18nStore } from '../../lib/i18n-store';
import { createPrintSheetApp } from './printSheetApp';
import { getAuth } from '../../lib/auth';
import { t, getLocale, localizedPath } from '../../i18n/client';

export function registerPrintSheet(): void {
  registerI18nStore();
  const LABELS = t(getLocale());

  if (!getAuth()) {
    window.location.replace(localizedPath('/login'));
  }

  const sheet = window as Window & { __SHEET_PRINTED__?: boolean };
  registerAlpine('printSheetApp', () =>
    createPrintSheetApp({
      search: window.location.search,
      labels: {
        common: LABELS.common,
        detail: LABELS.detail,
        locale: getLocale,
        backHref: localizedPath('/sessions'),
      },
      ui: {
        alreadyPrinted: () => Boolean(sheet.__SHEET_PRINTED__),
        markPrinted: () => {
          sheet.__SHEET_PRINTED__ = true;
        },
        print: () => window.print(),
        schedule: (fn, ms) => window.setTimeout(fn, ms),
      },
    })
  );
}
