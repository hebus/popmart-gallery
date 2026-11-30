# Pop Mart – Galerie (appli React)

Nouvelle version de l'application, en cours de migration depuis l'ancienne appli statique (`../index.html`). Même fonctionnalités, mêmes données, interface repensée **mobile first**.

- Pile : Vite, React 19, TypeScript, Tailwind v4, shadcn/ui (Base UI), GSAP, icônes lucide-animated, zustand, Supabase.
- Comportement attendu, structure du code, PWA et check-list de non-régression : [`ARCHITECTURE.md`](./ARCHITECTURE.md).
- Journal des versions : [`../CHANGELOG.md`](../CHANGELOG.md) (version courante : `APP_VERSION` dans `src/App.tsx`).

## Développer

```bash
cd app
npm ci
npm run dev        # http://localhost:5173 (catalogue servi depuis ../products.json)
npm run build      # typecheck + build -> app/dist
npm run lint
```

Le catalogue n'est pas dans `app/` : `../products.json` et `../products.js` (générés par `node list-products.mjs`, mis à jour chaque dimanche par `.github/workflows/update-catalog.yml`) sont servis en dev et copiés dans `dist/` au build.

Ajouter une icône animée : `npx shadcn@latest add "https://lucide-animated.com/r/<nom>.json"` (le fichier arrive dans `src/components/ui/`). Ajouter un composant shadcn : `npx shadcn@latest add <composant>`.

## Bascule : mettre la nouvelle appli en production

Tant que les deux étapes 2 et 3 ne sont pas faites, **rien ne change en production** : GitHub Pages continue de servir l'ancienne appli depuis la branche `main`, et le workflow `Build et publication de l'appli` ne fait que construire (intégration continue).

1. **Valider** : dérouler la check-list de [`ARCHITECTURE.md`](./ARCHITECTURE.md), en particulier sur un vrai téléphone (glisser-déposer, caméra, partages, transfert direct, installation PWA). Deux applis servies sur la même origine partagent `localStorage`, IndexedDB et le compte Supabase : les données existantes sont reprises telles quelles.
2. **Pages** : *Settings > Pages > Build and deployment > Source = GitHub Actions*.
3. **Activer la publication** : *Settings > Secrets and variables > Actions > Variables > New repository variable* : `PAGES_DEPLOY` = `true`.
4. **Publier** : *Actions > Build et publication de l'appli > Run workflow* (ou un push sur `main` touchant `app/**`). Vérifier `https://hebus.github.io/popmart-gallery/` (version en pied de page, installation PWA, `sw.js` actif). Le nouveau service worker remplace l'ancien (même URL `./sw.js`) et supprime ses caches `popmart-*` ; une visite en ligne suffit.
5. **Après quelques jours sans problème** (nettoyage, à faire explicitement) : supprimer l'ancienne appli à la racine (`index.html`, `exchange.js`, `sw.js`, `manifest.webmanifest`, `icons/`, ainsi que `scripts/make-icons.mjs` si l'on n'en veut plus), remplacer `../ARCHITECTURE.md` par `app/ARCHITECTURE.md`, mettre à jour `../README.md` et passer `APP_VERSION` à `2.0.0` avec son entrée de CHANGELOG. **Ne pas supprimer** `products.json`, `products.js`, `list-products.mjs`, `catalog-merge.mjs`, `scripts/catalog-unchanged.mjs` ni `supabase/` : l'appli et le workflow du catalogue en dépendent. Si les icônes de `app/public/icons/` doivent changer, remplacer ces fichiers (le script `make-icons.mjs` écrit à la racine : adapter son chemin de sortie avant de le réutiliser).

**Retour arrière** : *Settings > Pages > Source = Deploy from a branch* (`main`, `/ (root)`), et `PAGES_DEPLOY` = `false`. L'ancienne appli est toujours dans le dépôt tant que l'étape 5 n'a pas eu lieu.

### Pourquoi une variable `PAGES_DEPLOY` ?

Le job de publication échoue tant que la source de Pages n'est pas « GitHub Actions ». La variable évite des exécutions en échec avant la bascule, tout en gardant le build comme garde-fou sur chaque push et pull request.

### Catalogue hebdomadaire et publication

Un push fait par le `GITHUB_TOKEN` du workflow du catalogue ne déclenche pas d'autre workflow. `update-catalog.yml` lance donc explicitement `deploy-pages.yml` (`gh workflow run`) après avoir commité, pour que le nouveau catalogue soit republié (ce que faisait automatiquement Pages en mode « branche »).
