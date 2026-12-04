# Carnet REX

Carnet privé pour retrouver et réutiliser les connaissances issues de projets et de situations de travail. L’interface est en français et s’utilise sur ordinateur ou sur mobile.

## Enregistrer et retrouver une connaissance

Crée une fiche depuis son espace projet. Renseigne le type, la nature de l’information, le niveau de preuve et la confiance séparément. Les modèles de saisie proposent des indications selon le type choisi. Pour relier deux fiches, sélectionne la fiche associée dans le formulaire. Le lien apparaît dans les deux fiches.

Le tableau de bord rassemble les révisions dues, les erreurs, les décisions réutilisables, les sujets à approfondir et les actions. Une révision apparaît à son échéance dans le carnet. « Ajouter au calendrier » télécharge un événement à importer dans le calendrier de ton choix.

La matrice rapproche des domaines, compétences, tâches, tags et liens entre projets. Tu peux aussi saisir des mots-clés pour un projet nouveau. Chaque résultat affiche les raisons de la correspondance.

Le registre des décisions conserve toutes les versions. Pour revenir au contenu d’une ancienne version, sélectionne « Reprendre dans une nouvelle version ». L’archivage se fait depuis le champ Statut.

## Déployer sur ses comptes

1. Crée un projet Supabase dédié, puis exécute [la migration](supabase/001_carnet_rex.sql) une fois dans son SQL Editor. Les tables des fiches et versions restent dans un schéma privé. Les trois fonctions accessibles via l’API vérifient le compte et limitent les opérations à ses fiches.
2. Dans **Authentication → Users**, crée un utilisateur confirmé avec ton adresse et un mot de passe que tu choisis. Dans le SQL Editor, relève son UUID dans **Authentication → Users**, puis exécute :

   ```sql
   insert into rex_private.members (user_id)
   values ('COLLER-ICI-L-UUID-DE-TON-UTILISATEUR'::uuid)
   on conflict do nothing;
   ```

   Le carnet ne propose aucune inscription publique. Tu peux désactiver les nouvelles inscriptions dans les paramètres Auth du projet.
3. Dans [docs/config.js](docs/config.js), saisis l’URL du projet et sa clé **Publishable** (`sb_publishable_…`). Cette clé est destinée au navigateur. Les mots de passe et les clés secrètes Supabase restent en dehors du dépôt. Si tu utilises un domaine API Supabase personnalisé, ajoute aussi son origine à `connect-src` dans [docs/index.html](docs/index.html).
4. Dans **Settings → Pages** du dépôt GitHub, sélectionne **Deploy from a branch**, puis **main** et **/docs**. Ouvre l’adresse HTTPS affichée après publication. Tu peux également héberger le contenu de `docs/` chez un autre hébergeur statique HTTPS.
5. Connecte-toi avec l’utilisateur du projet et crée une fiche d’essai. Ouvre le même lien dans une session de navigateur privée et vérifie que le formulaire de connexion s’affiche.

L’interface est publique sur GitHub Pages. Les fiches, l’historique et l’autorisation des comptes se trouvent dans Supabase. L’application fonctionne avec ces deux services sous tes comptes.

## Sauvegarder et migrer

Dans **Import / export**, télécharge le JSON pour conserver l’intégralité des fiches, leurs liens et leurs anciennes versions. L’export CSV contient les mêmes versions et peut être ouvert dans un tableur. Le format prend en charge les accents, les champs multilignes et les liens entre fiches. Les fichiers téléchargés contiennent le texte du carnet et se conservent dans un emplacement privé.

Dans un nouveau projet Supabase, installe la migration, crée et autorise ton compte, puis raccorde le site au nouveau projet. Connecte-toi et importe le JSON. Vérifie le nombre de fiches et de versions, puis ouvre quelques liens et anciennes versions. Un import identique ne duplique rien. Les imports divergents sont refusés.

## Vérifier et développer

L’interface est en HTML, CSS et JavaScript, sans dépendance de construction. Un serveur statique local ouvert sur `docs/` suffit pour les essais. Avec une configuration Supabase vide, le carnet propose une démonstration temporaire avec des fiches fictives.

- `npm test` pour la validation des fiches, la matrice, les filtres et les aller-retour JSON et CSV.
- [tests/autorisation.sql](tests/autorisation.sql) pour vérifier les droits, l’historique et les imports. Le test utilise une transaction annulée.
