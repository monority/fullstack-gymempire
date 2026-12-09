/** Enregistrement Alpine extrait d'une page (ratchet script). */
import { singleton as uiStore } from '../../lib/ui-store';
import { registerAlpine } from '../../lib/alpine';
import { createSessionDetailApp, buildSessionDetailLabels } from './sessionDetailApp';
import { t, getLocale, localizedPath, trExercise } from '../../i18n/client';

export function registerSessionDetail(): void {
  const LABELS = t(getLocale());
  const labels = buildSessionDetailLabels(LABELS);
  labels.printHref = localizedPath('/sessions/print');
  registerAlpine('sessionDetailApp', () =>
    createSessionDetailApp({
      labels,
      search: window.location.search,
      localizedPath,
      ui: {
        notify: (message, kind) => uiStore.notify(message, kind),
        openDialog: (id) => uiStore.openDialog(id),
        closeDialog: (id) => uiStore.closeDialog(id),
        navigate: (href) => {
          window.location.href = href;
        },
        translateExercise: (name) => trExercise(name),
        copyText: async (text) => {
          if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return false;
          try {
            await navigator.clipboard.writeText(text);
            return true;
          } catch {
            return false;
          }
        },
        canNativeShare: typeof navigator !== 'undefined' && typeof navigator.share === 'function',
        nativeShare: async ({ title, text, dataUrl, filename }) => {
          if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return;
          const shareData: ShareData = { title, text };
          if (dataUrl && filename && typeof navigator.canShare === 'function') {
            try {
              const res = await fetch(dataUrl);
              const blob = await res.blob();
              const file = new File([blob], filename, { type: 'image/png' });
              if (navigator.canShare({ files: [file] })) shareData.files = [file];
            } catch {
              // Fallback to text-only share when image conversion fails.
            }
          }
          try {
            await navigator.share(shareData);
          } catch (err) {
            if (err instanceof Error && err.name === 'AbortError') return;
            throw err;
          }
        },
      },
    })
  );
}
