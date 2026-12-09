import { getAlpine, registerAlpine } from '../../lib/alpine';
import { t, getLocale, localizedPath, trExercise, trMuscle, dateLocale } from '../../i18n/client';
import { getExercises } from '../../lib/storage/exercises';
import { getSessions } from '../../lib/storage/sessions';
import { normalize } from '../../lib/text';
import type { Exercise, Session } from '../../lib/storage/types';

declare global {
  interface Window {
    quickSearch?: { open: () => void; close: () => void };
  }
}

type QKind = 'page' | 'exercise' | 'session';
interface QItem {
  index: number;
  key: string;
  kind: QKind;
  label: string;
  sub?: string;
  href: string;
}
interface QGroup {
  id: string;
  title: string;
  items: QItem[];
}

const matches = (label: string, q: string): boolean => normalize(label).includes(q);

/** Prefix hits rank above substring hits (0 < 1). */
const rankScore = (name: string, q: string): number => (normalize(name).startsWith(q) ? 0 : 1);

export function createCommandMenu() {
  const L = t(getLocale());
  const locale = getLocale();
  const base = (p: string) => localizedPath(p, getLocale());

  // Static page catalogue (labels localized at init).
  const pages: QItem[] = [
    { index: 0, key: 'page:/', kind: 'page', label: L.nav.dashboard, href: base('/') },
    {
      index: 0,
      key: 'page:/sessions/quick',
      kind: 'page',
      label: L.nav.rapide,
      href: base('/sessions/quick'),
    },
    {
      index: 0,
      key: 'page:/sessions/create',
      kind: 'page',
      label: L.nav.creer,
      href: base('/sessions/create'),
    },
    {
      index: 0,
      key: 'page:/exercises',
      kind: 'page',
      label: L.nav.exercices,
      href: base('/exercises'),
    },
    {
      index: 0,
      key: 'page:/progression',
      kind: 'page',
      label: L.nav.progression,
      href: base('/progression'),
    },
    {
      index: 0,
      key: 'page:/progression/poids',
      kind: 'page',
      label: L.nav.poidsMesures,
      href: base('/progression/poids'),
    },
    {
      index: 0,
      key: 'page:/progression/records',
      kind: 'page',
      label: L.nav.records,
      href: base('/progression/records'),
    },
    {
      index: 0,
      key: 'page:/progression/stats',
      kind: 'page',
      label: L.nav.statistiques,
      href: base('/progression/stats'),
    },
    {
      index: 0,
      key: 'page:/calculator',
      kind: 'page',
      label: L.nav.calculateur,
      href: base('/calculator'),
    },
    {
      index: 0,
      key: 'page:/calendar',
      kind: 'page',
      label: L.nav.calendrier,
      href: base('/calendar'),
    },
    {
      index: 0,
      key: 'page:/sessions',
      kind: 'page',
      label: L.nav.seances,
      href: base('/sessions'),
    },
    { index: 0, key: 'page:/timer', kind: 'page', label: L.nav.timer, href: base('/timer') },
    {
      index: 0,
      key: 'page:/settings',
      kind: 'page',
      label: L.nav.settings,
      href: base('/settings'),
    },
  ];

  const formatDate = (iso: string): string => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString(dateLocale(locale));
  };

  return {
    keyword: '',
    highlight: 0,
    placeholder: L.command.placeholder,
    emptyTitle: L.command.noResults,
    emptyHint: L.command.noResultsHint,
    hintOpen: L.command.hintOpen,
    hintNav: L.command.hintNav,
    hintSelect: L.command.hintSelect,
    hintClose: L.command.hintClose,
    exercises: [] as Exercise[],
    sessions: [] as Session[],

    init() {
      // Loaded once when the component boots, then filtered reactively.
      this.exercises = getExercises();
      this.sessions = getSessions();
    },

    get query(): string {
      return normalize(this.keyword);
    },

    get flatItems(): QItem[] {
      return this.groups.reduce((acc: QItem[], g) => acc.concat(g.items), []);
    },

    get noResults(): boolean {
      return this.query.length > 0 && this.flatItems.length === 0;
    },

    get groups(): QGroup[] {
      const q = this.query;
      const result: QGroup[] = [];

      // 1. Pages (shown unfiltered when the query is empty)
      const pageHits = q ? pages.filter((p) => matches(p.label, q)) : pages;
      if (pageHits.length) {
        result.push({ id: 'pages', title: L.command.pages, items: pageHits });
      }

      //    (so the EN locale can find "bench press"), and the muscle
      //    group. When the query matches a muscle (fr key or en
      //    translation via trMuscle), the exercises of that muscle are
      //    prefix-rank-boosted; an exact muscle query ("Pectoraux" /
      //    "chest") turns the group header into that muscle's name.
      if (q) {
        const muscleKeys = this.exercises
          .map((e) => e.muscle)
          .filter((m, i, arr) => arr.indexOf(m) === i);
        const muscleHits = new Set(
          muscleKeys.filter((m) => matches(m, q) || matches(trMuscle(m), q))
        );
        const exactMuscle = muscleHits.size === 1 ? [...muscleHits][0] : null;

        const exo = this.exercises
          .map((e) => ({ e, tr: trExercise(e.name) }))
          .filter(({ e, tr }) => matches(e.name, q) || matches(tr, q) || muscleHits.has(e.muscle))
          .sort((a, b) => {
            const score = (item: { e: Exercise; tr: string }): number =>
              (muscleHits.has(item.e.muscle) ? 0 : 1) * 2 +
              Math.min(rankScore(item.e.name, q), rankScore(item.tr, q));
            return score(a) - score(b);
          })
          .slice(0, 8)
          .map(({ e, tr }) => ({
            index: 0,
            key: `exo:${e.id}`,
            kind: 'exercise' as const,
            label: tr,
            sub: trMuscle(e.muscle),
            href: base(`/exercises/history?id=${encodeURIComponent(e.id)}`),
          }));
        if (exo.length) {
          result.push({
            id: 'exercises',
            // Exact muscle query ("Pectoraux" / "chest") becomes the
            // group header; substring hits only get the rank boost.
            title:
              exactMuscle !== null &&
              (normalize(exactMuscle) === q || normalize(trMuscle(exactMuscle)) === q)
                ? trMuscle(exactMuscle)
                : L.command.exercises,
            items: exo,
          });
        }
      }

      if (q) {
        const sess = this.sessions
          .filter((s) => matches(s.name, q))
          .sort((a, b) => rankScore(a.name, q) - rankScore(b.name, q))
          .slice(0, 8)
          .map((s) => ({
            index: 0,
            key: `ses:${s.id}`,
            kind: 'session' as const,
            label: s.name,
            sub: formatDate(s.date),
            href: base(`/sessions/detail?id=${encodeURIComponent(s.id)}`),
          }));
        if (sess.length) {
          result.push({ id: 'sessions', title: L.command.sessions, items: sess });
        }
      }

      // Assign a flat index so keyboard navigation spans all groups.
      let i = 0;
      for (const g of result) {
        for (const it of g.items) it.index = i++;
      }
      return result;
    },

    move(dir: number) {
      const n = this.flatItems.length;
      if (!n) return;
      this.highlight = (this.highlight + dir + n) % n;
      const alpine = this as unknown as AlpineMagicThis;
      alpine.$nextTick(() => {
        const el = alpine.$el.querySelector(`[data-qsi="${this.highlight}"]`);
        if (el) el.scrollIntoView({ block: 'nearest' });
      });
    },

    selectCurrent() {
      const items = this.flatItems;
      if (!items.length) return;
      this.selectItem(items[this.highlight] ?? items[0]);
    },

    selectItem(item: QItem) {
      window.location.href = item.href;
    },

    reset() {
      this.keyword = '';
      this.highlight = 0;
    },
  };
}
export function registerQuickSearch(): void {
  registerAlpine('commandMenu', () => createCommandMenu());

  let qsGlobalBound = false;

  function resetCmdState(dlg: HTMLDialogElement): void {
    const a = getAlpine();
    if (!a || typeof a.$data !== 'function') return;
    try {
      const data = a.$data(dlg) as { reset?: () => void } | undefined;
      data?.reset?.();
    } catch {}
  }

  function openCmd(): void {
    const dlg = document.getElementById('quick-search-dialog') as HTMLDialogElement | null;
    if (!dlg || dlg.tagName !== 'DIALOG') return;
    resetCmdState(dlg);
    if (!dlg.open) dlg.showModal();
    const input = dlg.querySelector<HTMLInputElement>('input[type="search"]');
    if (input) requestAnimationFrame(() => input.focus());
  }

  function bindTriggers(): void {
    document.querySelectorAll<HTMLElement>('[data-quick-search-trigger]').forEach((el) => {
      if (el.dataset.qsBound === 'true') return;
      el.dataset.qsBound = 'true';
      el.addEventListener('click', (e) => {
        e.preventDefault();
        openCmd();
      });
    });
  }

  function bindBackdrop(): void {
    const dlg = document.getElementById('quick-search-dialog') as HTMLDialogElement | null;
    if (!dlg || dlg.dataset.qsBackdropBound === 'true') return;
    dlg.dataset.qsBackdropBound = 'true';
    // when it hits the backdrop, same technique as Dialog.astro).
    dlg.addEventListener('click', (e) => {
      if (e.target !== dlg) return;
      const rect = dlg.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      if (!inside) dlg.close();
    });
  }

  function bindGlobalShortcuts(): void {
    if (qsGlobalBound) return;
    qsGlobalBound = true;

    document.addEventListener('gym:open-search', openCmd);

    // "/" opens (unless typing), Ctrl/Cmd+K always opens.
    document.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement | null;
      const typing =
        !!target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCmd();
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && !typing) {
        e.preventDefault();
        openCmd();
      }
    });
  }

  function bindQuickSearch(): void {
    // Les triggers et le <dialog> sont recréés à chaque navigation ClientRouter :
    // on les relie à chaque passage, tout en gardant les listeners document uniques.
    bindTriggers();
    bindBackdrop();
    bindGlobalShortcuts();
  }

  window.quickSearch = {
    open: openCmd,
    close: () => {
      const dlg = document.getElementById('quick-search-dialog') as HTMLDialogElement | null;
      if (dlg?.open) dlg.close();
    },
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindQuickSearch);
  } else {
    bindQuickSearch();
  }
  document.addEventListener('astro:page-load', bindQuickSearch);
}
