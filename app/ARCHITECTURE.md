# Architecture et comportement attendu (appli React)

Document de référence de la **nouvelle** application (dossier `app/`). Il remplace `../ARCHITECTURE.md` (ancienne appli, sans build) à la bascule. Les comportements fonctionnels y sont repris à l'identique ; ce document décrit ce qui change (pile technique, structure, interface mobile) et renvoie à l'ancien pour le détail des formats.

> État : version `2.0.0`, jalons 1 à 3 écrits et publiés. Le typecheck, le lint et le build passent ; la check-list ci-dessous n'a **pas** été déroulée sur un vrai téléphone. Voir « État de validation ».

## Pile technique

- Vite 8, React 19, TypeScript, Tailwind CSS v4.
- **shadcn/ui** en style `base-nova`, composants basés sur **Base UI** (`@base-ui/react`) : `dialog`, `alert-dialog`, `sheet`, `button` (dans `src/components/ui/`).
- **GSAP + Flip** pour les animations (`src/lib/fx.ts`). Pas de `@gsap/react` : les effets sont déclenchés depuis les composants.
- **lucide-animated** pour les icônes animées (`src/components/ui/{search,bell,user,heart,plus,check,x,arrow-left,maximize,send,delete,folder-open}.tsx`, installées par `npx shadcn@latest add "https://lucide-animated.com/r/<nom>.json"`). Elles utilisent `motion` ; elles s'animent au survol et, au toucher, par `ref.startAnimation()` (onglets Wishlist et Échanges, cloche). Pas d'équivalent animé pour partager, scanner, appareil photo, dossier+, etc. : `lucide-react`.
- **zustand** pour l'état, `@supabase/supabase-js`, `qrcode-generator`, `jsqr` et `@zxing/library` (chargés à la demande dans le scanner), polices `@fontsource-variable` (DM Sans, Bricolage Grotesque). **Aucun CDN** : tout est dans le build.
- `cn()` = `clsx` + `tailwind-merge` (`src/lib/utils.ts`).

## Mobile first (règle non négociable)

- Le CSS de base cible **360 à 390 px** ; les préfixes `sm:` (≥ 640 px) ne font qu'enrichir (grille `auto-fill`, fenêtres centrées).
- **Aucun scroll horizontal** à 360 px dans aucune vue. Grilles à **2 colonnes** avec `minmax(0, …)`. `overflow-wrap:anywhere` sur `body`. Cibles tactiles **≥ 44 px** (`size-11`), champ de recherche en 16 px (pas de zoom iOS), `env(safe-area-inset-*)` et `dvh`.
- **Navigation basse** (`nav` fixe, zone du pouce) : Catalogue, Collection (compteur), Wishlist (compteur), Échanges. Ce n'est plus la pastille d'en-tête de l'ancienne appli. L'onglet actif a une pastille de fond ; partout où l'ancien document dit « onglet Collection », lire ce bouton.
- **En-tête sticky** compact : titre, profil et cloche (si Supabase est configuré), recherche + bouton Scanner (`#scanBtn`, visible partout).
- **Fenêtres = feuilles ancrées en bas** (`BottomSheet`, shadcn `Sheet` côté bas, défilantes, `max-h-92dvh`), centrées dès 640 px. Une seule à la fois, pilotée par `useUi().sheet`.
- Aucune interaction ne dépend du survol. Couleurs : palette crème / encre de l'ancienne appli, mode sombre via `prefers-color-scheme` (variables shadcn redéfinies dans `src/index.css`).
- Placement des boutons d'image (cohérent entre vues) : **+ / ✓ en bas à droite** (catalogue, détail, wishlist), **× en haut à droite** (collection, wishlist, dossier), cœur en haut à gauche (détail), pastille de sélection en haut à gauche (collection). Le sélecteur `− ×n +` de la collection occupe toute la largeur de la carte.

## Structure

