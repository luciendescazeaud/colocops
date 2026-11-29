# ColocOps

## À chaque reprise

Pour reprendre le développement du template, lis [REPRISE.md](REPRISE.md) et le [README](README.md), puis vérifie `git status --short --branch` et `git log -5 --oneline`. Après un lot vérifié ou un arrêt, note dans la passation la révision, les modifications en cours, les tests effectués et la première action suivante. Mets le README à jour si la prise en main ou la configuration change.

Garde les exemples fictifs. Les réglages saisis à l’installation vivent dans la base dédiée. Les codes et les clés vivent dans les variables serveur et le contexte spécifique au foyer reste dans sa configuration privée. Un module facultatif se charge uniquement quand sa configuration est présente. Le navigateur reçoit uniquement les paramètres publics dont il a besoin.

Avant une publication, vérifie les instructions depuis une copie fraîche avec `npm test`, `npm run demo` et `npm run simulate:install`. Demande l’autorisation du propriétaire avant de publier ou de déployer.

## Personnaliser l’application

Ouvre ce dépôt dans un agent de code et donne-lui le prompt du README. Suis ces étapes lorsqu’on te demande de personnaliser l’app.

1. Demande uniquement les choix manquants. Il faut un nom de coloc et d’app, les pseudos de 3 à 6 membres, un poste par membre, le poste qui organise les activités et, éventuellement, des salles de bain et une couleur. Propose les réglages de démo comme point de départ.
2. Écris ces choix dans public/coloc.mjs. Les indices des membres correspondent à leur ordre dans la liste. Après la première utilisation synchronisée, conserve cet ordre et les identifiants des salles de bain pour que les données restent associées aux bonnes personnes. Ne saisis aucun accès au logement, adresse ou clé dans la configuration publique.
3. Lance npm run config:sync pour mettre à jour le nom et la couleur dans le manifeste. Lance npm test, puis npm run demo et vérifie la rotation, les courses et le ticket d’exemple à 390 × 844. Résume au propriétaire les réglages faits et les parcours vérifiés.
4. En cas de déploiement demandé, utilise un projet d’hébergement et une base dédiés à cette coloc. Le propriétaire renseigne les clés et le code d’accès dans les variables serveur.

L’app fonctionne sans dépendance d’exécution. public/index.html porte l’interface. La configuration de public/coloc.mjs est lue par le navigateur et le serveur via public/household.mjs. Si tu modifies la logique partagée de lib/, lance npm run browser:sync avant les tests. Le mode démo utilise le stockage du navigateur. Le serveur dev simule Redis et le LLM. Le LLM peut proposer un brouillon de ticket ou d’achat, avec confirmation humaine avant toute écriture.

## Parcours d’installation dans l’application

Le lien d’installation configure une coloc dans une base dédiée. Les liens personnels ouvrent un profil. Le code serveur valide le profil lors des écritures. Teste la démo via npm run demo et la création suivie de l’invitation via npm run dev:onboarding. Les jetons de déploiement restent dans les variables serveur. Les parcours existants configurés dans le code suivent le mode COLOC_CODE.
