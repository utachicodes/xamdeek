# Sources de données

Dernière mise à jour: 2026-12-23. La provenance effective est dans
`public/data/manifest.json`; ce document explique les choix et les absences.

## Règle

Aucun jeu de données n’est supposé téléchargé, complet, licencié ou
compatible. Pour chaque source: inspecter le fichier réel (structure,
attributs, géométrie, CRS, référence verticale), documenter la licence, garder
le brut immuable, et ne jamais présenter une estimation comme une mesure.

## Sources installées (zone pilote Pikine)

| Source | Fournisseur | Licence | Récupération | CRS | Référence verticale | Confiance |
| --- | --- | --- | --- | --- | --- | --- |
| OpenStreetMap – extrait Pikine | © OpenStreetMap contributors | ODbL 1.0 | 2026-12-23 (Overpass) | EPSG:4326 | non applicable (2D) | 0,7 |
| AWS Terrain Tiles (Terrarium) | AWS Open Data / Mapzen | données ouvertes mixtes, attribution requise | 2026-12-23 | EPSG:4326 | orthométrique approximatif (SRTM/EGM96), non transformé | 0,6 |
| Échantillon synthétique d’inondation | xamdeek | synthétique, aucun usage décisionnel | 2026-12-23 | grille alignée sur le MNT | non applicable | 0,0 |

### Ce que contient réellement l’extrait OSM

- 6 667 emprises bâties, réparties en 16 tuiles de 4×4.
- 627 segments de voirie/voies ferrées (dont 4 voies ferrées, 0 pont déclaré).
- **0 tronçon de drainage cartographié** dans cette emprise. Rien n’est
  inventé pour remplir la couche.
- 91 équipements (écoles, cliniques, pharmacies, marchés, lieux de culte…).

### Le MNT

AWS Terrarium, tuile z14 `x7400 y7512`, 256×256, résolution native ~30 m
(suréchantillonnée à ~9,2 m par tuile). Altitudes de la zone pilote: 0,1 à
24 m, moyenne 12,2 m. **Ce n’est pas le MNT ANAT 5 m.**

### La basemap

`public/data/basemap/terrain-hillshade.png` est dérivée du MNT installé
(estompage + teinte hypsométrique). Ce n’est pas une carte de rues: la voirie
et le bâti sont dessinés par les couches vectorielles du twin.

### L’échantillon d’inondation

Grille de profondeur fictive, générée pour tester l’interface:

- 256×256, Int16 LE, échelle 0,01 m, profondeur maximale 0,69 m.
- Marquée `synthetic: true` dans le manifeste, l’interface et les sorties de runs.
- **Ce n’est pas une sortie LISFLOOD-FP ni une simulation hydrologique.**

## Sources non installées (et pourquoi)

| Source | Statut | Action requise |
| --- | --- | --- |
| ANAT / Géo Sénégal: Dakar Bâti 2019, MNT 5 m, Voirie 2019, Réseaux 2019, Altimétrie | non installée | vérifier les conditions de redistribution et d’usage commercial avant tout déploiement public |
| Google Open Buildings | non installée | vérifier licence et qualité sur l’emprise |
| Copernicus (DEM, imagerie) | non installée | compte et conditions d’accès |
| OpenDroneMap (photogrammétrie) | non installée | pas de jeu de photos drone fourni |
| OGC 3D Tiles / photogrammétrie | non installée | LOD 3 non produite dans cette version |
| GTFS Dakar Dem Dikk / AFTU | non installé | flux officiel nécessaire pour l’accessibilité transport |

## Ajouter un jeu de données

1. Déposer le brut dans `data/raw/<source>/` (immuable, non versionné).
2. Écrire ou adapter un script `scripts/ingest-*.mjs` (Node) ou un pipeline
   Python/GDAL pour les GeoTIFF ANAT.
3. Valider CRS, géométries, attributs; réparer seulement ce qui est réparable
   et compter les rejets.
4. Produire le format traité attendu (GeoJSON tuilé, grille Int16 LE, etc.).
5. Mettre à jour le manifeste via `updateManifest`: source, licence, date,
   CRS, référence verticale, confiance, description.
6. Ajouter les tests de géométrie/géodésie correspondants.
7. Si la donnée remplace la démonstration synthétique, retirer son drapeau
   `synthetic` **seulement** après validation de la source réelle.

## Licences et attribution

- OSM: © OpenStreetMap contributors, ODbL 1.0. L’attribution est affichée
  dans la carte.
- Terrarium: attribution Mapzen/AWS Open Data. Vérifier les termes de chaque
  source composite avant redistribution.
- ANAT: aucune donnée n’est incluse; les conditions de Géo Sénégal doivent
  être vérifiées avant toute incorporation.
- Données synthétiques: aucune valeur décisionnelle, clairement étiquetées.

## Contrôle de qualité (2026-12-23)

`pnpm data:validate --online` vérifie la structure du manifeste, les comptages,
les anneaux GeoJSON (fermeture, coordonnées finies, trous), l’alignement grille
MNT / profondeur / basemap, les tailles binaires et la provenance.

Résultat de la passe: **plus de 6 800 vérifications, 0 erreur, 0 avertissement.**
Croisement d’altitude indépendant au centre pilote: MNT local **18,85 m**
contre **19 m** pour le service externe, soit **0,15 m** d’écart. Ce croisement
est indicatif (sources et résolutions différentes), pas une preuve de justesse
absolue. Le détail est écrit dans `public/data/quality.json` et
`manifest.quality`.

Ce qui reste invérifiable localement: la justesse absolue du MNT à 5 m près,
la complétude du bâti OSM, et la référence verticale géoïdale (ondulation
inconnue).
