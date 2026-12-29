# Lectures — Mon carnet

Application personnelle de suivi de lecture, conçue d’abord pour iPhone (PWA).

## Première version
- Bibliothèque avec recherche et filtres : lus, en cours, à lire.
- Ajout et modification de livres : auteur, pages, genre, statut, note, dates, couverture et impressions.
- Tableau de bord : livres terminés, pages lues, note moyenne et lectures par mois.
- Connexion privée par lien magique e-mail avec Supabase.
- Données isolées par compte grâce à Row Level Security.

## Développement
```bash
npm install
npm run dev
```

Sans variables Supabase, l'application démarre avec des livres de démonstration. Dans ce mode provisoire, les changements ne sont pas enregistrés de façon durable.

## Publication gratuite avec GitHub Pages
Le dépôt contient un workflow GitHub Actions qui construit et publie automatiquement l'application à chaque mise à jour de la branche `main`.

1. Ouvrir les paramètres du dépôt : **Settings > Pages**.
2. Dans **Build and deployment > Source**, sélectionner **GitHub Actions**.
3. Ouvrir l'onglet **Actions** et vérifier que le workflow **Deploy Bookapp to GitHub Pages** se termine avec succès.
4. L'application sera disponible à l'adresse https://dubreimartin.github.io/Bookapp/.

## Activer la sauvegarde privée en ligne
GitHub Pages héberge les fichiers de l'application, mais ne fournit pas de base de données. Pour sauvegarder les livres et activer la connexion privée, il faut une base de données telle que Supabase :
1. Créer un projet sur https://supabase.com/.
2. Dans **SQL Editor**, exécuter `supabase/schema.sql`.
3. Dans **Authentication > URL Configuration**, définir l'URL GitHub Pages comme Site URL et ajouter cette même URL dans Redirect URLs.
4. Dans **Authentication > Providers > Email**, activer l'authentification par e-mail.
5. Renseigner `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` comme variables de build GitHub Actions, puis les injecter dans la commande de build du workflow (voir les prochaines étapes de configuration).

Ne jamais exposer une clé `service_role` dans le navigateur ou dans une variable `VITE_*`. Seule la clé publique anon/publishable est utilisée côté client ; les politiques RLS protègent les données.

## Installer sur iPhone
Une fois publiée en HTTPS : ouvrir l'adresse dans Safari, toucher **Partager**, puis **Sur l'écran d'accueil**.
