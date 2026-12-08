# Enregistreur de formation

Extension Chrome Manifest V3 qui capture le son de l’onglet actif, sans utiliser le microphone, et suit les événements des vidéos HTML5.

## Fonctionnement

1. Ouvrir la vidéo de formation dans Chrome.
2. Cliquer sur l’extension **Enregistreur de formation**.
3. Donner un nom à l’enregistrement et cliquer sur **Démarrer une session**.
4. La capture suit automatiquement la lecture et la pause de la vidéo.
5. À la fin de la vidéo, l’enregistrement se finalise automatiquement. Il est aussi possible de cliquer sur **Arrêter et exporter en MP3**.
6. Choisir l’emplacement du fichier MP3.

Le son de l’onglet continue d’être diffusé pendant la capture. Le microphone n’est pas utilisé.

## Installation (mode développeur)

1. Télécharger le dépôt en ZIP et le décompresser.
2. Ouvrir `chrome://extensions` dans Chrome.
3. Activer **Mode développeur**.
4. Cliquer sur **Charger l’extension non empaquetée**.
5. Sélectionner le dossier qui contient `manifest.json`.
6. Épingler l’extension si souhaité.

Après chaque mise à jour du dépôt, retourner dans `chrome://extensions` et cliquer sur le bouton d’actualisation de l’extension.

## Compatibilité et limites de la première version

- Chrome 116 ou plus récent.
- La synchronisation repose sur les événements HTML5 `play`, `pause` et `ended`. Elle fonctionne avec les lecteurs vidéo HTML5 accessibles dans la page.
- Certains lecteurs intégrés dans des iframes, certaines plateformes protégées (DRM) ou des lecteurs qui ne reposent pas sur une balise vidéo HTML5 peuvent ne pas exposer leur état à l’extension.
- La capture audio est celle de l’onglet sélectionné au démarrage. Garder cet onglet ouvert pendant la session.
- La conversion MP3 est effectuée localement dans le navigateur avec LAMEjs. Les longues sessions demandent de la mémoire, car le fichier MP3 est assemblé avant son téléchargement.

## Bibliothèque tierce

L’encodage MP3 utilise [LAMEjs](https://github.com/zhuker/lamejs). Voir `vendor/LAME-NOTICE.txt` pour les informations de licence et d’attribution.

## Transcription en Markdown (version 1.1.0)

1. Exporte d’abord ton enregistrement en MP3.
2. Ouvre l’extension puis **Transcrire un MP3 en Markdown**.
3. Sélectionne le MP3 et saisis une clé API OpenAI.
4. Clique sur **Transcrire en français**, relis le résultat puis télécharge le fichier `.md`.

La transcription utilise le modèle `gpt-transcribe` via l’API OpenAI. La clé API n’est pas sauvegardée par l’extension. Le fichier audio est envoyé à OpenAI. La limite actuelle de l’API est de 25 Mo par fichier ; les fichiers plus volumineux doivent être découpés avant l’envoi. La sortie Markdown contient la transcription intégrale et des consignes pour demander ensuite à une IA de la transformer en fiche de cours structurée.

Une clé API OpenAI est distincte d’un abonnement ChatGPT et son utilisation peut être facturée selon les tarifs API.
