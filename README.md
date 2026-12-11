# Enregistreur de formation

Extension Chrome Manifest V3 qui enregistre le son ou l’image et le son d’un onglet Chrome. La capture n’utilise pas le microphone.

## Récupération des sources originales (version expérimentale 1.7.0)

Le bouton **Analyser les sources** inspecte les éléments audio/vidéo et les ressources réseau visibles par la page.

- Les fichiers directs (MP4, WebM, MP3, M4A, etc.) peuvent être téléchargés depuis la liste.
- Les playlists HLS VOD complètes non chiffrées, terminées par `#EXT-X-ENDLIST` et contenant des segments MPEG-TS (`.ts`), peuvent être récupérées directement sans lire la vidéo en temps réel. La récupération accepte désormais les playlists HLS standard sans signature spécifique, tout en conservant le traitement des URL signées de PhysioLearning. Les segments sont assemblés dans l’ordre en un fichier `.ts`.
- Vimeo peut exposer des fichiers MP4 ou des playlists HLS selon la vidéo, le compte et les réglages du lecteur. La récupération dépend de l’accessibilité réelle de la source.
- YouTube utilise généralement des flux adaptatifs via Media Source Extensions. L’extension ne reconstitue pas automatiquement ces flux : utiliser la capture audio/vidéo de l’onglet.
- Les flux DASH sont détectés, mais leur téléchargement n’est pas encore pris en charge.
- Les flux utilisant des URL blob:, Media Source Extensions, des segments masqués, des cookies ou des signatures spécifiques peuvent ne pas être récupérables par cette méthode.
- Les playlists HLS chiffrées (`#EXT-X-KEY`), les segments fMP4 (`#EXT-X-MAP`), les flux DASH (détection uniquement) et les contenus protégés par DRM ne sont pas pris en charge. Aucun contournement DRM n’est effectué.
- Le téléchargement dépend de l’accès du navigateur aux playlists et aux segments (session, cookies, URL signées et règles du serveur).
- Si aucune source directe exploitable n’est trouvée, utiliser la capture audio ou vidéo habituelle.

La détection n’est pas une garantie que le serveur autorisera le téléchargement. Le flux vidéo HLS assemblé est exporté en MPEG-TS (`.ts`). Pour les flux MPEG-TS contenant une piste AAC ADTS non chiffrée, le bouton « Extraire l’audio (.aac) » démultiplexe la piste audio et l’exporte en AAC sans réencodage. La sortie audio est donc un fichier `.aac`, pas un MP3. Le lien peut expirer ou exiger un contexte de session que Chrome ne transmet pas au téléchargement.

## Téléchargement de podcasts (version 1.8.2)

- Coller l’adresse d’un flux RSS ou Atom dans la section « Télécharger un podcast ».
- L’extension lit les épisodes et repère les fichiers audio publiés dans les balises `enclosure` RSS ou les liens d’enclosure Atom.
- Tous les épisodes présents dans le flux sont affichés, sans plafond artificiel de 60 entrées. Chaque épisode peut être téléchargé séparément dans son format d’origine, sans réencodage. Les extensions MP3, M4A, M4B, AAC, OGG, OPUS, WAV et FLAC sont reconnues.
- Le bouton « Analyser les sources » repère aussi les liens RSS/Atom déclarés par certaines pages web de podcasts et charge le premier flux trouvé.
- Podcast Addict est une application Android : l’extension Chrome ne lit pas directement sa base de données ni son interface. Il faut coller l’URL RSS du podcast.
- Certains serveurs refusent les requêtes cross-origin ou imposent une authentification. Dans ce cas, le flux ne pourra pas être lu depuis l’extension. Les liens audio protégés, payants ou chiffrés ne sont pas contournés.

## Enregistrement audio

1. Ouvrir la vidéo ou la source audio dans Chrome.
2. Cliquer sur l’extension **Enregistreur de formation**.
3. Donner un nom à l’enregistrement et cliquer sur **Démarrer l’enregistrement audio**.
4. La capture suit automatiquement la lecture et la pause de la vidéo HTML5.
5. Cliquer sur **Arrêter et enregistrer le MP3** pour terminer.
6. Choisir l’emplacement du fichier MP3.

Le son de l’onglet continue d’être diffusé pendant la capture.

## Enregistrement vidéo

1. Ouvrir la vidéo dans un onglet Chrome et démarrer sa lecture.
2. Cliquer sur l’extension **Enregistreur de formation**.
3. Donner un nom à l’enregistrement et cliquer sur **Démarrer l’enregistrement vidéo**.
4. L’image et le son de l’onglet sont enregistrés ensemble.
5. La capture se met en pause et reprend automatiquement avec le lecteur vidéo HTML5.
6. Cliquer sur **Arrêter et enregistrer la vidéo** pour terminer et télécharger le fichier .webm.

Le format WebM est utilisé car il est pris en charge directement par l’enregistreur du navigateur. Il peut être lu avec VLC et la plupart des lecteurs récents. Cette extension ne contient plus de fonction de transcription ou d’export Markdown.

## Installation / mise à jour

1. Télécharger le dépôt en ZIP et le décompresser.
2. Ouvrir chrome://extensions dans Chrome.
3. Activer **Mode développeur**.
4. Cliquer sur **Charger l’extension non empaquetée** et sélectionner le dossier contenant manifest.json.
5. Après une mise à jour, cliquer sur **Actualiser** sur la carte de l’extension.

## Compatibilité et limites

- Chrome 116 ou plus récent.
- La capture vidéo vise le contenu de l’onglet Chrome actif, pas les autres fenêtres ou applications Windows.
- La synchronisation pause/reprise repose sur les événements des éléments vidéo HTML5 détectés dans la page. Certains lecteurs intégrés dans des iframes, lecteurs propriétaires ou contenus protégés par DRM peuvent ne pas être détectés ou capturés correctement.
- Garder l’onglet source ouvert pendant l’enregistrement.
- La vidéo est exportée en WebM, pas en MP4.
