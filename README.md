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

Sans variables Supabase, l'application démarre avec des livres de démonstration. Les changements ne sont alors pas synchronisés en ligne.

## Activer la sauvegarde en ligne
1. Créer un projet sur https://supabase.com/.
2. Dans **SQL Editor**, exécuter `supabase/schema.sql`.
3. Dans **Authentication > URL Configuration**, définir l'URL du site déployé comme Site URL et ajouter les URL locales/de prévisualisation autorisées.
4. Dans **Authentication > Providers > Email**, activer l'authentification par e-mail.
5. Copier `.env.example` vers `.env.local` et renseigner l'URL du projet et la clé publique anon/publishable.

## Déploiement
Importer ce dépôt GitHub dans Vercel, puis ajouter les variables `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` dans les paramètres du projet avant de déployer. Ajouter ensuite le domaine Vercel dans les URL autorisées de Supabase.

Ne jamais exposer une clé `service_role` dans le navigateur ou dans une variable `VITE_*`. Seule la clé publique est utilisée côté client ; les politiques RLS protègent les données.

## Installer sur iPhone
Une fois déployée en HTTPS : ouvrir l'adresse dans Safari, toucher **Partager**, puis **Sur l'écran d'accueil**.
