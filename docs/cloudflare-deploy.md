# Déploiement Cloudflare Pages + D1

Backend gratuit, sans mise en pause et sans dépendance npm, hébergé sur le même domaine que le site Astro (`functions/api/`).

## 1. Créer la base D1

```bash
npx wrangler d1 create gym-empire-db
```

Copie le `database_id` affiché dans `wrangler.toml`.

## 2. Appliquer le schéma SQL

```bash
npx wrangler d1 execute gym-empire-db --remote --file=./db/schema.sql
```

Pour tester en local avec Wrangler :

```bash
npx wrangler d1 execute gym-empire-db --local --file=./db/schema.sql
```

## 3. Configurer le code d'invitation (optionnel)

Si tu veux restreindre les inscriptions aux personnes disposant d'un code, ajoute le secret `INVITE_CODE` dans Cloudflare Pages (**Settings → Environment variables**) ou en CLI :

```bash
npx wrangler pages secret put INVITE_CODE --project-name gym-empire
```

Si `INVITE_CODE` n'est pas défini, l'inscription est ouverte sans code.

## 4. Lier la base D1 au projet Pages

Dans le tableau de bord Cloudflare Pages (**Settings → Functions → D1 database bindings**), ajoute le binding :

- **Variable name** : `DB`
- **D1 database** : `gym-empire-db`

## 5. Construire et déployer

```bash
pnpm build
npx wrangler pages deploy dist
```

Pour un aperçu local complet (front + API + D1 locale) :

```bash
pnpm build
npx wrangler pages dev dist --d1 DB=gym-empire-db
```
