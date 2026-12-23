# Limites connues

Dernière mise à jour: 2026-12-23. Elles sont explicites dans l’interface et
l’API. Aucune n’est contournée en inventant une donnée.

## Données

| Limite | Effet | Ce qu’il faudrait |
| --- | --- | --- |
| ANAT non installée (Bâti 2019, MNT 5 m, Voirie, Réseaux, Altimétrie) | bâti et terrain issus d’OSM / Terrarium | fichiers ANAT + conditions de redistribution vérifiées |
| MNT Terrarium ~30 m (suréchantillonné z14) | relief lissé, pentes et cuvettes imprécises | MNT 5 m ou LiDAR, avec référence verticale documentée |
| Complétude OSM variable | quartiers inégalement couverts | données officielles, relevé terrain |
| 0 réseau de drainage dans l’emprise | couche vide et assumée | ANAT « Réseaux » ou relevé |
| 0 pont déclaré | pas d’objet pont à inspecter | OSM complété / données ouvrages |
| Pas de GTFS | transport en commun non calculable | flux GTFS officiel + r5py |
| Pas de données de population | population desservie `null` | recensement / grille de population |
| Hauteurs OSM rares et déclaratives | beaucoup d’estimations (niveaux ou défaut) | relevé ou données ANAT documentées |

## Modélisation

- **LOD 1 + toits déclarés**: masse extrudée depuis l’emprise réelle, toit
  pyramidal ou à deux pans simplifié selon la forme OSM déclarée. Pas de
  parties de bâtiment, pas de textures, pas de photogrammétrie. LOD 2/3 sont
  déclarés dans `LODManager`, pas produits.
- **Hauteur d’étage supposée** 3,0 m quand seuls les niveaux OSM existent.
- **Toit pyramidal** seulement si OSM déclare une forme compatible, sur l’enveloppe
  convexe de l’emprise: approximation de masse, pas un toit mesuré.
- **Aucun moteur hydrologique**: l’inondation affichée est un échantillon
  **synthétique** de démonstration. L’analyse d’exposition intersecte cette
  grille avec les géométries; ce n’est pas une simulation. L’API refuse les
  interventions (canal, bassin, pompe) faute de LISFLOOD-FP.
- **Accessibilité piétonne**: Dijkstra réel sur la voirie OSM à 5 km/h
  supposés, sans pentes, trottoirs, feux ni trafic. Ce n’est pas un temps
  observé, et ce n’est pas du transport en commun.
- **Pas de 2SFCA**: la méthode à deux étapes exige une population géolocalisée.
- **Vitesses OSM** = limites légales, pas trafic réel; transports informels absents.

## Géodésie

- Reference verticale: orthométrique approximative sans ondulation du géoïde;
  aucune conversion appliquée.
- Web Mercator sphérique vs ellipsoïde WGS84: ~0,7 % d’écart nord-sud aux
  bords de la zone (documenté dans `docs/COORDINATES.md`).
- Les bâtiments sont posés à l’altitude du centroïde, pas à leur altitude
  minimale.

## Infrastructure

- **Pas de PostGIS provisionné** ici: l’API lit les GeoJSON via `Repository`
  et persiste scénarios/rapports dans SQLite. `backend/sql/schema.sql` est le
  schéma PostGIS cible, mais il n’est pas exécuté dans cette passe.
- **Accès de démonstration**: la page d’accueil crée une session dans
  `localStorage`. Ce n’est pas une authentification (aucun mot de passe haché,
  aucun contrôle serveur, aucune gestion d’utilisateurs). À remplacer avant
  tout déploiement traitant des données personnelles.
- Pas d’object storage pour les gros actifs 3D; les fichiers sont servis
  localement.
- Runs exécutés de façon synchrone (taille pilote); pas de file de workers.
- Pas d’authentification ni de modération des signalements; statut initial
  « reçu » seulement.
- Pas de service Martin/TiTiler: les tuiles vecteur sont calculées à la volée
  par l’API sur une grille pilote 4×4.

## Rendu

- Frustum culling Three.js désactivé par objet (matrice de projection
  MapLibre incompatible avec l’extraction de frustum). L’étendue est bornée par
  le chargement des tuiles.
- Pas d’ombres, pas de brouillard, pas d’anticrénelage dédié autre que celui du
  contexte partagé.
- Pas de test navigateur automatique du rendu WebGL dans cette passe: les
  tests couvrent géométrie, coordonnées et données; les métriques IPS/appels
  affichées sont mesurées à l’exécution.
- Pas de photogrammétrie, de nuages de points ni de 3D Tiles chargés.

## Raccourcis assumés

- Une seule commune pilote.
- Interface en français uniquement (`lib/i18n` typé, en/wo à ajouter par la
  même interface de clés; aucun wolof machine n’est présenté comme revu).
- La basemap est dérivée du MNT, pas une carte de rues.
