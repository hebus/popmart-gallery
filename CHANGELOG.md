# Journal des versions

Numérotation semver : **majeure** = changement incompatible (format de sauvegarde, de partage), **mineure** = nouvelle fonctionnalité, **correctif** = correction. La version affichée en pied de page vient de `APP_VERSION` dans `index.html` ; la date du catalogue vient de `window.PRODUCTS_META` (`products.js`, généré par `node list-products.mjs`). À chaque livraison : incrémenter `APP_VERSION`, ajouter une entrée ici, puis commiter.

## 2.2.0 - 2026-12-03
- Interface multilingue (français et anglais) : sélecteur de langue (menu shadcn avec icône) dans l'en-tête, à côté du profil et des notifications, choix mémorisé (`popmart-lang`), langue du navigateur par défaut (français si elle n'est pas gérée). Dates et prix suivent la langue ; `<html lang>` aussi.
- Mise en oeuvre maison, sans dépendance : dictionnaires `app/src/i18n/fr.ts` (source) et `en.ts` (typé sur `fr.ts` : une traduction manquante fait échouer `tsc`), hook `useT()` dans les composants, `t()` hors composants, pluriels `_one` / `_other`. Voir `app/ARCHITECTURE.md`.
- Hors périmètre : noms de produits du catalogue (issus de popmart.com), pseudos, messages et noms de figurines saisis par les utilisateurs. Aucun changement de format ni de base.

## 2.1.0 - 2026-11-30
- Transfert de profil complet : « Transférer vers un autre appareil » emporte désormais, avec la session (pseudo, contact, annonces, intérêts, notifications, qui sont rattachés au compte), la **collection** (quantités, dossiers), la **wishlist** et les **figurines perso avec leurs photos**. Sur le nouvel appareil, le profil est récupéré puis la collection est importée (direct si elle est vide, sinon Fusionner / Remplacer). Les photos sont compressées au niveau qui tient dans le plafond de 6 Mo du partage ; si c'est encore trop, les figurines perso sont laissées de côté avec un message (le transfert direct les emporte en pleine qualité). Les anciens liens de transfert (session seule) restent lisibles. Format : sauvegarde v1 + clé `profile` dans le conteneur chiffré v2.
- Pendant l'import d'un profil, la réconciliation annonce/quantité est suspendue : la collection importée ne supprime pas les annonces du profil récupéré.
- Miniatures des figurines perso proposées à l'échange : WebP (repli JPEG sur Safari) et jusqu'à 640 px au lieu de 200 px, régénérées à chaque mise à jour de l'annonce. Base : `listings_thumb_check` accepte JPEG et WebP (migration `thumb_allow_webp`).
- Filtres « Mes annonces » et « Mes intérêts » de l'onglet Échanges : icônes animées ; croix pour retirer sa propre annonce.

## 2.0.0 - 2026-11-30
- Version majeure : l'application est désormais la version React du dossier `app/` (Vite, TypeScript, Tailwind v4, shadcn/ui sur Base UI, GSAP, icônes lucide-animated, interface mobile first). Elle remplace l'ancienne appli statique, supprimée du dépôt (consultable dans l'historique git, jusqu'à la 1.10.1).
- Aucun changement de format ni de base de données : collection, dossiers, wishlist, figurines perso (IndexedDB), sauvegardes, liens de partage (`#c` `#w` `#s` `#t` `#p`) et schéma Supabase sont identiques à la 1.10.1 ; les données existantes sont reprises telles quelles.
- Publication par GitHub Actions (`.github/workflows/deploy-pages.yml`, Settings > Pages > Source = « GitHub Actions »).
- Points de la check-list de `app/ARCHITECTURE.md` encore à valider sur un vrai téléphone : glisser-déposer, caméra et scanner, partages, transfert direct, installation PWA.

