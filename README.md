<p align="center">
  <img src="icon128.png" width="96" alt="Pinterest Export Pro">
</p>

<h1 align="center">Pinterest Export Pro</h1>

<p align="center">
  Téléchargez pins, boards entiers et vidéos Pinterest en haute définition —<br>
  fichier original, JPG, PNG, WebP, MP4 ou archive ZIP. <b>100 % local</b> : aucun serveur, aucun compte.
</p>

<p align="center">
  <img alt="Version" src="https://img.shields.io/badge/version-1.0.1-e60023">
  <img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-111111">
  <img alt="Navigateurs" src="https://img.shields.io/badge/Chrome%20%7C%20Edge%20%7C%20Brave-compatible-ff4d6a">
  <img alt="Licence MIT" src="https://img.shields.io/badge/licence-MIT-22c55e">
</p>

<p align="center">
  <img src="docs/screenshots/01-bouton-au-survol.png" alt="Bouton HD au survol d'un pin" width="820">
</p>

> *Les captures d'écran de ce guide sont faites sur une page de démonstration avec des images fictives.
> Sur Pinterest, le bouton apparaît au même endroit : à droite de chaque pin, sous « Enregistrer ».*

---

## Sommaire

- [Fonctionnalités](#-fonctionnalités)
- [Installation (5 minutes)](#-installation-5-minutes)
- [Utilisation](#-utilisation)
- [Raccourcis clavier](#️-raccourcis-clavier)
- [Réglages](#️-réglages)
- [Où vont les fichiers ?](#-où-vont-les-fichiers-)
- [Confidentialité et permissions](#-confidentialité-et-permissions)
- [Problèmes fréquents](#-problèmes-fréquents)
- [Mettre à jour](#-mettre-à-jour)
- [Pour les développeurs](#️-pour-les-développeurs)
- [Usage responsable](#️-usage-responsable)
- [English](#-english)

---

## ✨ Fonctionnalités

| | |
|---|---|
| ⬇️ **Un clic par pin** | Bouton **HD** au survol de chaque pin : le **fichier d'origine** en pleine résolution. |
| 🖼️ **Vrai format conservé** | Un original PNG reste un PNG, un GIF reste animé. Conversion JPG / PNG / WebP possible. |
| 📚 **Épingles à plusieurs pages** | Épingles « idée » et carrousels : **toutes** les images et tous les clips, pas seulement le premier. |
| 🎬 **Vidéos** | Vidéos en **MP4** ; si Pinterest ne propose qu'un flux de streaming, il est assemblé en `.ts` (lisible avec VLC). |
| 📋 **Boards complets** | Défilement automatique jusqu'au bout du board, puis téléchargement de tous les pins en **une archive ZIP**. |
| 🗂️ **Galerie** | Touche <kbd>G</kbd> : toutes les vignettes de la page, cochez celles à télécharger. |
| 📦 **Lots et ZIP** | Toutes les images de la page (originaux ou convertis), toutes les vidéos, ou des archives ZIP. |
| 📄 **Export d'adresses** | Liste des liens de tous les pins détectés dans un fichier texte. |
| ⚙️ **Nommage et rythme** | Modèle de nom de fichier, téléchargements simultanés, délai entre fichiers. |
| 🌍 **Tous les domaines** | pinterest.com, .fr, .de, .co.uk, .ca, .es, .it, .pt, .ch, .jp, .com.au, .com.mx… |

---

## 📥 Installation (5 minutes)

L'extension n'est pas (encore) sur le Chrome Web Store : on l'installe en « mode développeur ».
C'est officiel, gratuit et sans risque — Chrome le propose pour les extensions téléchargées hors boutique.

### 1. Télécharger

- **Méthode conseillée :** ouvrez la page [**Releases**](https://github.com/iamfkmpro2024/pinterest-export-pro/releases/latest)
  et téléchargez **`pinterest-export-pro-v1.0.1.zip`**.
- *Autre méthode :* en haut de cette page, bouton vert **Code** → **Download ZIP**.

### 2. Installer

1. Ouvrez **`chrome://extensions`** dans la barre d'adresse (ou **`edge://extensions`** dans Edge).
2. Activez **Mode développeur** (en haut à droite ; colonne de gauche dans Edge).
3. Décompressez le ZIP : clic droit → **Extraire tout…** Rangez le dossier obtenu dans un endroit stable
   (par exemple `Documents\Extensions\`) : **le navigateur l'utilise en permanence, ne le supprimez pas.**
4. Cliquez sur **Charger l'extension non empaquetée** (dans Edge : **Charger l'extension décompressée**)
   et choisissez ce dossier, celui qui contient directement `manifest.json`.

<p align="center"><img src="docs/screenshots/00-chrome-extensions.png" alt="Page chrome://extensions avec le mode développeur activé" width="820"></p>

### 3. Épingler l'icône

Icône puzzle 🧩 à droite de la barre d'adresse → épingle 📌 à côté de **Pinterest Export Pro**.

| Navigateur | Adresse | Remarque |
|---|---|---|
| **Microsoft Edge** | `edge://extensions` | « Mode développeur » est dans la colonne de gauche ; le bouton s'appelle « Charger l'extension décompressée » |
| **Brave** | `brave://extensions` | Même procédure que Chrome |
| **Opera** | `opera://extensions` | Même procédure que Chrome |

> Version minimale : Chrome / Edge **111**.

---

## 🚀 Utilisation

### Le bouton sur chaque pin

Ouvrez Pinterest et survolez un pin : un bouton apparaît à droite, sous « Enregistrer ». Il annonce ce qu'il va télécharger :

| Bouton | Ce qui est enregistré |
|---|---|
| **⬇ HD** | L'image d'origine, en pleine résolution |
| **⬇ MP4** | La vidéo |
| **⬇ GIF** | Le GIF animé |
| **⬇ 4 fichiers** | Une épingle à plusieurs pages ou un carrousel : **toutes** les images et tous les clips, numérotés dans l'ordre |

| Une image | Une épingle en 4 pages |
|:---:|:---:|
| <img src="docs/screenshots/02-bouton-zoom.png" alt="Bouton HD sous Enregistrer" width="264"> | <img src="docs/screenshots/07-plusieurs-pages.png" alt="Bouton 4 fichiers sur une épingle à plusieurs pages" width="264"> |

Le même bouton est présent sur la page d'une épingle ouverte, sur la grande image ou la vidéo.

Pendant un lot, la progression s'affiche en bas de la page :

<p align="center"><img src="docs/screenshots/03-progression-lot.png" alt="Progression d'un téléchargement par lot" width="820"></p>

### La fenêtre de l'extension

| 📍 Page actuelle | 📋 Board | ⚡ Atouts |
|:---:|:---:|:---:|
| <img src="docs/screenshots/popup-current.png" width="260" alt="Onglet Page actuelle"> | <img src="docs/screenshots/popup-board.png" width="260" alt="Onglet Board"> | <img src="docs/screenshots/popup-features.png" width="260" alt="Onglet Atouts"> |
| Compteurs, **scan profond**, sélection de pins, toutes les images (originaux / JPG / PNG / WebP), **ZIP**, vidéos | **Tout le board en ZIP** (défilement automatique), export des adresses en TXT | Rappel des fonctions, réglages, mode d'emploi |

- **Scanner profond** : fait défiler la page pour charger un maximum de pins.
- **Tout sélectionner / Télécharger la sélection** : cochez des pins dans la grille de la popup.
- **⬇ Originaux** : les fichiers d'origine, sans conversion (meilleure qualité).

### Télécharger un board entier

1. Ouvrez le board (ou une section).
2. Popup → onglet **📋 Board** → **Télécharger tout le board en ZIP**.
3. L'extension fait défiler le board jusqu'au bout, puis crée l'archive. La progression s'affiche sur la page.

### La galerie (touche G)

Toutes les vignettes de la page. Cliquez pour cocher, <kbd>Espace</kbd> pour tout sélectionner, puis **Télécharger**.
<kbd>G</kbd> ou <kbd>Échap</kbd> pour fermer.

<p align="center"><img src="docs/screenshots/04-galerie.png" alt="Galerie de sélection" width="820"></p>

### Vidéos

Sur un pin vidéo, le bouton affiche **MP4** et télécharge la vidéo avec le son.
Beaucoup de vidéos Pinterest sont en réalité des épingles « idée » faites de **plusieurs clips** : l'extension les enregistre tous.
Quand Pinterest ne fournit qu'un flux de streaming (HLS), l'extension assemble la vidéo en un fichier **`.ts`**,
lisible avec [VLC](https://www.videolan.org/) ou convertible en MP4.

<p align="center"><img src="docs/screenshots/05-pin-video.png" alt="Page d'un pin vidéo" width="820"></p>

---

## ⌨️ Raccourcis clavier

| Touche | Action | Où |
|---|---|---|
| <kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>X</kbd> | Télécharger le pin survolé | Sur Pinterest |
| <kbd>G</kbd> | Ouvrir / fermer la galerie | Sur Pinterest |
| <kbd>Shift</kbd> + <kbd>D</kbd> | Télécharger toutes les images de la page (format des Réglages) | Sur Pinterest |

Le raccourci global se modifie dans **`chrome://extensions/shortcuts`**.
<kbd>G</kbd> et <kbd>Shift</kbd>+<kbd>D</kbd> sont ignorés quand vous écrivez dans un champ (recherche, commentaire).

---

## ⚙️ Réglages

Popup → **⚙️ Réglages**. Les changements s'appliquent immédiatement aux onglets Pinterest ouverts.

<p align="center"><img src="docs/screenshots/06-reglages.png" alt="Page des réglages" width="560"></p>

| Réglage | Effet |
|---|---|
| Afficher le bouton au survol | Affiche ou masque le bouton de téléchargement sur les pins |
| Inclure la description dans le nom | Ajoute le titre du pin devant le nom du fichier |
| Modèle de nom | `{index}` (numéro sur 3 chiffres) et `{id}` (identifiant du pin) — défaut `pinterest-{index}` |
| Format des images | Original (sans conversion), JPG 92 %, PNG ou WebP — pour le bouton HD, le raccourci et <kbd>Shift</kbd>+<kbd>D</kbd> |
| Téléchargements simultanés | 1 à 10 fichiers en parallèle dans les lots (3 par défaut) |
| Délai entre téléchargements | Pause entre deux fichiers d'un lot (300 ms par défaut) |

---

## 📁 Où vont les fichiers ?

- Les **fichiers d'origine** (bouton HD, lots « Originaux », vidéos MP4) vont dans **Téléchargements → `Pinterest`**.
- Les fichiers **créés par l'extension** (images converties, archives ZIP, vidéos `.ts`, export TXT) arrivent directement dans **Téléchargements**.

Le lien **📂 Dossier** de la popup ouvre le dossier de téléchargement.

---

## 🔒 Confidentialité et permissions

- **Aucune donnée ne quitte votre ordinateur** : pas de serveur, pas d'analytics, pas de compte.
- L'extension ne lit que les pages Pinterest et ce que Pinterest envoie déjà à votre navigateur.

| Permission | Pourquoi |
|---|---|
| Sites Pinterest | Afficher le bouton et lire l'adresse des images et vidéos |
| `*.pinimg.com` | Vérifier qu'un fichier d'origine existe avant de le télécharger, et le lire pour les ZIP |
| `downloads` | Enregistrer les fichiers dans votre dossier Téléchargements |
| `storage` | Garder vos réglages |
| `scripting`, `activeTab` | Réactiver l'extension dans un onglet Pinterest ouvert avant l'installation |

Détails : [PRIVACY.md](PRIVACY.md).

---

## ❓ Problèmes fréquents

**Le bouton HD n'apparaît pas.**
Rechargez la page Pinterest (<kbd>F5</kbd>). Vérifiez aussi que *Afficher le bouton au survol* est activé dans les Réglages.

**Le compteur de la popup reste à 0.**
Faites défiler la page pour charger des pins, ou cliquez sur **Scanner profond**.

**Une vidéo est enregistrée en `.ts` et non en `.mp4`.**
Pinterest ne propose que le streaming pour cette vidéo. Le fichier `.ts` se lit avec VLC ; pour un MP4 :
`ffmpeg -i video.ts -c copy video.mp4`.

**« Le fichier manifeste est manquant ou illisible ».**
Sélectionnez le dossier qui contient directement `manifest.json`.

**Chrome affiche « Désactivez les extensions en mode développeur ».**
Simple rappel pour les extensions installées hors boutique : fermez-le, l'extension continue de fonctionner.

**Pinterest a changé et quelque chose ne marche plus.**
Ouvrez une [issue](https://github.com/iamfkmpro2024/pinterest-export-pro/issues) en décrivant la page concernée.

---

## 🔄 Mettre à jour

1. Téléchargez la nouvelle version depuis [Releases](https://github.com/iamfkmpro2024/pinterest-export-pro/releases).
2. Décompressez-la et remplacez le contenu de votre dossier par les nouveaux fichiers.
3. Dans `chrome://extensions`, cliquez sur ↻ (**Recharger** dans Edge) sur la carte de l'extension, puis rechargez Pinterest. Vos réglages sont conservés.

---

## 🛠️ Pour les développeurs

Extension **Manifest V3** en JavaScript pur, sans compilation.

```
manifest.json    déclaration de l'extension
injected.js      lit les réponses JSON de Pinterest (contexte de la page) → adresses des originaux et des vidéos
content.js       scan des pins, bouton au survol, galerie, lots, ZIP, assemblage HLS
background.js    service worker : téléchargements, vérification des adresses
popup.html/js    fenêtre de l'extension
options.html/js  page Réglages
docs/brand/      logos en haute définition (non utilisés par l'extension)
```

Pour tester une modification : `chrome://extensions` → ↻ sur la carte, puis rechargez Pinterest.
Contributions bienvenues : *issues* et *pull requests*.

---

## ⚖️ Usage responsable

Pinterest Export Pro est un outil **indépendant**, non affilié à Pinterest.
Les images et vidéos de Pinterest appartiennent à leurs auteurs : téléchargez uniquement ce que vous avez le droit d'enregistrer
(usage personnel, inspiration, vos propres pins), et respectez les [conditions d'utilisation de Pinterest](https://policy.pinterest.com/fr/terms-of-service).

## 📄 Licence

[MIT](LICENSE) © 2026 FKMPro

---

## 🇬🇧 English

**Pinterest Export Pro** is a free, open-source Chrome / Edge extension (Manifest V3) that downloads Pinterest pins,
whole boards and videos in full resolution — original file, JPG, PNG, WebP, MP4 or ZIP — **entirely in your browser**
(no server, no account). The interface is in French.

**Install:** download `pinterest-export-pro-v1.0.1.zip` from [Releases](https://github.com/iamfkmpro2024/pinterest-export-pro/releases/latest),
unzip it, open `chrome://extensions`, enable **Developer mode**, click **Load unpacked** and select the folder that contains `manifest.json`.

**Use:** hover a pin and click **HD**; press <kbd>G</kbd> for the gallery; use the popup for bulk downloads, ZIP archives and whole boards.
Only download content you have the right to save.
