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

Écart constaté, antérieur à ce lot : dans **Facility → Courses**, le bouton **Ajouter** garde le focus dans le champ et `renderShop` diffère le rendu tant que ce champ a le focus. Le toast confirme l’ajout, mais la liste affiche « La liste est vide. » jusqu’à la sortie du champ. Le serveur enregistre bien l’article. Ce comportement touche aussi la démo et la première action d’un invité.

## Prochain lot · afficher tout de suite l’article ajouté

1. Dans `public/index.html`, mettre à jour la liste de courses après un ajout sans fermer le clavier. Par exemple, ne différer que le remplacement du champ et réécrire la seule zone `.shl`.
2. Couvrir le cas par un test si la logique sort de `index.html`, sinon le vérifier à la main.
3. Lancer `npm test`. À 390 × 844, ajouter un article dans la démo et dans la session invitée de `npm run dev:onboarding` et vérifier qu’il apparaît sans quitter le champ.

## Ensuite

- Clarifier sur l’accueil ce qu’on peut essayer tout de suite et à quoi sert l’espace partagé. Vérifier que le premier écran d’un invité lui dit dans quel foyer il arrive et quelle action il peut faire.
- Au moment de mesurer l’activation, distinguer l’arrivée sur le profil de la première action. Examiner le ticket validé comme première action dans le parcours courses et dépenses.
- Avant publication, vérifier une copie fraîche, les données et métadonnées de l’historique et les instructions d’hébergement. La publication et le déploiement demandent l’accord du propriétaire du dépôt.
