# Journal des modifications

## 1.0.0 — 21 décembre 2026

Première version publique (versions internes précédentes : 2.0 à 2.3).

### Nouveautés
- **Vidéos** : les adresses réelles sont lues dans les réponses de Pinterest (le lecteur n'expose qu'un flux `blob:`) ;
  la variante MP4 est déduite et vérifiée, avec repli sur la fiche du pin, puis assemblage du flux HLS en `.ts`.
- **Originaux vérifiés** : quand l'adresse « originals » est déduite d'une miniature, elle est vérifiée
  (et `.png` est essayé) avant le téléchargement — fini les fichiers en erreur.
- Boutons **⬇ Originaux** et **📦 ZIP originaux** dans la popup (aucune conversion, meilleure qualité).
- **Tout le board en ZIP** attend désormais la fin du défilement automatique avant de créer l'archive.
- Notifications et progression **dans la page Pinterest** (plus besoin de garder la popup ouverte).
- Réglage **Téléchargements simultanés** réellement appliqué aux lots.
- Le script de lecture des réponses est chargé dès le début de la page (plus de réponses manquées).
- Plus de domaines Pinterest pris en charge (.pt, .at, .se, .dk, .ie, .nz, .com.mx, .cl, .ph, .co.kr).

### Corrections
- **Archives ZIP corrompues** : l'en-tête de chaque fichier réservait deux fois la place du nom,
  ce qui décalait noms et contenus dans l'archive. Les ZIP sont maintenant valides (et datés).
- Une adresse fournie par l'API n'est plus remplacée par une adresse déduite du DOM.
- Galerie : les descriptions des pins sont affichées comme du texte (aucun HTML interprété),
  la touche Espace n'est plus bloquée après fermeture, <kbd>G</kbd> ferme la galerie.
- Popup : la grille ne clignote plus toutes les 3 secondes, « Tout sélectionner » met à jour le compteur
  (et sert aussi à tout désélectionner), réinjection automatique si l'onglet était ouvert avant l'installation.
- <kbd>Shift</kbd>+<kbd>D</kbd> utilise le format choisi dans les Réglages (original par défaut) au lieu de tout convertir en JPG.
- Le raccourci global passe de <kbd>Alt</kbd>+<kbd>D</kbd> (déjà utilisé par le navigateur pour la barre d'adresse)
  à <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>X</kbd>.
- Le bouton au survol affiche « HD » (et non « Save », qui se confondait avec l'enregistrement de Pinterest).
- Plus de fenêtres `alert()` : messages dans la page.
- Textes de la page Réglages traduits en français ; versions unifiées.
