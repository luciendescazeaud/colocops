# Reprise ColocOps

ColocOps permet à une nouvelle coloc de choisir un besoin, d’essayer une démo, puis de créer un espace et d’inviter un deuxième membre. La démo et la saisie manuelle des tickets fonctionnent sans clé LLM ni agent de code. L’espace partagé utilise un déploiement et une base par foyer. Les réglages appartiennent à l’instance, avec des exemples fictifs dans le template et des secrets côté serveur.

Priorités du propriétaire au 29/11/2026 : d’abord un dépôt propre, ensuite une installation simulée de bout en bout, puis un onboarding soigné.

## Branches

Dépôt local sans remote. `main` est à `a48fa1b`. Les lots suivants sont empilés sur des branches locales non fusionnées :

- `installation-mal-configuree` : message **Installation à terminer** quand le jeton est mal formé ou la base absente, puis affichage immédiat d’un article ajouté aux courses.
- `repo-propre`, partie de la branche précédente : nettoyage du dépôt et `npm run simulate:install`.

La fusion dans `main` attend l’accord du propriétaire.

## Dernier état vérifié

Lot du 29/11/2026 sur `repo-propre`, commit « Nettoyer le dépôt et simuler une installation ».

Audit du dépôt :
- 89 fichiers suivis, aucun fichier ignoré ou non suivi dans la copie de travail. `.gitignore` couvre `.env*`, `.vercel/`, `node_modules/` et `private/`.
- Historique complet : aucun secret, aucune clé, adresse, numéro ou code d’accès. Les données sont fictives (Alex, Camille, Charlie, Morgan, Robin). Les fichiers supprimés de l’historique (`api/gags.js`, `lib/gags.js`, `dev/gags.test.mjs`) ne contiennent que du code générique.
- Corrigé : licence au nom de « BagneOps contributors », `package.json` sans description ni licence, garde de test qui citait l’ancien nom, `dev/mkicons.py` et `dev/qr-env.mjs` absents du README.
- Une copie fraîche par `git clone` passe `npm test`.

Simulation d’installation, `npm run simulate:install` (`dev/simulate-install.mjs`) :
- Elle clone la dernière révision commitée, vérifie l’absence de `.env` ou `private/` suivis et la synchro de la configuration.
- Elle génère `COLOC_SETUP_TOKEN` avec la commande du README, puis lance `dev/server.mjs` dans un environnement vide avec une base simulée.
- Elle rejoue par HTTP le jeton mal formé, puis la base neuve, le mauvais lien refusé, la création, le refus d’une seconde création, les invitations, l’aperçu et l’adhésion de Jo, le refus d’écrire pour un autre profil, l’ajout d’un article visible par l’organisateur et le suivi du démarrage.
- Résultat sur `a7cc931` : toutes les vérifications passent. Un essai avec deux attentes faussées a bien rendu deux échecs et le code de sortie 1. Aucune copie temporaire ne reste.

Autres preuves : `npm test` donne 82 tests verts. `npm run demo` sert `/`, `/start.html` et le manifeste. Pas de nouveau contrôle navigateur, car l’interface n’a pas changé dans ce lot. Les contrôles à 390 × 844 des lots précédents restent valables.

Limites : la simulation passe par le serveur local, qui reprend les réécritures de `vercel.json`. Elle ne remplace pas un déploiement réel sur l’hébergeur ni une vraie base Upstash.

## Prochain lot · clarifier l’accueil et l’arrivée d’un invité

1. Sur l’accueil, dire ce qu’on peut essayer tout de suite et à quoi sert l’espace partagé.
2. Vérifier que le premier écran d’un invité lui dit dans quel foyer il arrive et quelle action il peut faire.
3. Lancer `npm test` et `npm run simulate:install`, puis vérifier à 390 × 844 l’accueil, la démo et l’arrivée d’un invité avec `npm run dev:onboarding`.

## Décisions pour le propriétaire avant publication

- Les commits portent le nom et l’adresse e-mail personnelle de l’auteur. Ils deviendront publics avec le dépôt. Les garder, ou réécrire l’auteur avant la première publication.
- Fusionner les branches locales dans `main`.
- Valider un premier déploiement réel sur un projet d’hébergement et une base dédiés, avec les clés saisies par le propriétaire.

## Ensuite

- Au moment de mesurer l’activation, distinguer l’arrivée sur le profil de la première action. Examiner le ticket validé comme première action dans le parcours courses et dépenses.
- La publication et le déploiement demandent l’accord du propriétaire du dépôt.
