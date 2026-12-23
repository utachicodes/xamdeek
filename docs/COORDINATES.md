# Systèmes de coordonnées

Dernière mise à jour: 2026-12-23. Implémentation unique:
`reconstruction/engine/CoordinateSystem.ts` (moteur 3D) et
`backend/app/geo.py` (API). Aucune conversion n’est dupliquée ailleurs.

## Résumé

| Usage | CRS / cadre |
| --- | --- |
| Stockage et affichage des données vecteur | EPSG:4326 (WGS84, lon/lat, degrés) |
| Calculs métriques, GIS, backend | EPSG:32628 (UTM 28N, mètres) |
| Cadre analytique 3D | plan tangent local ENU sur l’ellipsoïde WGS84 |
| Cadre de rendu 3D | mètres locaux alignés sur Web Mercator de MapLibre |
| Rendu cartographique | Web Mercator (EPSG:3857) |

Zone pilote: Pikine, Dakar (~17,39° O, 14,76° N), zone UTM 28, hémisphère nord.

## Deux cadres horizontaux, un seul module

### 1. Cadre analytique (ENU vrai)

`CoordinateSystem.toScene()` convertit WGS84 → ECEF → East/North/Up au point
d’origine, puis Three.js Y-up:

```text
x = east      y = up      z = south (= -north)
```

C’est le cadre des mesures, des tests et des distances. UTM 28N reste
disponible pour les opérations GIS (`toUTM`, `fromUTM`, `backend/app/geo.py`).

### 2. Cadre de rendu (aligné MapLibre)

Web Mercator est sphérique (rayon 6 378 137 m) alors que le plan local est
ellipsoïdal. Ancrer toute la scène sur un seul point ENU décalerait les objets
de plusieurs mètres aux bords de la zone pilote.

`toMapScene()` projette donc chaque point en Mercator et l’exprime relativement
à l’origine avec l’échelle de l’origine:

```text
s  = 1 / (2π · R · cos(lat₀))          mètres par unité Mercator à l’origine
x  = (mercator.x - origin.x) / s       est
z  = (mercator.y - origin.y) / s       sud
y  = (mercator.z - origin.z) / s       altitude
```

La matrice équivalente, utilisée pour la couche custom MapLibre:

```text
T(origin) · S(s, -s, s) · Rx(π/2)
```

Elle est testée numériquement contre `localToMercator()` (12 décimales) et
place chaque objet exactement sur son empreinte 2D.

**Différence avec les mètres au sol**: facteur conforme de Web Mercator.
Elle atteint ~0,7 % nord-sud (rayon méridien ellipsoïdal < rayon sphérique) et
~0,02 % est-ouest sur la zone pilote. Les distances affichées ou analysées
utilisent le cadre analytique / UTM, jamais le cadre de rendu.

## Vertical

- Le MNT Terrarium est orthométrique approximatif (SRTM/EGM96). Aucune
  ondulation du géoïde n’est fournie, donc **aucune conversion n’est
  appliquée**.
- `lib/geo/vertical.ts` refuse explicitement toute conversion
  orthométrique ↔ ellipsoïdal sans ondulation (`VerticalDatumError`). Rien
  n’est inventé.
- Les hauteurs OSM et celles du MNT sont donc traitées dans une référence
  commune pour la géométrie locale. Une étude altimétrique exige un modèle de
  géoïde explicite.
- Hauteurs de bâtiments (`BuildingGeometry.deriveHeight`):
  1. balise OSM `height` → déclarée, confiance 0,7;
  2. sinon `building:levels × 3,0 m` → estimée, confiance 0,55;
  3. sinon 3,2 m → estimée par défaut, confiance 0,2.
  Une hauteur OSM est déclarative, jamais arpentée.
- Base d’un bâtiment: altitude du MNT au centroïde de l’emprise. Sur une pente
  raide, le bord aval peut flotter légèrement; le MNT ~30 m lisse de toute
  façon les pentes.

## Conventions de grille

- **Rasters** (MNT, profondeur): lignes du nord vers le sud, colonnes ouest →
  est; valeurs aux centres de pixel. Échantillonnage bilinéaire:
  `grille = (fraction) × taille − 0,5` puis clamp aux bords.
- **Tuiles bâties**: grille géographique 4×4, `b-{row}-{col}`, **ligne 0 =
  sud** (convention des tuiles XYZ).
- **Anneaux GeoJSON**: lon/lat WGS84, fermés, trous en anneaux intérieurs.

## Références de vérification

Valeurs UTM calculées avec proj4 (implémentation indépendante), partagées entre
les tests frontend et backend:

| lon | lat | easting | northing |
| --- | --- | --- | --- |
| -17.3906 | 14.7645 | 242648.1078 | 1633647.7293 |
| -17.4 | 14.75 | 241618.5302 | 1632053.5586 |
| -17.38 | 14.78 | 243807.9728 | 1635351.2403 |

Tests: `tests/geo.test.ts` (frontend), `backend/tests/test_geo.py`.

## Interdits

- Traiter longitude/latitude comme des mètres cartésiens.
- Mélanger deux références verticales sans le documenter.
- Utiliser le cadre de rendu pour une mesure.
- Introduire une seconde implémentation de conversion dans un composant.
