// Typed UI messages. French is the only shipped locale for now: en/wo are
// added by implementing the same key set (see docs/ARCHITECTURE.md). No
// machine-drafted Wolof is shipped as if it were reviewed.

export const fr = {
  'app.name': 'xamdeek',
  'app.pilot': 'Zone pilote',
  'app.subtitle': 'Jumeau numérique géospatial · Dakar',

  'nav.overview': "Vue d'ensemble",
  'nav.flood': 'Inondation',
  'nav.mobility': 'Mobilité',
  'nav.services': 'Services publics',
  'nav.infrastructure': 'Infrastructures',
  'nav.scenarios': 'Scénarios',
  'nav.reports': 'Rapports',
  'nav.catalogue': 'Catalogue de données',

  'view.2d': 'Carte 2D',
  'view.3d': 'Jumeau 3D',
  'search.placeholder': 'Rechercher un bâtiment, une voie…',
  'search.empty': 'Aucun résultat dans les données chargées.',
  'search.hint': 'Saisissez au moins 2 caractères.',
  'search.loading': 'Les tuiles bâties se chargent encore.',

  'layers.title': 'Couches',
  'layers.terrain': 'Terrain',
  'layers.buildings': 'Bâtiments',
  'layers.roads': 'Voirie',
  'layers.drainage': 'Drainage',
  'layers.facilities': 'Équipements',
  'layers.flood': 'Inondation (démonstration)',
  'layers.exaggeration': 'Exagération verticale',
  'layers.close': 'Fermer',

  'controls.zoomIn': 'Zoom avant',
  'controls.zoomOut': 'Zoom arrière',
  'controls.tiltUp': 'Incliner davantage',
  'controls.tiltDown': 'Redresser la vue',
  'controls.rotateLeft': 'Pivoter à gauche',
  'controls.rotateRight': 'Pivoter à droite',
  'controls.reset': 'Réinitialiser la caméra',
  'controls.fullscreen': 'Plein écran',

  'inspector.emptyTitle': 'Aucune sélection',
  'inspector.emptyBody':
    'Cliquez un bâtiment, une voie, un équipement ou un réseau sur la carte pour inspecter ses attributs et leur provenance.',
  'inspector.close': 'Fermer l’inspecteur',
  'inspector.confidence': 'Confiance',
  'inspector.source': 'Source',
  'inspector.licence': 'Licence',
  'inspector.coordinates': 'Coordonnées',
  'inspector.notes': 'Notes de fiabilité',
  'inspector.fields': 'Attributs',

  'status.projection': 'Projection: EPSG:32628 (calculs) · WGS 84 (affichage)',
  'status.scale': 'Échelle',
  'status.zoom': 'Zoom',
  'status.pitch': 'Inclinaison',
  'status.bearing': 'Azimut',
  'status.fps': 'IPS',
  'status.drawCalls': 'appels',
  'status.triangles': 'triangles',
  'status.loading': 'Chargement',
  'status.ready': 'Prêt',
  'status.error': 'Erreur',
  'status.buildings': 'bâtiments',
  'status.sources': 'Sources: OSM (ODbL) · MNT AWS Terrarium',
  'status.noPosition': 'Hors couverture',
  'status.vertical': 'Vertical',

  'module.flood.title': 'Inondation',
  'module.flood.body':
    'Le moteur LISFLOOD-FP n’est pas connecté. Une profondeur synthétique de démonstration peut être affichée pour tester la visualisation: elle n’est pas une simulation hydrologique.',
  'module.flood.noSample': 'Aucun échantillon de profondeur n’est installé.',
  'module.flood.synthetic': 'Données synthétiques de démonstration',
  'module.flood.maxDepth': 'Profondeur maximale',
  'module.flood.exposed': 'Bâtiments exposés (démo)',
  'module.flood.show': 'Afficher la couche d’inondation',
  'module.flood.hide': 'Masquer la couche d’inondation',

  'module.mobility.title': 'Mobilité',
  'module.mobility.body':
    'Le moteur d’accessibilité (r5py / pgRouting / GTFS) n’est pas connecté dans cette version. Aucun temps de trajet n’est affiché pour éviter de présenter une estimation en ligne droite comme un calcul de réseau.',
  'module.mobility.needs': 'Données nécessaires: GTFS Dakar Dem Dikk / AFTU, réseau piéton OSM, moteur r5py ou pgRouting.',

  'module.services.title': 'Services publics',
  'module.services.body':
    'Équipements OSM réels chargés. La couverture 15/30/45 min et le 2SFCA exigent un moteur d’accessibilité connecté.',
  'module.services.count': 'Équipements',

  'module.infrastructure.title': 'Infrastructures',
  'module.infrastructure.body':
    'Voirie et réseaux issus d’OSM. Le drainage OSM est absent dans cette emprise; le MNT est un modèle régional ~30 m, pas le MNT ANAT 5 m.',
  'module.infrastructure.roads': 'Segments de voirie',
  'module.infrastructure.rail': 'Voies ferrées',
  'module.infrastructure.bridges': 'Ponts déclarés',
  'module.infrastructure.drainage': 'Tronçons de drainage',
  'module.infrastructure.facilities': 'Équipements',

  'module.scenarios.title': 'Scénarios',
  'module.scenarios.body':
    'Le moteur de scénarios n’est pas connecté dans cette version. Aucun scénario n’est créé, exécuté ou comparé fictivement. La référence reste la seule entrée affichée.',
  'module.scenarios.baseline': 'Référence (baseline)',
  'module.scenarios.noRuns': 'Aucune exécution de modèle enregistrée.',

  'module.reports.title': 'Rapports',
  'module.reports.body':
    'Le module de signalement citoyen et les rapports d’analyse ne sont pas encore connectés à un service. La structure de données est décrite dans le schéma PostGIS du dépôt.',
  'module.reports.channel': 'Canal prévu: web, puis SMS / USSD.',

  'module.catalogue.title': 'Catalogue de données',
  'module.catalogue.body': 'Provenance de chaque couche réellement installée.',
  'module.catalogue.installed': 'installée',
  'module.catalogue.pending': 'non installée',
  'module.catalogue.anat': 'Données ANAT (Bâti 2019, MNT 5 m, Voirie, Réseaux): non présentes. Voir docs/DATA-SOURCES.md.',

  'module.overview.title': "Vue d'ensemble",
  'module.overview.body': 'Zone pilote Pikine centre. Données réelles OSM et MNT AWS Terrarium; aucune donnée ANAT installée.',
  'module.overview.area': 'Emprise',
  'module.overview.elevation': 'Altitude (min–max)',
  'module.overview.buildings': 'Bâtiments',
  'module.overview.facilities': 'Équipements',
  'module.overview.roads': 'Voirie',
  'module.overview.vertical': 'Référence verticale',

  'common.meters': 'm',
  'common.loading': 'Chargement…',
  'common.retry': 'Réessayer',
  'common.unavailable': 'non disponible',
  'common.declared': 'déclarée',
  'common.estimated': 'estimée',
  'common.synthetic': 'synthétique',
  'common.pilotOnly': '1 commune pilote',
  'common.noScenario': 'Référence · moteur de scénario non connecté',

  'error.manifest': 'Impossible de charger le manifeste de données.',
  'error.engine': 'Erreur du moteur de reconstruction.',
} as const

export type MessageKey = keyof typeof fr

export type Locale = 'fr' | 'wo' | 'en'

export const AVAILABLE_LOCALES: readonly Locale[] = ['fr']

export function t(key: MessageKey): string {
  return fr[key]
}
