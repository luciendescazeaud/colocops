# Reprise ColocOps

ColocOps permet à une nouvelle coloc de choisir un besoin, d’essayer une démo, puis de créer un espace et d’inviter un deuxième membre. La démo et la saisie manuelle des tickets fonctionnent sans clé LLM ni agent de code. L’espace partagé utilise un déploiement et une base par foyer. Les réglages appartiennent à l’instance, avec des exemples fictifs dans le template et des secrets côté serveur.

## Dernier état vérifié

Lot du 28/11/2026 sur la branche locale `installation-mal-configuree`, à partir de `a48fa1b`, sans remote ni publication. La révision du lot est le commit « Expliquer une installation mal configurée » de cette branche.

- `api/setup.js` et `lib/workspaces.js` renvoient `problems` (`setup_token`, `database`) quand le jeton est présent mais mal formé ou quand la base manque. Les valeurs ne sont jamais renvoyées. Sans `COLOC_SETUP_TOKEN`, le mode historique reste inchangé.
- `public/start.mjs` affiche **Installation à terminer** avec la variable à corriger, rappelle de redéployer et garde **Essayer la démo**. Le même écran s’affiche depuis `/`, `/start.html`, le lien d’installation et un lien d’invitation, avec une phrase adaptée à l’invité.
- Le README donne une commande Node qui génère un jeton URL-safe de 32 caractères et la commande de test du jeton mal formé.
- `npm test` : 82 tests verts, dont le nouveau cas du jeton mal formé dans `dev/onboarding.test.mjs`.
- Navigateur à 390 × 844 avec `COLOC_SETUP_TOKEN=trop-court npm run dev` : message correct depuis `/`, `/start.html` et `#creer=trop-court`, sans débordement horizontal. Le bouton démo ouvre l’exemple.
- `npm run demo` : validation de la tâche de la semaine, ajout d’un article, ticket d’exemple validé et soldes recalculés.
- `npm run dev:onboarding` avec deux sessions isolées (`127.0.0.1` pour l’organisateur, `localhost` pour l’invité) : création de la coloc, ouverture du lien de Jo, adhésion, ajout d’un article visible par l’organisateur. Le suivi affiche 1/2 à chaque étape.

Correctif suivant, commit « Afficher tout de suite l’article ajouté aux courses » de la même branche. Avant, dans **Facility → Courses**, le bouton **Ajouter** gardait le focus dans le champ et `renderShop` différait tout le rendu tant que ce champ avait le focus. Le toast confirmait l’ajout, mais la liste restait sur « La liste est vide. » jusqu’à la sortie du champ. Désormais, `public/index.html` réécrit seulement `#shopList` et `.essl` pendant la saisie (`shopListHtml`, `essListHtml`, `bindShopLists`), sans remplacer le champ ni fermer le clavier. Le reste de la carte se met à jour à la sortie du champ, comme avant.

- `npm test` : 82 tests verts. La logique reste dans `index.html` : aucun test automatique ne couvre ce rendu.
- À 390 × 844, dans `npm run demo` : un article ajouté avec **Ajouter** apparaît aussitôt, le champ garde le focus et se vide.
- À 390 × 844, dans `npm run dev:onboarding` avec deux sessions : Jo ajoute un article avec Entrée et le voit aussitôt. La case « acheté » de cette ligne fonctionne ensuite.

## Prochain lot · clarifier l’accueil et l’arrivée d’un invité

1. Sur l’accueil, dire ce qu’on peut essayer tout de suite et à quoi sert l’espace partagé.
2. Vérifier que le premier écran d’un invité lui dit dans quel foyer il arrive et quelle action il peut faire.
3. Lancer `npm test`, puis vérifier à 390 × 844 l’accueil, la démo et l’arrivée d’un invité avec `npm run dev:onboarding`.

## Ensuite

- Au moment de mesurer l’activation, distinguer l’arrivée sur le profil de la première action. Examiner le ticket validé comme première action dans le parcours courses et dépenses.
- Avant publication, vérifier une copie fraîche, les données et métadonnées de l’historique et les instructions d’hébergement. La publication et le déploiement demandent l’accord du propriétaire du dépôt.
