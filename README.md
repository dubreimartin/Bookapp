# Lectures — Mon carnet

Application personnelle de suivi de lecture, conçue d’abord pour iPhone (PWA).

## Fonctionnalités
- Bibliothèque avec recherche et filtres : lus, en cours, à lire.
- Ajout et modification de livres : auteur, pages, genre, statut, note, dates, couverture et impressions.
- Tableau de bord : livres terminés, pages lues, note moyenne et lectures par mois.
- Base de données locale IndexedDB : aucun compte, aucun serveur de données, aucune connexion nécessaire pour consulter et modifier le carnet.
- Export et import d'une sauvegarde JSON depuis l'onglet « Mon espace ».

## Stockage et sauvegardes
Les livres sont enregistrés dans le stockage du navigateur sur l'appareil utilisé. Ils ne sont pas synchronisés automatiquement entre plusieurs appareils. Évite d'effacer les données du site dans Safari et exporte régulièrement une sauvegarde depuis « Mon espace ». Pour transférer le carnet, importe le fichier JSON sur le nouvel appareil.

## Développement
```bash
npm install
npm run dev
```

## Publication gratuite avec GitHub Pages
Le dépôt contient un workflow GitHub Actions qui construit et publie automatiquement l'application à chaque mise à jour de la branche `main`.

L'application est publiée à l'adresse https://dubreimartin.github.io/Bookapp/.

## Installer sur iPhone
Ouvrir l'adresse dans Safari, toucher **Partager**, puis **Sur l'écran d'accueil**.
