# Enregistreur de formation

Extension Chrome Manifest V3 qui capture le son de l’onglet actif, sans utiliser le microphone, et suit les événements des vidéos HTML5.

## Enregistrement

1. Ouvrir la vidéo de formation dans Chrome.
2. Cliquer sur l’extension **Enregistreur de formation**.
3. Donner un nom à l’enregistrement et cliquer sur **Démarrer une session**.
4. La capture suit automatiquement la lecture et la pause de la vidéo.
5. À la fin de la vidéo, l’enregistrement se finalise automatiquement. Il est aussi possible de cliquer sur **Arrêter et exporter en MP3**.
6. Choisir l’emplacement du fichier MP3.

Le son de l’onglet continue d’être diffusé pendant la capture. Le microphone n’est pas utilisé.

## Installation de l’extension

1. Télécharger le dépôt en ZIP et le décompresser.
2. Ouvrir `chrome://extensions` dans Chrome.
3. Activer **Mode développeur**.
4. Cliquer sur **Charger l’extension non empaquetée**.
5. Sélectionner le dossier qui contient `manifest.json`.
6. Après chaque mise à jour, cliquer sur **Actualiser** sur la carte de l’extension.

## Transcription locale en Markdown (version 1.2.0)

La transcription est effectuée sur le PC avec **faster-whisper**, sans clé API et sans envoyer l’audio à un service externe.

### Première installation

1. Installer Python 3.10 ou plus récent depuis https://www.python.org/downloads/windows/ (cocher **Add Python to PATH** pendant l’installation).
2. Dans le dossier du dépôt, double-cliquer sur `demarrer-transcription.bat`.
3. Le script crée un environnement Python et installe les dépendances.
4. Au premier lancement, le modèle multilingue `small` de Whisper est téléchargé (environ 500 Mo). Cette étape nécessite Internet et ne sera normalement pas répétée.

Laisser la fenêtre noire ouverte pendant la transcription. Le serveur n’écoute que sur l’ordinateur local (`127.0.0.1`).

### Utilisation

1. Démarrer `demarrer-transcription.bat` et laisser sa fenêtre ouverte.
2. Ouvrir l’extension Chrome et choisir **Transcrire un MP3 en Markdown**.
3. Sélectionner le MP3, puis cliquer sur **Transcrire en français**.
4. Relire le résultat et télécharger le fichier `.md`.

Une fois le modèle téléchargé, la reconnaissance vocale s’effectue localement. La vitesse dépend du processeur et de la durée du fichier. Le modèle `small` privilégie un compromis entre qualité et vitesse ; il peut être remplacé par `base` (plus rapide, moins précis) ou `medium` (plus précis, plus lourd) dans `server.py`.

## Dépannage

- Si l’extension indique que le moteur local est introuvable, lancer `demarrer-transcription.bat` et garder la fenêtre ouverte.
- Si Python n’est pas reconnu, réinstaller Python en cochant **Add Python to PATH**.
- Le premier téléchargement du modèle nécessite une connexion Internet.

## Compatibilité et limites

- Chrome 116 ou plus récent.
- La synchronisation de l’enregistrement repose sur les événements HTML5 `play`, `pause` et `ended`. Certains lecteurs intégrés dans des iframes ou protégés par DRM peuvent ne pas exposer leur état.
- La capture audio est celle de l’onglet sélectionné au démarrage. Garder cet onglet ouvert pendant la session.
- La conversion MP3 est effectuée localement dans le navigateur avec LAMEjs. Les longues sessions demandent de la mémoire.

## Bibliothèque tierce

L’encodage MP3 utilise [LAMEjs](https://github.com/zhuker/lamejs). Voir `vendor/LAME-NOTICE.txt` pour les informations de licence et d’attribution.