## 2.0.0-alpha.3 - 2026-11-30 (appli React, `app/`, pas encore en production)
- Réécriture de l'application en React (Vite, TypeScript, Tailwind v4, shadcn/ui sur Base UI, GSAP, icônes lucide-animated), interface repensée mobile first : navigation basse (Catalogue, Collection, Wishlist, Échanges), fenêtres en feuilles ancrées en bas, boutons d'image placés de façon cohérente (+ / ✓ en bas à droite, × en haut à droite), sélecteur de quantité pleine largeur.
- Mêmes fonctionnalités et mêmes données que la 1.10.1 : catalogue, détail, collection (quantités, dossiers, glisser-déposer, sélection), figurines perso, wishlist, sauvegarde par fichier, partages `#c` `#w` `#s`, scanner QR et codes-barres, échanges, intérêts, notifications temps réel, profil et son transfert, transfert direct WebRTC, PWA hors-ligne. Aucun changement de format ni de base : les deux applis peuvent coexister sur la même origine.
- Plus aucun CDN (GSAP, Supabase, QR, jsQR, ZXing et polices sont dans le build) ; service worker généré au build avec la liste exacte des fichiers.
- Ajout de `.github/workflows/deploy-pages.yml` (build à chaque push, publication sur Pages à chaque push sur `main`) ; `update-catalog.yml` relance ce workflow après un commit de catalogue.
- Statut : build, typecheck et lint passent ; la check-list de `app/ARCHITECTURE.md` reste à dérouler sur un vrai téléphone avant la bascule (procédure dans `app/README.md`).

## 1.10.1 - 2026-11-30
- Correctif : dans l'onglet Échanges, les boutons « Retirer » et « Modifier » de ses propres annonces ne s'affichent plus en haut à gauche de l'écran (conflit de classe CSS `.ghost` avec l'aperçu de glisser-déposer ; variante renommée `.quiet`).

