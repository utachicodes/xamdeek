# Architecture

Dernière mise à jour: 2026-12-23.

## Vue d’ensemble

```text
public/data/                     données traitées immuables + manifeste de provenance
  manifest.json                    sources, CRS, licences, bornes, comptages
  terrain/*.bin                    grille d’altitude Int16 LE
  buildings/b-{row}-{col}.geojson   16 tuiles (ligne 0 = sud)
  infrastructure/*.geojson         voirie, drainage, équipements
  flood/sample-depth.bin           profondeur SYNTHÉTIQUE de démonstration
        │
        │ fetch (AssetLoader, cache par URL)
        ▼
TwinEngine (reconstruction/engine/TwinEngine.ts)
  ├─ TerrainManager ─────────── ElevationSampler (bilinéaire, convention pixel-centre)
  ├─ BuildingManager ───────── TileManager → BuildingLoader → BuildingBuilder
  │                              → BuildingGeometry + RoofBuilder (LOD1)
  ├─ InfrastructureManager ─── RoadBuilder / BridgeBuilder / DrainageBuilder / FacilityBuilder
  ├─ FloodManager ──────────── grille de profondeur + exposition des bâtiments
  ├─ RaycastManager ────────── sélection 3D → FeatureInspector
  ├─ MapIntegration ────────── couche custom MapLibre (caméra unique)
  └─ Map2DIntegration ──────── emprises / voirie / équipements 2D, sélection partagée
        ▲
        │ callbacks + Zustand (store/workspace.ts)
components/workspace/              TopBar, Sidebar, InspectorPanel, MapViewport, modules
```

Le backend FastAPI (`backend/`) lit les mêmes artefacts via `Repository` et
ajoute scénarios, runs, signalements et accessibilité.

## Règles de découpage

| Module | Responsabilité | N’a pas le droit de |
| --- | --- | --- |
| `engine/` | cycle de vie de la scène, caméra, couche MapLibre, façade | calculer une donnée géographique |
| `terrain/` | chargement DEM, géométrie, échantillonnage, matériau | connaître les bâtiments |
| `buildings/` | validation d’emprise, hauteur + provenance, murs, toit, fusion | inventer un attribut absent |
| `infrastructure/` | rubans de voirie/drainage, marqueurs d’équipements | calculer une accessibilité |
| `tiles/` | chargement progressif borné, cache, LOD | décider du rendu |
| `selection/` | raycast, modèle d’inspecteur | modifier les données source |
| `analysis/` | inondation, exposition | dessiner dans la scène |
| `types/` | contrats partagés | contenir de la logique |

Les couches analytiques restent indépendantes du moteur de reconstruction:
`FloodManager` produit une géométrie d’eau et des expositions; il ne modifie
jamais l’emprise ou la hauteur d’un bâtiment.

## Flux de données

Trois stages, jamais mélangés:

1. **Brut immuable** (`data/raw/`, non versionné): réponses Overpass, tuiles
   Terrarium. Les scripts ne réécrivent jamais un fichier brut existant.
2. **Traité** (`public/data/`): GeoJSON nettoyé, tuiles bâties, grilles
   binaires, manifeste de provenance. Un même artefact sert au frontend et au
   backend.
3. **Rendu / analyse**: le moteur 3D construit des géométries; le backend
   calcule l’exposition et l’accessibilité.

Chaque stage est rejouable: `pnpm data:all` régénère l’étape 2 depuis l’étape 1.

## Synchronisation carte / 3D

- **MapLibre est la source de vérité de la caméra.** Le mode 3D ajoute une
  couche custom qui lit `defaultProjectionData.mainMatrix` à chaque frame.
  Aucune caméra Three.js indépendante: pas de dérive entre les deux vues.
  `modelViewProjectionMatrix` n’est **pas** la même matrice.
