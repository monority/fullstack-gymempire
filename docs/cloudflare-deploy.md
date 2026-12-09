# Déploiement Cloudflare Workers (Static Assets) + D1

Backend gratuit, sans mise en pause et sans dépendance npm, servi par un Worker Cloudflare ([`worker/index.ts`](../worker/index.ts)) qui distribue le build statique Astro (`dist/`) via `ASSETS` et route `/api/*` vers les handlers de [`functions/api/`](../functions/api/).

## 1. Créer la base D1

```bash
npx wrangler d1 create gym-empire-db
```

Conserve le `database_id` affiché (pour le binding dans le dashboard ou pour décommenter `[[d1_databases]]` dans `wrangler.toml`).

## 2. Appliquer le schéma SQL

```bash
npx wrangler d1 execute gym-empire-db --remote --file=./db/schema.sql
```

Pour tester en local avec Wrangler :

```bash
npx wrangler d1 execute gym-empire-db --local --file=./db/schema.sql
```

## 3. Configurer le code d'invitation (optionnel)

Si tu veux restreindre les inscriptions aux personnes disposant d'un code, ajoute le secret `INVITE_CODE` dans le dashboard Cloudflare Workers (**Settings → Variables and Secrets**) ou en CLI :

```bash
npx wrangler secret put INVITE_CODE
```

Si `INVITE_CODE` n'est pas défini, l'inscription est ouverte sans code.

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
