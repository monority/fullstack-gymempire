# Déploiement Cloudflare Workers (Static Assets) + D1

Backend gratuit, sans mise en pause et sans dépendance npm, servi par un Worker Cloudflare ([`worker/index.ts`](../worker/index.ts)) qui distribue le build statique Astro (`dist/`) via `ASSETS` et route `/api/*` vers les handlers de [`functions/api/`](../functions/api/).

## 1. Créer la base D1

```bash
npx wrangler d1 create gym-empire-db
```

Conserve le `database_id` affiché (pour le binding dans le dashboard ou pour décommenter `[[d1_databases]]` dans `wrangler.toml`).

## 2. Appliquer le schéma SQL

Le fichier [`db/schema.sql`](../db/schema.sql) crée les tables `users`, `auth_sessions`, `user_snapshots` et `rate_limits` (utilisée pour le rate-limiting des endpoints d'authentification et de synchronisation).

```bash
npx wrangler d1 execute gym-empire-db --remote --file=./db/schema.sql
```

Pour tester en local avec Wrangler :

```bash
npx wrangler d1 execute gym-empire-db --local --file=./db/schema.sql
```

## 3. Configurer les variables optionnelles (`INVITE_CODE`, `MAX_USERS`)

- **`INVITE_CODE`** (secret optionnel) : si tu veux restreindre les inscriptions aux personnes disposant d'un code, ajoute le secret `INVITE_CODE` dans le dashboard Cloudflare Workers (**Settings → Variables and Secrets**) ou en CLI :

```bash
npx wrangler secret put INVITE_CODE
```

Si `INVITE_CODE` n'est pas défini, l'inscription est ouverte sans code.

- **`MAX_USERS`** (variable optionnelle, défaut `50`) : plafonne le nombre total de comptes enregistrables dans D1 afin de protéger la base contre le spam d'inscriptions (retourne `403 registration_closed` une fois la limite atteinte). Définis-la dans **Settings → Variables and Secrets** ou dans `wrangler.toml` sous `[vars]` si tu veux ajuster ce plafond.

## 4. Lier la base D1 au Worker

Dans le tableau de bord Cloudflare Workers (**Settings → Bindings → D1 database**), ajoute le binding :

- **Variable name** : `DB`
- **D1 database** : `gym-empire-db`

> Tant que `DB` n'est pas configuré, les assets statiques restent servis normalement et les routes `/api/*` répondent proprement en `503`.
> Tu peux aussi décommenter le bloc `[[d1_databases]]` dans `wrangler.toml` avec ton vrai `database_id`.

## 5. Construire et déployer (Workers Builds / CLI)

Commande de build et commande de déploiement pour Cloudflare Workers Builds :

```bash
pnpm build
npx wrangler deploy
```

Pour un aperçu local complet (front statique + Worker `/api/*` + D1 locale) :

```bash
pnpm build
npx wrangler dev
```
