# Reprise ColocOps

ColocOps permet à une nouvelle coloc de choisir un besoin, d’essayer une démo, puis de créer un espace et d’inviter un deuxième membre. La démo et la saisie manuelle des tickets fonctionnent sans clé LLM ni agent de code. L’espace partagé utilise un déploiement et une base par foyer. Les réglages appartiennent à l’instance, avec des exemples fictifs dans le template et des secrets côté serveur.

Priorités du propriétaire au 29/11/2026 : d’abord un dépôt propre, ensuite une installation simulée de bout en bout, puis un onboarding soigné.

## Dépôt et branches

- Dépôt Git autonome, sans historique commun avec l’instance d’origine. Il est publié en **privé** sur GitHub depuis le 29/11/2026. Seule `main` y est poussée. Le passage en public et en template attend l’accord du propriétaire.
- Avant le premier push, avec l’accord du propriétaire, l’auteur de tous les commits a été réécrit avec l’adresse noreply GitHub. Le contenu des commits n’a pas changé. La configuration Git locale du dépôt utilise désormais cette adresse.
- `main`, identique à `origin/main`, contient tous les lots : le message **Installation à terminer**, l’affichage immédiat d’un article ajouté aux courses, le nettoyage du dépôt, `npm run simulate:install`, puis l’accueil et l’arrivée d’un invité. Le dernier lot a été fusionné et poussé le 29/11/2026 avec l’accord du propriétaire. Aucune autre branche n’existe.

Ouvrir une branche par lot à partir de `main`. Ne pousser ou fusionner qu’avec l’accord du propriétaire.

## Lot du 04/12/2026 · installation sans développeur

- Commit « Guider l’installation pour une coloc sans développeur » : README réécrit pour un non-développeur (comptes, clics, jeton sans terminal, saisie manuelle, Mistral payant et Gemini gratuit sous conditions, « Ça ne marche pas »). Mentions de l’instance d’origine retirées des tests et de la passation.
- Vérifié : gitleaks sur tout l’historique (un faux positif, `public/index.html:1533`), `npm test` 82 verts, `npm run simulate:install` sans écart.
- Non vérifié : libellés exacts de Vercel, noms des variables injectées par l’intégration Upstash, compatibilité de Gemini avec ColocOps, parcours réel depuis un compte extérieur.
- Première action suivante : observer l’installation par deux colocs extérieures et noter où elles bloquent.

## Dernier état vérifié

Lot du 29/11/2026, commit « Clarifier l’accueil et l’arrivée d’un invité », fusionné dans `main`.

- `public/setup-model.mjs` donne à chaque usage une phrase d’action, exposée par `purposeAction` dans `public/onboarding-client.mjs`. L’aperçu d’invitation (`api/setup.js`) renvoie aussi l’usage choisi.
- `public/start.mjs` :
  - l’accueil sans lien présente la démo et l’exemple, et explique qu’un espace partagé est nécessaire pour partager la coloc entre téléphones ;
  - l’accueil d’un espace partagé sans session explique à quoi il sert et que faire selon qu’on a reçu un lien ou qu’on installe ;
  - l’aperçu d’invitation devient « Rejoindre {coloc} », avec le profil, l’absence de compte, l’action pour commencer et un bouton « Rejoindre en tant que {profil} ».
- `public/index.html` : en mode partagé, un encart « Bienvenue chez {coloc}, {profil} » donne l’action pour commencer sur l’onglet de l’usage. Il s’affiche une fois par profil, jusqu’au clic sur « Compris ». Il n’apparaît pas en démo.
- `npm test` : 82 tests verts. `npm run simulate:install` sur `df12d84` : aucun écart, y compris l’usage dans l’aperçu.
- À 390 × 844 :
  - l’accueil de la démo et celui de l’espace partagé sont lisibles ;
  - en démo, l’exemple s’ouvre sans encart ;
  - avec `npm run dev:onboarding` et deux sessions, l’aperçu de Jo est correct, l’encart s’affiche après l’adhésion puis reste masqué au rechargement après « Compris » ;
  - l’article ajouté par Jo apparaît aussitôt et l’organisateur le voit, avec son propre encart « Bienvenue chez Maison des Tilleuls, Sam ».
- Non vérifié visuellement : l’emplacement de l’encart pour les usages « ménage » (`#semaine`) et « vie commune » (`#coloc`). Le code s’appuie sur `.workspace-title`, qui existe dans ces deux onglets.

Limites : la simulation passe par le serveur local, qui reprend les réécritures de `vercel.json`. Elle ne remplace pas un déploiement réel sur l’hébergeur ni une vraie base Upstash.

## Prochain lot · mesurer la première action

1. Dans le suivi du démarrage, distinguer l’arrivée sur le profil de la première action. Examiner le ticket validé comme première action dans le parcours courses et dépenses.
2. Vérifier à 390 × 844 l’encart de bienvenue pour les usages ménage et vie commune.
3. Lancer `npm test` et `npm run simulate:install`.

## Décisions pour le propriétaire avant publication publique

- Passer le dépôt GitHub en public et activer l’option template.
- Valider un premier déploiement réel sur un projet d’hébergement et une base dédiés, avec les clés saisies par le propriétaire.
