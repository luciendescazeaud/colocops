# Reprise ColocOps

ColocOps permet à une nouvelle coloc de choisir un besoin, d’essayer une démo, puis de créer un espace et d’inviter un deuxième membre. La démo et la saisie manuelle des tickets fonctionnent sans clé LLM ni agent de code. L’espace partagé utilise un déploiement et une base par foyer. Les réglages appartiennent à l’instance, avec des exemples fictifs dans le template et des secrets côté serveur.

## Dernier état vérifié

Audit du 28/11/2026 sur `d8474c5`, dépôt local sans remote à cette date. Les 81 tests du dépôt passent. L’audit navigateur à 390 × 844 a rejoué la démo et le parcours à deux sessions sur une copie et des services simulés. L’invité a ouvert son lien, rejoint l’espace et ajouté un article visible par l’organisateur. Ce contrôle donne une preuve locale du parcours.

## Prochain lot · expliquer une installation mal configurée

Avec un jeton d’installation mal formé, le serveur renvoie actuellement un état indisponible générique et l’utilisateur ne sait quelle variable corriger. L’audit a essayé un correctif sur une copie et a rapporté 82 tests verts. Ce correctif reste à appliquer et à vérifier dans ce dépôt.

1. Dans `api/setup.js`, distinguer un jeton présent mais invalide d’une base non configurée. Garder le mode historique quand le jeton est absent.
2. Dans `public/start.mjs`, indiquer la configuration à corriger et conserver l’accès à la démo. Dans le README, donner une commande qui génère un jeton URL-safe. Couvrir le jeton invalide dans `dev/onboarding.test.mjs`.
3. Lancer `npm test`. À 390 × 844, vérifier le message depuis l’accueil et le lien d’installation, puis rejouer la démo et le parcours organisateur → invitation → première action d’un invité avec `npm run dev:onboarding` et deux sessions locales. Consigner le résultat et la révision ici.

## Ensuite

- Clarifier sur l’accueil ce qu’on peut essayer tout de suite et à quoi sert l’espace partagé. Vérifier que le premier écran d’un invité lui dit dans quel foyer il arrive et quelle action il peut faire.
- Au moment de mesurer l’activation, distinguer l’arrivée sur le profil de la première action. Examiner le ticket validé comme première action dans le parcours courses et dépenses.
- Avant publication, vérifier une copie fraîche, les données et métadonnées de l’historique et les instructions d’hébergement. La publication et le déploiement demandent l’accord du propriétaire du dépôt.
