/** Logique Alpine de la page de connexion / inscription. */
import type { Dictionary } from '../../i18n/types';
import { setAuth, isAuthenticated } from '../../lib/auth';
import { cloudLogin, cloudPull, cloudRegister } from '../../lib/cloud-sync';
import { loginWithDemoAccount } from '../../lib/demo-account';

export type AuthMode = 'login' | 'register';

export interface LoginAppDeps {
  labels: Dictionary['login'] &
    Record<'switchToLight' | 'switchToDark' | 'switchLocaleAria', string>;
  locale(): 'fr' | 'en';
  localizedPath(path: string): string;
  host: {
    theme(): 'dark' | 'light';
    setTheme(theme: 'dark' | 'light'): void;
    storeTheme(theme: 'dark' | 'light'): void;
    navigate(href: string): void;
    schedule(fn: () => void, ms: number): void;
    search(): string;
    hash(): string;
  };
}

export function nameFromEmail(email: string, fallback: string): string {
  const local = email.split('@')[0] ?? '';
  const out = local
    .split(/[._\-+]+/)
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase())
    .join(' ');
  return out || fallback;
}

export const isValidEmail = (email: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export function createLoginApp(deps: LoginAppDeps) {
  const { labels, host } = deps;
  const finish = (fn: () => void) => {
    fn();
    host.navigate(deps.localizedPath('/'));
  };

  return {
    mode: 'login' as AuthMode,
    name: '',
    email: '',
    password: '',
    inviteCode: '',
    error: '',
    showPassword: false,
    showSignupMessage: false,
    loading: false,
    theme: 'light' as 'dark' | 'light',
    locale: deps.locale(),
    labels,

    init() {
      this.theme = host.theme();
      if (isAuthenticated()) host.navigate(deps.localizedPath('/'));
    },
    setMode(mode: AuthMode) {
      this.mode = mode;
      this.error = '';
    },
    toggleTheme() {
      this.theme = this.theme === 'dark' ? 'light' : 'dark';
      host.setTheme(this.theme);
      try {
        host.storeTheme(this.theme);
      } catch {
        // Mode privé / quota dépassé : le thème reste appliqué en mémoire.
      }
    },
    isDark() {
      return this.theme === 'dark';
    },
    get langTarget() {
      return this.locale === 'en' ? 'FR' : 'EN';
    },
    toggleLocale() {
      const path = this.locale === 'en' ? '/login' : '/en/login';
      host.navigate(path + host.search() + host.hash());
    },

    async submit() {
      const email = this.email.trim();
      const name = this.name.trim();
      const e = labels.errors;
      const err =
        this.mode === 'register' && !name
          ? e.nameRequired
          : !email
            ? e.emailRequired
            : !isValidEmail(email)
              ? e.emailInvalid
              : !this.password
                ? e.passwordRequired
                : this.mode === 'register' && this.password.length < 8
                  ? e.passwordTooShort
                  : '';
      if (err) {
        this.error = err;
        return;
      }

      this.error = '';
      this.loading = true;
      const res =
        this.mode === 'register'
          ? await cloudRegister(email, name, this.password, this.inviteCode.trim() || undefined)
          : await cloudLogin(email, this.password);

      if (!res.ok) {
        this.loading = false;
        this.error = e[res.error as keyof typeof e] ?? e.authFailed;
        return;
      }
      if (res.mode === 'cloud') {
        setAuth(res.user.email, res.user.name);
        await cloudPull();
      } else {
        setAuth(email, name || nameFromEmail(email, labels.defaultPseudo));
      }
      host.schedule(() => host.navigate(deps.localizedPath('/')), 240);
    },

    devLogin() {
      this.error = '';
      this.loading = true;
      finish(() => setAuth('dev@muscu.app', 'Dev User'));
    },
    demoLogin() {
      this.error = '';
      this.loading = true;
      finish(() => loginWithDemoAccount());
    },
  };
}

export type LoginApp = ReturnType<typeof createLoginApp>;