```
app/
  index.html, vite.config.ts      plugins `catalog` (sert/copie products.json) et `pwa` (génère sw.js)
  public/                          manifest.webmanifest, icons/
  src/
    main.tsx, App.tsx              composition, en-tête, navigation, enregistrement du service worker
    sw.template.js                 modèle du service worker (voir PWA)
    lib/                           logique sans UI (testable)
      catalog.ts                   chargement et index du catalogue (fetch ./products.json), recherche
      store.ts                     collection, dossiers, wishlist (zustand + localStorage)
      ui.ts                        vue, détail, recherche, fenêtre ouverte, sélection (zustand)
      photos.ts                    IndexedDB des photos perso, processPhoto (1024 px, sans EXIF)
      backup.ts                    sauvegarde par fichier : build / parse (validation) / apply
      share.ts                     #c= et #w= (v1), conteneur binaire v2, AES-GCM (#s=)
      importer.ts                  point d'entrée unique des liens (#c #w #s #t #p), code-barres
      exchange.ts                  Supabase : profils, annonces, intérêts, notifications, partages, session, canal Realtime
      exstore.ts                   profil, mes annonces, compteur de non-lus, réconciliation annonce/quantité
      p2p.ts                       transfert direct WebRTC (signalisation chiffrée)
      folders.ts, useDnd.ts, fx.ts, utils.ts
    components/                    AddButton, BottomSheet, ConfirmDialog, InstallBanner, ProductImage, Zoom, ui/ (shadcn + icônes)
    views/                         CatalogView, DetailView, CollectionView, WishlistView, ExchangeView
    sheets/                        une fenêtre par parcours (Figure, Backup, Share, Scanner, Folder, Exchange, Direct) + Sheets.tsx (aiguillage)
```

Règles de structure : la logique métier et le réseau vivent dans `lib/` ; les vues ne parlent à Supabase que via `lib/exchange.ts` ; une nouvelle fenêtre = un nouveau cas dans le type `Sheet` (`lib/ui.ts`) et dans `sheets/Sheets.tsx`. La logique ne dépend jamais d'une animation.

## Données et compatibilité

Les formats sont **identiques** à l'ancienne appli : mêmes clés `localStorage` (`popmart-collection`, `popmart-folders`, `popmart-wishlist`, `popmart-install-dismissed`), même base IndexedDB (`popmart`, store `photos`), mêmes formats de sauvegarde v1, de lien `#c= #w= #s= #t= #p=` et de conteneur de partage v2. Une collection existante est donc reprise telle quelle, et les deux applis peuvent échanger des liens. Détail des formats, plafonds et règles de sécurité : `../ARCHITECTURE.md` (sections Modèle de données, Partage, Transfert direct, Échanges, Sauvegarde, Partage chiffré), inchangées.

- **Catalogue** : `products.json` et `products.js` restent **à la racine du dépôt**, générés par `node list-products.mjs` (workflow hebdomadaire `update-catalog.yml`). Le plugin Vite `catalog` les sert en dev et les copie dans `dist/` (`products.json`, `catalog-meta.json` extrait de `products.js`). L'appli charge `./products.json` et `./catalog-meta.json` par `fetch`. Ne pas les éditer à la main.
- **Version** : `APP_VERSION` en tête de `src/App.tsx` + date et nombre de produits du catalogue, affichés en pied de page (`#ver`). À chaque livraison : incrémenter `APP_VERSION` et ajouter une entrée à `../CHANGELOG.md`.
- **Supabase** : `SUPABASE_URL` et la clé « publishable » sont en tête de `src/lib/exchange.ts` (publiques par conception ; jamais la clé `service_role`). Le SQL est dans `../supabase/` (inchangé : `schema.sql`, `custom-listings.sql`, `shares.sql`, `cleanup.sql` et leurs tests). Toujours `textContent`/JSX pour les données d'autrui (pseudos, notes, contacts) ; le seul `dangerouslySetInnerHTML` est le SVG du QR, généré localement.
- `BASE_URL` des liens de partage : `src/lib/share.ts` (`https://hebus.github.io/popmart-gallery/`), à changer si l'hébergement change.

