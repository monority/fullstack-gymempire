import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  setAuth: vi.fn(),
  isAuthenticated: vi.fn(),
  loginWithDemoAccount: vi.fn(),
  cloudLogin: vi.fn(),
  cloudRegister: vi.fn(),
  cloudPull: vi.fn(),
}));
vi.mock('../../../lib/auth', () => ({
  setAuth: mocks.setAuth,
  isAuthenticated: mocks.isAuthenticated,
}));
vi.mock('../../../lib/demo-account', () => ({
  loginWithDemoAccount: mocks.loginWithDemoAccount,
}));
vi.mock('../../../lib/cloud-sync', () => ({
  cloudLogin: mocks.cloudLogin,
  cloudRegister: mocks.cloudRegister,
  cloudPull: mocks.cloudPull,
}));

import { createLoginApp, isValidEmail, nameFromEmail, type LoginAppDeps } from '../loginApp';

const labels = {
  defaultPseudo: 'Athlète',
  submit: 'Connexion',
  loading: 'Connexion…',
  registerSubmit: 'Créer mon compte',
  showPassword: 'Afficher',
  hidePassword: 'Masquer',
  signupMessage: 'Bienvenue',
  switchToLight: 'Mode clair',
  switchToDark: 'Mode sombre',
  switchLocaleAria: 'Changer de langue',
  errors: {
    nameRequired: 'Nom requis',
    emailRequired: 'Email requis',
    emailInvalid: 'Email invalide',
    passwordRequired: 'Mot de passe requis',
    passwordTooShort: '8 caractères min',
    invalid_credentials: 'Identifiants invalides',
    email_taken: 'Email déjà utilisé',
    invalid_invite_code: 'Code invalide',
    authFailed: 'Échec',
  },
} as unknown as LoginAppDeps['labels'];

function create(locale: 'fr' | 'en' = 'fr') {
  const navigated: string[] = [];
  const scheduled: Array<{ fn: () => void; ms: number }> = [];
  const stored: string[] = [];
  const app = createLoginApp({
    labels,
    locale: () => locale,
    localizedPath: (p) => p,
    host: {
      theme: () => 'light',
      setTheme: vi.fn(),
      storeTheme: (theme) => stored.push(theme),
      navigate: (href) => navigated.push(href),
      schedule: (fn, ms) => scheduled.push({ fn, ms }),
      search: () => '?from=test',
      hash: () => '#top',
    },
  });
  return { app, navigated, scheduled, stored };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.isAuthenticated.mockReturnValue(false);
  mocks.cloudLogin.mockResolvedValue({ ok: true, mode: 'local' });
  mocks.cloudRegister.mockResolvedValue({ ok: true, mode: 'local' });
  mocks.cloudPull.mockResolvedValue(false);
});

describe('login pure helpers', () => {
  it('derives a pseudo from the email', () => {
    expect(nameFromEmail('jean.dupont@example.com', 'Athlète')).toBe('Jean Dupont');
    expect(nameFromEmail('', 'Athlète')).toBe('Athlète');
  });

  it('validates email shape', () => {
    expect(isValidEmail('a@b.com')).toBe(true);
    expect(isValidEmail('nope')).toBe(false);
  });
});

describe('createLoginApp', () => {
  it('redirects when already authenticated', () => {
    mocks.isAuthenticated.mockReturnValue(true);
    const { app, navigated } = create();
    app.init();
    expect(navigated).toEqual(['/']);
  });

  it('validates fields in order without calling auth', async () => {
    const { app } = create();
    await app.submit();
    expect(app.error).toBe('Email requis');
    app.email = 'nope';
    await app.submit();
    expect(app.error).toBe('Email invalide');
    app.email = 'a@b.com';
    await app.submit();
    expect(app.error).toBe('Mot de passe requis');
    expect(mocks.setAuth).not.toHaveBeenCalled();
  });

  it('falls back to local auth when cloud returns local mode', async () => {
    const { app, scheduled } = create();
    app.email = 'jean.dupont@example.com';
    app.password = 'secret';
    await app.submit();
    expect(mocks.setAuth).toHaveBeenCalledWith('jean.dupont@example.com', 'Jean Dupont');
    expect(mocks.cloudPull).not.toHaveBeenCalled();
    expect(app.loading).toBe(true);
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0].ms).toBe(240);
  });

  it('authenticates via cloud and pulls remote data', async () => {
    mocks.cloudLogin.mockResolvedValue({
      ok: true,
      mode: 'cloud',
      user: { id: 'u1', email: 'jean@example.com', name: 'Jean' },
    });
    const { app, scheduled } = create();
    app.email = 'jean@example.com';
    app.password = 'secret123';
    await app.submit();
    expect(mocks.setAuth).toHaveBeenCalledWith('jean@example.com', 'Jean');
    expect(mocks.cloudPull).toHaveBeenCalledOnce();
    expect(scheduled).toHaveLength(1);
  });

  it('supports register mode validation, errors, and registration', async () => {
    const { app } = create();
    app.error = 'stale';
    app.setMode('register');
    expect(app.error).toBe('');

    await app.submit();
    expect(app.error).toBe('Nom requis');

    app.name = 'Alex';
    app.email = 'alex@example.com';
    app.password = 'short';
    await app.submit();
    expect(app.error).toBe('8 caractères min');

    app.password = 'longenough123';
    app.inviteCode = 'SECRET';
    mocks.cloudRegister.mockResolvedValue({ ok: false, error: 'invalid_invite_code' });
    await app.submit();
    expect(app.loading).toBe(false);
    expect(app.error).toBe('Code invalide');
  });

  it('toggles theme and persists it through the host', () => {
    const { app, stored } = create();
    app.init();
    expect(app.isDark()).toBe(false);
    app.toggleTheme();
    expect(app.isDark()).toBe(true);
    expect(stored).toEqual(['dark']);
  });

  it('toggles locale while preserving query and hash', () => {
    const fr = create('fr');
    fr.app.toggleLocale();
    expect(fr.navigated).toEqual(['/en/login?from=test#top']);
    expect(fr.app.langTarget).toBe('EN');
    const en = create('en');
    en.app.toggleLocale();
    expect(en.navigated).toEqual(['/login?from=test#top']);
    expect(en.app.langTarget).toBe('FR');
  });

  it('supports the dev login shortcut', () => {
    const { app, navigated } = create();
    app.devLogin();
    expect(mocks.setAuth).toHaveBeenCalledWith('dev@muscu.app', 'Dev User');
    expect(navigated).toEqual(['/']);
  });

  it('seeds the demo profile and navigates to the dashboard', () => {
    const { app, navigated } = create();
    app.demoLogin();
    expect(mocks.loginWithDemoAccount).toHaveBeenCalledOnce();
    expect(app.loading).toBe(true);
    expect(navigated).toEqual(['/']);
  });

  it('keeps working when storeTheme throws in private mode', () => {
    const app = createLoginApp({
      labels,
      locale: () => 'fr',
      localizedPath: (p) => p,
      host: {
        theme: () => 'light',
        setTheme: vi.fn(),
        storeTheme: () => {
          throw new Error('QuotaExceededError');
        },
        navigate: vi.fn(),
        schedule: vi.fn(),
        search: () => '',
        hash: () => '',
      },
    });
    app.init();
    expect(() => app.toggleTheme()).not.toThrow();
    expect(app.isDark()).toBe(true);
  });
});