- **Précision float32**: la matrice de projection effective est composée en
  float64 côté CPU (`mainMatrix × ancre de scène`) avant d’être envoyée au GPU.
  Les objets restent en mètres locaux. Mettre la translation mercator (0,45) et
  l’échelle (2,6e-8) dans la matrice du modèle provoquait une perte de précision
  visible (facettes en damier) aux zooms élevés.
- **Profondeur inversée**: MapLibre utilise near = 1, far = 0. Le moteur Three.js
  efface la profondeur à 0 avec le masque d’écriture activé (MapLibre le laisse
  désactivé après ses couches raster) et les matériaux utilisent
  `GreaterEqualDepth`.
- Le passage 2D ↔ 3D ajoute/retire la couche custom et anime l’inclinaison.
- **Mode 2D sans WebGL**: la vue 2D est un SVG (`Canvas2DMap`) dessiné depuis les
  mêmes couches GeoJSON et la même projection Web Mercator. Il reste visible
  même quand le canvas WebGL n’est pas composé par le navigateur, et gère
  glisser, molette et pincement à deux doigts. Le Jumeau 3D continue d’utiliser
  MapLibre + Three.js.
- La sélection est partagée: clic 2D (MapLibre) ou 3D (raycast) → même
  `FeatureRef` → même inspecteur et même surlignage.
- Le frustum culling de Three.js est désactivé par objet: l’étendue est bornée
  par le chargement géographique des tuiles.
- La carte est redimensionnée via `ResizeObserver`: la mise en page flex
  change après l’initialisation de MapLibre, et un canvas non redimensionné
  apparaît vide.

## État et React

- Zustand porte l’état sérialisable de l’interface (mode de vue, couches,
  sélection, caméra, progression, statistiques).
- Les objets impératifs (map, TwinEngine) vivent dans des singletons de module
  (`lib/map/mapRuntime.ts`, `lib/twin/runtime.ts`), pas dans le store.
- Aucune donnée géographique n’est dupliquée entre une représentation 2D et 3D:
  les deux consomment les mêmes collections et le même identifiant.

## Backend

- `backend/app/repository.py` est la couture de stockage: GeoJSON aujourd’hui,
  PostGIS demain, sans changer les routeurs.
- `backend/app/storage.py` (SQLite) persiste scénarios, runs et signalements.
  Chaque run stocke paramètres, empreintes SHA-256 des entrées, version du
  modèle et horodatages (reproductibilité).
- `backend/sql/schema.sql` est le schéma PostGIS cible (EPSG:4326 stocké,
  EPSG:32628 pour les calculs métriques).
- Les moteurs indisponibles (LISFLOOD-FP, r5py + GTFS) sont exposés comme tels
  et refusés explicitement, jamais approximés.

## Vérification

```bash
pnpm typecheck        # TypeScript strict, flags noUnused*/noUncheckedIndexedAccess
pnpm test             # Vitest: géodésie, terrain, bâtiments, rubans, tuiles, inondation
pnpm build            # build Next.js de production
pnpm backend:test     # pytest: API, dépôt, grille, exposition, accessibilité, rapports
```

Ce qui n’est pas couvert automatiquement: le rendu WebGL réel (pas de test
navigateur dans la passe actuelle) et les performances GPU. Les mesures
affichées dans l’interface (IPS, appels de dessin, triangles) viennent du
renderer à l’exécution, pas d’une estimation documentaire.

## Étendre

- **Nouvelle commune**: ajouter l’entrée au manifeste et les tuiles de données;
  le moteur est agnostique de la commune.
- **Couche ANAT**: écrire l’ingestion GeoTIFF/GeoJSON, produire les mêmes
  formats traités, garder la provenance. Aucun changement du moteur 3D.
- **LOD 2/3**: `LODManager` déclare le point d’extension; aucune géométrie
  détaillée n’est prétendue aujourd’hui.
- **Vraie inondation**: remplacer `sample-depth.bin` par une sortie
  LISFLOOD-FP de même encodage; retirer le drapeau synthétique seulement quand
  la source est réelle et validée.