## Écrans (différences avec l'ancienne appli)

Parcours inchangés (catalogue, détail, collection avec quantités, dossiers à un niveau, figurines perso, wishlist, échanges, partages, scanner, sauvegarde, transfert direct, profil, notifications). Points propres à la version React :

- **Détail** : clic sur l'image ou sur le bouton + ajoute/retire l'image (animation : l'image s'envole vers l'onglet Collection) ; cœur masqué si l'image est possédée ; ⤢ agrandit. « Retour » restaure recherche et position de scroll ; modifier la recherche quitte le détail.
- **Collection** : barre d'outils d'icônes 44 px (Partager, Ajouter, Transfert direct, Sauvegarde, Nouveau dossier [masqué dans un dossier], Sélectionner, Vider). Dossier ouvert : barre « Retour à la collection » (aussi cible de dépôt pour remettre à la racine), Renommer, Supprimer le dossier. Barre de sélection fixe au-dessus de la navigation.
- **Glisser-déposer** (`useDnd.ts`) : événements `pointer*`, souris dès 6 px, tactile par appui long de 450 ms (entre en sélection), `touchmove` non passif après l'appui long, défilement automatique près des bords, clic fantôme supprimé. Les contrôles internes (`data-nodrag`) ne lancent pas de glisser.
- **Scanner** : `BarcodeDetector` natif seulement si `getSupportedFormats()` contient les formats utiles, sinon jsQR (QR) et ZXing (codes-barres), en alternance une image sur deux ; champ « saisissez un code ou collez le lien » toujours présent ; le flux caméra est arrêté à la fermeture de la fenêtre. Le scanner sert aussi à recevoir un partage, un profil ou un transfert direct.
- **Annonces** : règle inchangée (qty proposée ≤ qty possédée) ; `exstore.ts` s'abonne au store de la collection et réduit ou supprime l'annonce quand la quantité baisse ou l'image est retirée.
- **Transfert de profil** (`ProfileTransferSheet` / `ImportProfileSheet`) : QR/lien `#t=<id>.<clé>` valable 5 min. Contenu : la **session Supabase** (donc pseudo, contact, annonces, intérêts et notifications, rattachés au compte) **et** la collection (quantités, dossiers), la wishlist et les figurines perso avec photos, au format de la sauvegarde v1 dans le conteneur chiffré v2 (`buildTiered` : photos recompressées au premier niveau qui tient sous le plafond de 6 Mo, 4 Ko réservés aux jetons) avec une clé `profile: { t:'profile', exp, access_token, refresh_token }`. Trop gros même au niveau le plus léger : le profil part sans les figurines perso (message ; le transfert direct les emporte). Les jetons sont rafraîchis au dernier moment (l'échéance de 5 min part de là). Réception : confirmation si cet appareil a déjà un profil, `importSession`, rechargement des annonces, puis la collection reçue passe par `AskBackupSheet` (direct si vide, sinon Fusionner / Remplacer) et se termine par le message « Profil récupéré ». `reconcileGuard` suspend la réconciliation annonce/quantité pendant cet import. Les anciens transferts (objet `{t:'profile',…}` seul) restent acceptés. Transfert, pas copie : l'ancien appareil perd sa session mais garde sa collection locale.
- **Hors-ligne** : bandeau « Hors ligne » ; Échanges affiche « Connexion indisponible » sans erreur.

## PWA et hors-ligne

- `public/manifest.webmanifest` (chemins relatifs, `start_url`/`scope` `./`), icônes `public/icons/`.
- **Service worker** : `src/sw.template.js`, instancié au build par le plugin `pwa` (`vite.config.ts`) en `dist/sw.js` avec la liste exacte des fichiers hachés à précacher et une version propre au build ; l'activation supprime les anciens caches `popmart-*`. Plus de liste `CDN` à maintenir (aucun CDN).
- **Stratégie** : même origine = **réseau d'abord** (`cache: 'no-cache'`), copie en cache hors-ligne ou si le réseau dépasse 4 s. **Jamais interceptés** : requêtes non GET, API Supabase, images du catalogue (`prod-server-r2.popmart.com`, sans CORS), autres origines. Les images déjà vues restent souvent disponibles hors-ligne grâce au cache HTTP du navigateur.
- **Enregistrement** : `main.tsx`, en production seulement, en HTTPS ou `localhost`, après `load`, erreurs ignorées.
- **Invitation à installer** (`InstallBanner`) : mobile uniquement (`pointer: coarse`), jamais si déjà installée ; Android/Chrome via `beforeinstallprompt` (≈ 3 s), iOS/Safari par instructions ; refus mémorisé 14 jours.
- Tous les chemins sont **relatifs** (`base: './'`) : GitHub Pages sert l'appli sous `/popmart-gallery/`. Ne jamais écrire de chemin absolu `/…`.

## Animations (GSAP)

Tout passe par `fx` (`src/lib/fx.ts`) : cascade des cartes, glissement du détail (aller/retour), rebond et onde du bouton + / ✓, envol vers l'onglet Collection, suppression d'une carte avec réorganisation de la grille (Flip). Avec `prefers-reduced-motion`, `fx` ne fait rien et tous les parcours restent identiques.

## Langues (i18n)

Français (source) et anglais, sans bibliothèque : `src/i18n/`.
- `fr.ts` : dictionnaire plat, clés `zone.nom` (`nav.catalog`, `col.clear.title`…). `en.ts` est typé `Dict = Record<keyof typeof fr, string>` : ajouter une clé en français sans la traduire **fait échouer `tsc`**.
- `index.ts` : store Zustand `useLang` (persisté dans `popmart-lang`, défaut = langue du navigateur sinon `fr`), `useT()` pour les composants (rerendu au changement de langue), `t()` pour le code hors composant (libs, notices, callbacks asynchrones), `fmtDate` / `fmtNumber` (Intl selon la langue), `useHtmlLang()` (`<html lang>`).
- Variables : `t('clé', { name })` remplace `{name}`. Pluriels : définir `clé_one` et `clé_other`, appeler `t('clé', { n })` (règle `Intl.PluralRules` de la langue).
- Règles : jamais de texte en dur dans un composant ni de test sur un libellé traduit (utiliser des champs de données) ; un `Error` levé dans `lib/` porte déjà un message traduit (`t()` au moment du `throw`).
- Ajouter une langue : un fichier `xx.ts` typé `Dict`, une entrée dans `LANGS` et `DICTS` (`index.ts`).
- Hors périmètre : noms de produits du catalogue, pseudos, messages et noms de figurines des utilisateurs, `index.html` et `manifest.webmanifest` (titre, description).

## Build, développement, déploiement

```
cd app
npm ci
npm run dev        # http://localhost:5173
npm run build      # tsc -b + vite build -> app/dist
npm run lint       # oxlint (des avertissements react/* subsistent, sans erreur)
```

- **CI/CD** : `.github/workflows/deploy-pages.yml` construit l'appli à chaque push sur `main` touchant `app/**` ou le catalogue (et sur les pull requests : typecheck, build, lint). La **publication** (job `deploy`) a lieu à chaque push sur `main` et à chaque lancement manuel, jamais sur une pull request ; elle suppose *Settings > Pages > Source = GitHub Actions* (voir `README.md`, « Bascule »).
- `.github/workflows/update-catalog.yml` met à jour le catalogue chaque dimanche ; comme son push est fait par `GITHUB_TOKEN` (qui ne déclenche pas d'autre workflow), il relance explicitement `deploy-pages.yml` (`gh workflow run`).

## État de validation

Vérifié : typecheck, build, lint, rendu à 390 px (catalogue, collection, barre de sélection, onglet Échanges avec le vrai Supabase), service worker généré avec la bonne liste de fichiers.
**Non vérifié en interaction réelle** : glisser-déposer et appui long, caméra et lecture de codes, les trois partages (#c #w #s), sauvegarde (export/import), fenêtre figurine perso, import par lien collé, publication d'annonce, intérêts, notifications temps réel, transfert de profil, transfert direct entre deux appareils, service worker en HTTPS, bandeau d'installation. Dérouler la check-list avant la bascule.

## Check-list de non-régression

À vérifier sur mobile 390 px, 360 px et desktop, en clair et en sombre. Les points marqués (S) nécessitent Supabase, (T) un vrai téléphone.

**Général**
- [ ] 360 px et 390 px : aucun scroll horizontal (catalogue, détail, collection, wishlist, échanges, toutes les fenêtres, zoom, bandeaux).
- [ ] Rechercher un mot, ouvrir un produit : toutes ses images ; « Retour » : même recherche, même scroll, indicateurs `n/total` à jour.
- [ ] Pied de page : « Version x.y.z · catalogue du jj/mm/aaaa (n produits) » identique à la dernière entrée du CHANGELOG.
- [ ] Aucune erreur console ; `prefers-reduced-motion` : tout fonctionne sans animation.
- [ ] Recharger la page : collection, dossiers et wishlist conservés ; une collection de l'**ancienne** appli (même navigateur) est reprise intacte.

**Catalogue, détail, collection, wishlist**
- [ ] Ajouter des images depuis le détail : compteur de l'onglet Collection incrémenté, bouton + → ✓, envol de l'image.
- [ ] Collection : `− ×n +` pleine largeur et persistant ; × retire la carte (la grille se réorganise) ; Vider demande confirmation et supprime aussi dossiers et photos perso.
- [ ] Wishlist : cœur dans le détail (masqué si possédé) ; + déplace vers la collection (qty 1) et retire le souhait ; × supprime ; « ✓ Déjà en collection » et « Retirer les possédés (n) ».
- [ ] Recherche sans résultat : « Ajouter « … » à ma collection » préremplit le nom.

**Dossiers et sélection**
- [ ] Glisser l'image A sur l'image B : fenêtre de nom prérempli, Annuler ne crée rien ; glisser sur un dossier déplace ; dans un dossier, glisser sur « Retour » remet à la racine ; pas de dossier dans un dossier. (T)
- [ ] Appui long : mode sélection (barre du bas, pas de menu natif iOS, pas de défilement pendant le glisser) ; « Déplacer… » (racine, dossier, nouveau) ; « Annuler » ; Ctrl/Cmd + clic sur PC. (T)
- [ ] Supprimer un dossier : vide = immédiat, non vide = confirmation et images remises à la racine ; Renommer ; état conservé après rechargement.

**Figurines perso et sauvegarde**
- [ ] Un clic sur l'aperçu ouvre l'appareil photo (même avec une photo), « Galerie » la galerie ; « Ajouter » désactivé sans nom ou photo ; photo ≤ 1024 px sans EXIF/GPS ; carte conservée après rechargement. (T)
- [ ] Modifier nom/photo/quantité ; supprimer (confirmation) retire la carte et la photo.
- [ ] Sauvegarde : Exporter télécharge un fichier ; Importer (collection vide) restaure images, quantités, dossiers, wishlist et figurines avec photos ; en fusion, aucun doublon en réimportant deux fois ; Remplacer demande confirmation ; fichier invalide : « Import impossible » sans erreur console.

**Partage, scanner, transfert direct**
- [ ] Partager (collection sans perso ni dossier) : QR `#c=` ; ouvert dans un onglet privé il importe la même collection ; Fusionner / Remplacer / Annuler ; le hash disparaît de l'URL.
- [ ] Partager (avec perso ou dossiers, S) : partage chiffré, QR minuscule, « Valable 24 h » ; sur un autre appareil : Fusionner / Remplacer, photos et dossiers présents ; « Arrêter le partage » invalide le lien ; partage expiré ou lien altéré : message clair ; sans Supabase ou hors-ligne : repli QR catalogue + avertissement.
- [ ] Wishlist : QR `#w=` ; import direct si wishlist vide, sinon Fusionner / Remplacer ; un partage de collection ne contient pas la wishlist.
- [ ] Scanner : lit un QR de partage ; la caméra s'éteint (voyant) après le scan et à la fermeture ; refus de caméra = message sans erreur ; code-barres : produit unique → fiche, code partagé → liste filtrée, inconnu → « Produit introuvable » avec ses 3 boutons ; saisie manuelle d'un EAN ou recherche par EAN identiques. (T)
- [ ] Transfert direct (deux appareils, même Wi-Fi, S) : Envoyer → QR ; Recevoir → scanner : « Connecté », pourcentage des deux côtés, puis Fusionner / Remplacer, photos pleine qualité, dossiers et wishlist ; fermer une fenêtre interrompt l'autre avec un message ; réseaux différents : échec clair en ≤ 30 s. (T)

**Échanges (S)**
- [ ] Sans Supabase configuré : cloche, profil et « Proposer » masqués, onglet Échanges avec message clair, aucune erreur console.
- [ ] A publie une image (même qty = 1), B la voit et la tague (bordure, badge « Intéressé », contact de A), A reçoit la notification en temps réel avec le contact de B ; B retire le tag : la notification disparaît ; B retrouve son tag après rechargement.
- [ ] Baisser la quantité sous la quantité proposée réduit l'annonce ; retirer l'image la supprime. Figurine perso : case de consentement, miniature publiée.
- [ ] Cloche : marquer lu, tout marquer lu, supprimer, tout supprimer ; pastille correcte. Profil : pseudo unique (3–20 car.), contact optionnel.
- [ ] Transfert de profil : QR 5 min ; sur le nouvel appareil le profil est récupéré **avec** collection (quantités, dossiers), wishlist, figurines perso (photos) et annonces ; Fusionner / Remplacer si une collection existe déjà ; l'ancien appareil perd sa session mais garde sa collection ; lien expiré ou ancien format : message clair ; beaucoup de photos : message « figurine(s) perso non incluse(s) ».
- [ ] `../supabase/rls-tests.sql` et `shares-tests.sql` n'affichent que des « OK » après toute modification du schéma.

**PWA (site publié en HTTPS)**
- [ ] DevTools > Application : manifeste valide, service worker « activated », cache `popmart-static-…` rempli ; audit Lighthouse sans erreur d'installabilité.
- [ ] Mode avion après une première visite : l'appli s'ouvre, catalogue, recherche, collection et figurines perso fonctionnent, bandeau « Hors ligne » visible, Échanges « Connexion indisponible ».
- [ ] Android/Chrome : bannière « Installer Pop Mart » (≈ 3 s), installation, pas de retour de la bannière ; « Plus tard » la masque 14 jours. iPhone/Safari : bannière d'instructions une seule fois. (T)
- [ ] Après un nouveau déploiement, une visite en ligne charge la nouvelle version sans vider le cache.

**Catalogue automatique**
- [ ] Lancer « Mise à jour du catalogue » à la main : commit `chore(catalogue)` seulement si changement, puis « Build et publication de l'appli » est relancée et le pied de page affiche la nouvelle date ; un produit retiré du site reste dans la collection, absent du catalogue.

**Langues**
- [ ] En-tête : le menu de langue (à gauche du profil, visible même sans Supabase) bascule fr ↔ en immédiatement (navigation, fenêtres ouvertes comprises à la réouverture, dates, prix), le choix survit au rechargement, `<html lang>` change.
- [ ] Première visite avec un navigateur en anglais : interface en anglais ; avec une langue non gérée : français.
- [ ] Pluriels : « 1 produit / 2 produits », « 1 product / 2 products » dans le catalogue, la collection, la wishlist et les échanges.
- [ ] Erreurs venant de `lib/` (fichier invalide, pseudo pris, transfert direct) affichées dans la langue choisie.
