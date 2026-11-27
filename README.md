# BagneOps Starter

Une application mobile pour organiser sa coloc. La version de démo s’appelle **ColocOps**. Vous pouvez changer le nom, les membres, les tâches et la couleur en adaptant la configuration à votre propre logement.

- **Ma semaine** affiche la tâche de chacun, la salle de bain et les disponibilités.
- **Coloc** montre le planning commun et qui dîne ce soir.
- **Facility** gère la liste de courses, les essentiels, les tickets, le frigo et les soldes.
- **Ops internes** regroupe les activités et les réparations.
- **Assistant** répond à partir du planning et des courses. Un LLM facultatif ajoute la conversation libre et la lecture de tickets photo.

## Créer sa copie

1. Sur GitHub, clique **Use this template → Create a new repository**. Choisis un dépôt privé si tu souhaites y garder les réglages de ta coloc.
2. Clone ton dépôt sur ta machine. Il faut Node.js 22 ou supérieur pour lancer les commandes de développement.
3. Ouvre le dossier dans ton agent de code et colle ce message.

> Lis AGENTS.md et personnalise cette application pour ma coloc. Demande-moi le nom de l’app, nos pseudos, nos tâches de ménage et les salles de bain à faire tourner. Propose des réglages pour les choix que je n’ai pas encore faits. Mets la configuration à jour, lance les tests et montre-moi la démo à la taille d’un iPhone.

Tu peux aussi éditer **public/coloc.mjs** directement. L’app accepte de **3 à 6 membres** avec un poste principal par personne. Chaque salle de bain peut tourner séparément. Les champs sont publics sur le site, utilise des pseudos. Après la première synchronisation, conserve l’ordre des membres et les identifiants des salles de bain.

## Essayer en local

```sh
npm run config:sync
npm run demo
```

Ouvre **http://127.0.0.1:8780**, choisis un profil dans **Ma semaine**, puis ajoute un article dans **Facility**. Dans **Tickets et soldes**, ouvre **Ajouter un ticket** pour essayer le ticket fictif. Les changements de la démo restent dans le navigateur.

`npm run dev` lance le serveur de test avec une base en mémoire et un LLM simulé. Il permet d’essayer la synchro entre deux sessions sans compte ni clé. Le code local par défaut est `demo-local`. `npm test` vérifie la configuration, la logique partagée et les parcours serveur avec des données fictives.

## Mettre en ligne pour sa coloc

1. Importe la copie GitHub dans un projet **Vercel** de ton compte. Choisis le préréglage **Other**. Le répertoire publié `public/` est déjà configuré.
2. Crée une base **Upstash Redis** pour ce déploiement. Ajoute `UPSTASH_REDIS_REST_URL` et `UPSTASH_REDIS_REST_TOKEN` dans les variables serveur du projet.
3. Configure un `COLOC_CODE` long et aléatoire, puis redéploie. Garde ce code dans la coloc. Il contrôle l’accès aux données partagées. Chaque personne choisit son profil dans l’application.
4. Sur iPhone, ouvre le site dans Safari et ajoute-le à l’écran d’accueil. Choisis deux profils sur deux appareils et vérifie qu’un article ajouté sur l’un apparaît sur l’autre après la synchronisation.

Chaque copie doit avoir sa propre base. Le dépôt Git et le fichier de configuration ne contiennent que des paramètres publics. Le fichier `.env.example` répertorie les noms des variables sans valeurs.

### Activer le LLM

Renseigne **LLM_API_URL**, **LLM_API_KEY** et **LLM_MODEL**. L’URL HTTPS est la base de l’API avant `/chat/completions`. Le fournisseur doit accepter les messages au format chat et les sorties JSON Schema. Pour lire les photos, sélectionne aussi un modèle qui accepte les images JPEG. Une seconde configuration est possible via les variables **LLM_FALLBACK_…**. Les quotas et conditions dépendent de ton fournisseur.

Teste la configuration dans l’onglet Assistant avec « Teste les fournisseurs ». Avec ou sans LLM, l’application garde la saisie manuelle des tickets et les commandes courantes du chat. Une photo importée pour la lecture est transmise au fournisseur configuré. Seul le ticket relu et validé entre dans les comptes. Pour personnaliser le ton, édite `context.md` avec des exemples qui peuvent être envoyés au fournisseur.

### Activer les rappels

Génère une paire de clés avec `node dev/vapid.mjs`. Renseigne `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et un `CRON_SECRET` aléatoire dans le projet. Sur l’iPhone, ouvre l’application depuis l’écran d’accueil et active les rappels dans **Ma semaine**. Le passage planifié utilise le fuseau UTC côté hébergement. La rotation et le calendrier suivent l’heure de Paris.

### Accès à la coloc

Cette fonction est facultative. Si tu l’utilises, renseigne `ACCESS_QR`, `ACCESS_BOX1`, `ACCESS_BOX2` et leurs libellés facultatifs dans les variables serveur. Utilise une image en data URL pour le QR. Le code coloc est requis pour la consulter. Ne stocke ces informations dans aucun fichier du dépôt.

## Développement

Le front est statique et les fonctions sont en JavaScript. Le navigateur et le serveur utilisent la même configuration. Les blocs de logique de la démo sont mis à jour par `npm run browser:sync` lorsque les modules de `lib/` changent.

Le journal des tickets conserve les écritures et leurs annulations. Les montants sont calculés en centimes. Commun répartit la dépense entre tous les colocs, Partagé ajoute un produit au frigo, Perso laisse son coût à l’acheteur. La consommation est facultative.