## 1.10.0 - 2026-11-30
- Migration du profil vers un autre appareil : « Mon profil » > « Transférer vers un autre appareil » affiche un QR/lien chiffré valable 5 minutes ; « Récupérer un profil » (ou l'appareil photo) le reprend sur le nouvel appareil. C'est un transfert : l'ancien appareil perd sa session. Aucun changement de base. Ne couvre pas un appareil perdu (prévoir un rattachement e-mail).

## 1.9.0 - 2026-11-30
- Les figurines perso (photo) peuvent être proposées à l'échange ou en vente (prix optionnel). La photo est publiée en miniature (200 px) après consentement. Base : exécuter `supabase/custom-listings.sql` (colonnes `custom_name`, `thumb`).

## 1.8.1 - 2026-11-21
- Mise à jour automatique du catalogue : le stock et les tags (OUT_OF_STOCK, COMING_SOON, NEW), qui changent sans cesse, sont ignorés pour décider de commiter ; plus de commit quotidien pour du simple bruit de stock.

## 1.8.0 - 2026-11-21
- Catalogue mis à jour automatiquement chaque jour depuis popmart.com/fr (GitHub Actions, `.github/workflows/update-catalog.yml`) : commit seulement si le catalogue change, lancement manuel possible.
- Fusion avec le catalogue précédent : un produit déjà connu n'est jamais supprimé ; s'il n'est plus sur le site il est conservé (`retired`), masqué du catalogue mais toujours résolu dans les collections, partages et recherches par code-barres, avec la mention « n'est plus proposé sur popmart.com » dans sa fiche.
- Garde-fou : si l'API renvoie plus de 20 % de produits en moins (réponse partielle), rien n'est modifié.

## 1.7.2 - 2026-11-21
- États vides (collection vide, aucun résultat…) : message centré verticalement dans la zone sous l'en-tête, largeur de texte limitée, et le bouton « Ajouter une figurine » sur sa propre ligne, centré.

## 1.7.1 - 2026-11-21
- En-tête : ordre des boutons inversé, de gauche à droite « collection N », alertes, compte.

## 1.7.0 - 2026-11-21
- Un seul bouton Partager (icône), dans la rangée d'onglets de l'en-tête, qui partage ce que montre la vue ouverte : la collection en vue Collection, la wishlist en vue Wishlist (invisible dans le catalogue et les échanges). Les boutons Share des barres d'outils disparaissent.

## 1.6.2 - 2026-11-21
- En-tête : suppression de l'onglet « Collection » (doublon de la pastille « collection N » près du compte et de la cloche). La pastille ouvre la collection et se détache par un contour quand la vue Collection est active ; il reste les onglets Catalogue, Échanges et Wishlist.

## 1.6.1 - 2026-11-21
- Vue Collection : les boutons « Ajouter » et « Share » deviennent des icônes seules (plus, partage), avec libellé accessible et infobulle.

## 1.6.0 - 2026-11-21
- Le scanner de codes-barres / QR passe à côté de la zone de recherche (icône à droite du champ) : accessible depuis toutes les vues, y compris le catalogue, au lieu de la seule ligne d'outils de la collection.

## 1.5.1 - 2026-11-21
- Correctif : les onglets Catalogue et Collection passaient sur deux lignes quand ils étaient sélectionnés (libellé en gras plus large avec quatre onglets) ; retour à la ligne interdit et onglets resserrés sous 420 px.

## 1.5.0 - 2026-11-21
- Transfert direct d'un appareil à l'autre (WebRTC) : QR code à scanner, connexion directe chiffrée, sans plafond de taille, photos en pleine qualité, dossiers et wishlist inclus, rien n'est stocké en ligne. Mise en relation par Supabase Realtime avec des messages chiffrés par une clé qui reste dans le lien.

## 1.4.0 - 2026-11-21
- En-tête : la wishlist devient un onglet à icône cœur (avec compteur) à côté de Catalogue, Collection et Échanges ; la bascule « Collection (n) | Wishlist (n) » est supprimée.
- Dossiers : la vue racine est repeinte proprement après chaque déplacement, création, renommage ou suppression (animations en cours coupées, transition CSS parasite retirée des cartes).
- Partage chiffré : conteneur binaire (photos en octets bruts, plus de base64 dans du JSON, ≈ −25 %), photos en WebP avec compression adaptative sur 5 niveaux pour tenir dans le plafond, progression détaillée, annulation réelle (fermer la fenêtre interrompt tout), délai d'envoi maximum de 90 s. Les anciens partages restent lisibles.

## 1.3.1 - 2026-11-21
- Correctif : la saisie manuelle et le scan d'un code-barres n'étaient jamais reconnus comme tels (expression régulière `/^d{8,14}$/` sans antislash : elle n'acceptait que des « d » au lieu de chiffres) ; ils partaient dans l'import de lien. Corrigé en `/^\d{8,14}$/`.

## 1.3.0 - 2026-11-21
- Dossiers dans la collection (un seul niveau : un dossier ne contient que des images, jamais d'autres dossiers ; création uniquement à la racine). Création par le bouton « Nouveau dossier », par glisser-déposer d'une image sur une autre, ou depuis une sélection.
- Glisser une image sur un dossier la déplace dedans ; dans un dossier, la glisser sur « Retour à la collection » la remet à la racine.
- Nom du dossier toujours demandé, prérempli d'après le nom des produits (personnage + série, ex. « THE MONSTERS » ou « DIMOO Mood Forecast »).
- Sélection multiple façon galerie iPhone : appui long sur une image (ou bouton « Sélectionner », Ctrl/Cmd + clic sur PC), puis « Déplacer… » vers un dossier, la racine ou un nouveau dossier.
- Renommer et supprimer un dossier ; la suppression d'un dossier non vide demande **toujours** une confirmation et remet ses images à la racine (aucune image n'est supprimée).
- Les dossiers sont inclus dans la sauvegarde par fichier (clé optionnelle `folders`, format v1 inchangé) et dans le partage chiffré ; le QR `#c=` et le lien wishlist `#w=` restent à plat.

## 1.2.0 - 2026-11-19
- Wishlist : cœur sur chaque image du détail d'un produit ; consultation dans l'onglet Collection (bascule Collection | Wishlist) ; « Déplacer » vers la collection ; suppression ; signalement des souhaits déjà en collection (+ « Retirer les possédés ») ; retrait automatique du souhait quand l'image est ajoutée à la collection.
- Partage de la wishlist par lien et QR code (`#w=`, sans serveur), réception via scanner, lien collé ou appareil photo ; la wishlist est incluse dans la sauvegarde par fichier (jamais dans un partage chiffré).

## 1.1.1 - 2026-11-19
- Code-barres absent du catalogue : écran « Produit introuvable » lisible (code scanné en grand, explication, boutons « Scanner un autre code » et « Chercher par nom ») à la place d'un message grisé peu visible.

## 1.1.0 - 2026-11-19
- Codes-barres (EAN-13) par SKU dans le catalogue, via l'API de détail `public_FindOne`.
- Scanner : lecture des codes-barres (natif ou ZXing pour iPhone, Firefox, Chrome PC) en plus des QR ; saisie manuelle d'un code ; la recherche retrouve aussi par code-barres ; la fiche affiche les codes.
- Catalogue mis à jour : 765 produits (+74).
- Numéro de version et date du catalogue affichés en pied de page.

## 1.0.0 - 2026-10-03
- Première version suivie : galerie avec recherche, collection, figurines perso, partage par QR et lien chiffré, échanges et ventes (Supabase), sauvegarde par fichier, PWA hors-ligne.
