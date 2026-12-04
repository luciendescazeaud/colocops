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

## Installer ColocOps pour ta coloc

Tout se fait dans le navigateur, depuis un ordinateur, sans terminal ni code. Une seule personne installe : l’organisateur. Les autres colocs reçoivent simplement un lien.

Les noms des boutons ci-dessous sont ceux des sites au 4 décembre 2026. Ils peuvent varier légèrement.

### Ce qu’il te faut

- Un compte **GitHub** (github.com).
- Un compte **Vercel** (vercel.com), créé avec ton compte GitHub. Le plan **Hobby** est affiché à 0 $ par mois, avec des plafonds d’usage ([tarifs Vercel](https://vercel.com/pricing), consultés le 04/12/2026).
- Une base **Upstash Redis**, créée depuis Vercel à l’étape 3. Le plan **Free** est affiché à 0 $ : 250 Mo de données, 500 000 commandes par mois et une base par compte gratuit ([tarifs Upstash](https://upstash.com/pricing), consultés le 04/12/2026). Chaque coloc utilise sa propre base.
- Facultatif : une clé **Mistral** ou **Gemini** pour lire les tickets en photo. Voir plus bas.

### Étape 1 · Copier l’application sur ton GitHub

1. Connecte-toi à GitHub, puis ouvre la page du modèle ColocOps (le lien qu’on t’a envoyé).
2. Clique sur le bouton vert **Use this template**, puis sur **Create a new repository**.
3. Dans **Owner**, choisis ton compte. Dans **Repository name**, écris par exemple `notre-coloc`. Choisis **Private**.
4. Clique sur **Create repository from template**.

### Étape 2 · Mettre l’application en ligne avec Vercel

1. Sur vercel.com, crée un compte avec le plan **Hobby** en te connectant avec GitHub.
2. Sur le tableau de bord, clique sur **Add New…**, puis **Project**.
3. Dans la liste des dépôts GitHub, clique sur **Import** à côté de `notre-coloc`. S’il n’apparaît pas, suis le lien proposé par Vercel pour l’autoriser à voir ce dépôt.
4. Dans **Framework Preset**, choisis **Other**. Ne change rien d’autre et clique sur **Deploy**.
5. À la fin, ouvre le site. Il affiche **Installation à terminer** : c’est normal, la suite règle ce message. Note l’adresse du site, qui se termine en général par `.vercel.app`.

### Étape 3 · Brancher la base de données

1. Ouvre [vercel.com/integrations/upstash](https://vercel.com/integrations/upstash) et clique sur **Install**.
2. Choisis **Create New Upstash Account** : Vercel crée et gère le compte Upstash pour toi. Choisis le plan **Free** et relie la base au projet `notre-coloc`.
3. Dans le projet Vercel, ouvre **Settings**, puis **Environment Variables**. Tu dois y voir soit `KV_REST_API_URL` et `KV_REST_API_TOKEN`, soit `UPSTASH_REDIS_REST_URL` et `UPSTASH_REDIS_REST_TOKEN`. L’application accepte les deux.

### Étape 4 · Créer le jeton d’installation

Le jeton protège la création de ta coloc, comme un mot de passe. Il doit faire au moins 24 caractères, avec uniquement des lettres sans accent, des chiffres, des tirets `-` ou des soulignés `_`. Pas d’espace.

1. Pour le générer sans terminal, utilise le générateur de ton gestionnaire de mots de passe (Bitwarden, 1Password, etc.) : 32 caractères, lettres et chiffres uniquement, symboles désactivés. À défaut, un identifiant « UUID version 4 » (36 caractères, lettres, chiffres et tirets) convient aussi.
2. Garde ce jeton dans un endroit sûr.
3. Dans le projet Vercel, ouvre **Settings → Environment Variables**. Ajoute une variable de nom `COLOC_SETUP_TOKEN` et colle le jeton comme valeur. Enregistre.
4. Ouvre l’onglet **Deployments**. Sur le dernier déploiement, ouvre le menu **⋯** et clique sur **Redeploy**. Vercel n’applique une variable qu’aux nouveaux déploiements : refais cette étape après chaque changement de variable.

### Étape 5 · Créer la coloc et inviter les autres

1. Ouvre `https://ADRESSE-DU-SITE/start.html#creer=TON_JETON`, en remplaçant l’adresse et le jeton par les tiens.
2. Choisis un besoin, puis saisis le nom de la coloc et les pseudos des membres. Les réglages choisis ici fixent l’ordre des membres.
3. La page **Inviter tes colocs** donne un lien personnel par membre. Envoie chaque lien uniquement à la personne concernée : il ouvre son profil, sans compte ni mot de passe.
4. Garde ton lien d’installation : il te ramène à ton profil d’organisateur.
5. Sur iPhone, chacun peut ouvrir son lien dans Safari, puis **Partager → Sur l’écran d’accueil**.

### Ce qui marche sans clé LLM

Sans clé, tout fonctionne sauf la lecture des tickets en photo et la conversation libre de l’assistant : ménage, planning, courses, frigo et soldes. Pour un ticket, ouvre **Facility → Tickets et soldes → Ajouter un ticket → Saisir le ticket à la main**. L’assistant garde les commandes courantes.

### Lire les tickets en photo (facultatif)

Ajoute trois variables dans **Settings → Environment Variables**, puis fais **Redeploy**. La photo est envoyée au fournisseur choisi. Seul le ticket relu et validé est enregistré dans l’app. Pour vérifier, demande « Teste les fournisseurs » dans l’onglet Assistant.

**Mistral, payant**

- Crée une clé dans la console Mistral (console.mistral.ai), rubrique des clés d’API.
- `LLM_API_URL` = `https://api.mistral.ai/v1`
- `LLM_API_KEY` = ta clé
- `LLM_MODEL` = `ministral-14b-2512`
- Coût : 0,20 $ par million de tokens en entrée et 0,20 $ par million en sortie ([fiche du modèle](https://docs.mistral.ai/models/ministral-3-14b-25-12), consultée le 04/12/2026). Aucune offre d’API gratuite n’apparaît sur les pages officielles. L’application limite la réponse à 11 000 tokens par lecture, soit au plus 0,0022 $ en sortie. Le coût d’entrée de la photo n’a pas été mesuré.
- Mistral peut refuser les appels tant qu’aucun budget de facturation n’est configuré dans sa console.

**Gemini, niveau gratuit avec conditions**

- Crée une clé dans Google AI Studio (aistudio.google.com).
- `LLM_API_URL` = `https://generativelanguage.googleapis.com/v1beta/openai`
- `LLM_API_KEY` = ta clé
- `LLM_MODEL` = `gemini-3.5-flash-lite`
- Coût : la grille de Google affiche ce modèle « Free of charge » au niveau gratuit, avec des quotas, et 0,30 $ par million de tokens en entrée et 2,50 $ en sortie au niveau payant ([tarifs Gemini](https://ai.google.dev/gemini-api/docs/pricing), consultés le 04/12/2026). Au niveau gratuit, Google indique utiliser les données pour améliorer ses produits : tes photos de tickets en feraient partie. La disponibilité du niveau gratuit en France et la compatibilité de ce point d’accès avec ColocOps n’ont pas été vérifiées.

Un autre fournisseur convient s’il accepte le format `/chat/completions`, les sorties JSON Schema et les images JPEG. `LLM_API_URL` est alors l’adresse de son API avant `/chat/completions`.

Pour un fournisseur de secours, ajoute les mêmes réglages avec le préfixe `LLM_FALLBACK_` (`LLM_FALLBACK_API_URL`, `LLM_FALLBACK_API_KEY`, `LLM_FALLBACK_MODEL`).

### Ça ne marche pas

1. **« Installation à terminer »** s’affiche. Lis la ligne en gras :
   - « La base de la coloc n’est pas reliée » : l’étape 3 manque, ou le site n’a pas été redéployé depuis.
   - « Le jeton d’installation est mal formé » : le jeton est trop court ou contient un espace, un accent ou un symbole. Remplace-le, puis fais **Redeploy**.
2. **« Le lien d’installation est invalide. »** Le texte après `#creer=` ne correspond pas exactement à `COLOC_SETUP_TOKEN` : un espace ou un caractère en trop ou en moins, ou une variable changée sans **Redeploy**. Recopie le jeton depuis Vercel.
3. **La photo du ticket n’est pas lue** et le message « La lecture automatique est en attente de configuration. » apparaît : une variable `LLM_` manque, la clé ou le nom du modèle est faux, ou le site n’a pas été redéployé. En attendant, utilise **Saisir le ticket à la main**.

## Personnaliser la copie Git

Pour modifier le thème, les salles de bain et les réglages par défaut, édite `public/coloc.mjs`, puis lance `npm run config:sync`. Les réglages de ce fichier sont publics. Utilise des pseudos. Pour régénérer les icônes après un changement de marque, lance `python3 dev/mkicons.py public` sur un Mac où Google Chrome est installé.

Tu peux aussi soumettre ce prompt à un agent de code : « Lis AGENTS.md. Aide-moi à régler le nom, les pseudos, les tâches et les salles de bain de notre coloc. Lance les tests et montre le résultat dans la démo. »

Les installations déjà configurées dans le code peuvent garder le mode `COLOC_CODE`. Ce mode s’utilise sans `COLOC_SETUP_TOKEN`. En local, `npm run dev` utilise `demo-local` et des services simulés.

### Activer les rappels

Génère une paire de clés avec `node dev/vapid.mjs`. Renseigne `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et un `CRON_SECRET` aléatoire dans le projet. Sur l’iPhone, ouvre l’application depuis l’écran d’accueil et active les rappels dans **Ma semaine**. Le passage planifié utilise le fuseau UTC côté hébergement. La rotation et le calendrier suivent l’heure de Paris.

### Accès à la coloc

Cette fonction est facultative. Si tu l’utilises, renseigne `ACCESS_QR`, `ACCESS_BOX1`, `ACCESS_BOX2` et leurs libellés facultatifs dans les variables serveur. Utilise une image en data URL pour le QR : sur un Mac, `node dev/qr-env.mjs chemin/vers/qr.png` la prépare. Un profil autorisé est requis pour consulter ces informations. Ne stocke ces informations dans aucun fichier du dépôt.

## Développement

Pour vérifier l’installation avec deux sessions et des services simulés, lance `npm run dev:onboarding` et ouvre le lien affiché. Le serveur de test repart à zéro à chaque arrêt. Pour voir le message d’un jeton mal formé, lance `COLOC_SETUP_TOKEN=trop-court npm run dev`. Pour rejouer l’installation sans navigateur, lance `npm run simulate:install` : le script copie la dernière révision commitée, vérifie le jeton mal formé, la création, l’invitation et la première action d’un invité, sur une base simulée et sans service externe.

Le fichier `context.md` fournit les consignes génériques de l’assistant. Le contexte propre à un foyer doit venir de sa configuration privée côté serveur.

Le jeton peut aussi se générer avec `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`.

Le front est statique et les fonctions sont en JavaScript. Le navigateur et le serveur utilisent la même configuration. Chaque installation par lien conserve sa configuration dans sa base dédiée. Les blocs de logique de la démo sont mis à jour par `npm run browser:sync` lorsque les modules de `lib/` changent.

Le journal des tickets conserve les écritures et leurs annulations. Les montants sont calculés en centimes. Commun répartit la dépense entre tous les colocs, Partagé ajoute un produit au frigo, Perso laisse son coût à l’acheteur. La consommation est facultative.
