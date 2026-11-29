# ColocOps

Une application mobile pour organiser sa coloc. La version de démo s’appelle **ColocOps**. Vous pouvez changer le nom, les membres, les tâches et la couleur en adaptant la configuration à votre propre logement.

- **Ma semaine** affiche la tâche de chacun, la salle de bain et les disponibilités.
- **Coloc** montre le planning commun et qui dîne ce soir.
- **Facility** gère la liste de courses, les essentiels, les tickets, le frigo et les soldes.
- **Ops internes** regroupe les activités et les réparations.
- **Assistant** répond à partir du planning et des courses. Un LLM facultatif ajoute la conversation libre et la lecture de tickets photo.

## Essayer dans le navigateur

L’accueil propose un exemple ou une démo personnalisée. Choisis **Ménage**, **Courses et dépenses** ou **Vie commune**, puis saisis le nom de la coloc et les pseudos. Pour le ménage, tu peux choisir une rotation chaque dimanche ou attribuer une tâche fixe à chacun. Les démos gardent les changements sur cet appareil.

Pour lancer l’app sur ta machine avec Node.js 22 ou supérieur :

```sh
npm run demo
```

Ouvre **http://127.0.0.1:8780**. Pour essayer un ticket fictif dans la démo, ouvre **Facility → Tickets et soldes → Ajouter un ticket**.

## Créer une coloc partagée

Ce parcours demande une installation avec sa propre base. Ensuite, les membres font tout depuis leur navigateur.

1. Sur GitHub, crée une copie via **Use this template → Create a new repository**.
2. Importe la copie dans **Vercel**, avec le préréglage **Other**. Le dossier publié `public/` est configuré.
3. Connecte une base **Upstash Redis neuve et dédiée** via `UPSTASH_REDIS_REST_URL` et `UPSTASH_REDIS_REST_TOKEN`.
4. Renseigne `COLOC_SETUP_TOKEN` dans les variables serveur, avec une valeur aléatoire d’au moins 24 caractères faite de lettres, de chiffres, de `-` et de `_`. Pour en générer une, lance `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`. Redéploie.
5. Donne à la personne qui organise la coloc le lien `https://ton-site.example/start.html#creer=TON_JETON`. Elle configure l’espace et copie le lien personnel de chaque membre. Conserve le lien d’installation pour retrouver le profil organisateur.
6. Chaque invité ouvre son lien pour rejoindre son profil. Sur iPhone, il peut ensuite ajouter le site à l’écran d’accueil.

Les liens donnent accès à un profil. Partage chaque lien uniquement avec la personne concernée. L’ordre des membres et les réglages initiaux sont fixés à la création de cette version. La page **Inviter tes colocs** permet à l’organisateur de retrouver les liens et les étapes du démarrage. Le suivi garde des horodatages et des numéros de profils dans la base de la coloc.

Si un réglage manque ou si le jeton est mal formé, l’accueil et le lien d’installation affichent **Installation à terminer** avec la variable à corriger. La démo reste accessible.

Pour vérifier l’installation avec deux sessions et des services simulés, lance `npm run dev:onboarding` et ouvre le lien affiché. Choisis un défi, crée une coloc et ouvre le lien d’un membre dans une fenêtre de navigation privée. Le serveur de test repart à zéro à chaque arrêt. Pour voir le message d’un jeton mal formé, lance `COLOC_SETUP_TOKEN=trop-court npm run dev`.

Pour rejouer ces étapes sans navigateur, lance `npm run simulate:install`. Le script copie la dernière révision commitée, génère le jeton avec la commande ci-dessus, puis vérifie le jeton mal formé, la création, l’invitation et la première action d’un invité. Il utilise une base simulée et ne contacte aucun service externe.

## Personnaliser la copie Git

Pour modifier le thème, les salles de bain et les réglages par défaut, édite `public/coloc.mjs`, puis lance `npm run config:sync`. Les réglages de ce fichier sont publics. Utilise des pseudos. Pour régénérer les icônes après un changement de marque, lance `python3 dev/mkicons.py public` sur un Mac où Google Chrome est installé.

Tu peux aussi soumettre ce prompt à un agent de code : « Lis AGENTS.md. Aide-moi à régler le nom, les pseudos, les tâches et les salles de bain de notre coloc. Lance les tests et montre le résultat dans la démo. »

Les installations déjà configurées dans le code peuvent garder le mode `COLOC_CODE`. Ce mode s’utilise sans `COLOC_SETUP_TOKEN`. En local, `npm run dev` utilise `demo-local` et des services simulés.

### Activer le LLM

Renseigne **LLM_API_URL**, **LLM_API_KEY** et **LLM_MODEL**. L’URL HTTPS est la base de l’API avant `/chat/completions`. Le fournisseur doit accepter les messages au format chat et les sorties JSON Schema. Pour lire les photos, sélectionne aussi un modèle qui accepte les images JPEG. Une seconde configuration est possible via les variables **LLM_FALLBACK_…**. Les quotas et conditions dépendent de ton fournisseur.

Teste la configuration dans l’onglet Assistant avec « Teste les fournisseurs ». Avec ou sans LLM, l’application garde la saisie manuelle des tickets et les commandes courantes du chat. Une photo importée pour la lecture est transmise au fournisseur configuré. Seul le ticket relu et validé entre dans les comptes. Le fichier `context.md` fournit les consignes génériques du template. Tout futur réglage du contexte propre à un foyer doit être fourni par sa configuration privée côté serveur.

### Activer les rappels

Génère une paire de clés avec `node dev/vapid.mjs`. Renseigne `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et un `CRON_SECRET` aléatoire dans le projet. Sur l’iPhone, ouvre l’application depuis l’écran d’accueil et active les rappels dans **Ma semaine**. Le passage planifié utilise le fuseau UTC côté hébergement. La rotation et le calendrier suivent l’heure de Paris.

### Accès à la coloc

Cette fonction est facultative. Si tu l’utilises, renseigne `ACCESS_QR`, `ACCESS_BOX1`, `ACCESS_BOX2` et leurs libellés facultatifs dans les variables serveur. Utilise une image en data URL pour le QR : sur un Mac, `node dev/qr-env.mjs chemin/vers/qr.png` la prépare. Un profil autorisé est requis pour consulter ces informations. Ne stocke ces informations dans aucun fichier du dépôt.

## Développement

Le front est statique et les fonctions sont en JavaScript. Le navigateur et le serveur utilisent la même configuration. Chaque installation par lien conserve sa configuration dans sa base dédiée. Les blocs de logique de la démo sont mis à jour par `npm run browser:sync` lorsque les modules de `lib/` changent.

Le journal des tickets conserve les écritures et leurs annulations. Les montants sont calculés en centimes. Commun répartit la dépense entre tous les colocs, Partagé ajoute un produit au frigo, Perso laisse son coût à l’acheteur. La consommation est facultative.
