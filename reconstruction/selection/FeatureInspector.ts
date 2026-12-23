// Turns a selected domain record into a display-ready inspector model.
// Attribute labels are centralised here so a future Wolof/English pass has one
// place to translate; provenance is always explicit.

import type { DataSource } from '@/lib/data/types'
import type { BuildingRecord } from '@/reconstruction/types/Building'
import type {
  DrainageProperties,
  FacilityRecord,
  RoadProperties,
} from '@/reconstruction/types/Infrastructure'
import type { InspectorField, InspectorModel } from '@/reconstruction/types/GeographicFeature'

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 })

function meters(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return 'non renseigné'
  return `${number.format(value)} m`
}

function tag(value: string | number | undefined | null): string {
  if (value === undefined || value === null || value === '') return 'non renseigné'
  return String(value)
}

function address(properties: Record<string, unknown>): string | null {
  const parts = [properties['addr:housenumber'], properties['addr:street'], properties['addr:district']].filter(
    (part): part is string => typeof part === 'string' && part.length > 0,
  )
  return parts.length > 0 ? parts.join(', ') : null
}

export class FeatureInspector {
  constructor(private readonly sources: DataSource[]) {}

  private source(id: string): DataSource | undefined {
    return this.sources.find((source) => source.id === id)
  }

  private sourceFields(id: string): Pick<InspectorModel, 'sourceName' | 'licence' | 'confidence'> {
    const source = this.source(id)
    return {
      sourceName: source?.name ?? null,
      licence: source?.licence ?? null,
      confidence: source?.confidence ?? null,
    }
  }

  forBuilding(record: BuildingRecord): InspectorModel {
    const properties = record.properties
    const height = record.height
    const fields: InspectorField[] = [
      { key: 'Identifiant OSM', value: `${properties.osmType}/${properties.osmId}`, provenance: 'osm-tag' },
      {
        key: 'Hauteur',
        value: meters(height.heightM),
        provenance: height.verification === 'declared' ? 'osm-tag' : 'estimated',
      },
      {
        key: 'Source de la hauteur',
        value:
          height.source === 'osm-height'
            ? 'balise OSM height'
            : height.source === 'osm-levels'
              ? 'niveaux OSM × hauteur d’étage supposée'
              : 'hauteur par défaut',
        provenance: height.verification === 'declared' ? 'osm-tag' : 'estimated',
      },
      { key: 'Niveaux', value: height.levels === null ? 'non renseigné' : String(height.levels), provenance: 'osm-tag' },
      { key: 'Élévation au sol (MNT)', value: meters(record.groundElevation), provenance: 'derived' },
      { key: 'Usage', value: record.use, provenance: 'osm-tag' },
      { key: 'Forme de toit (OSM)', value: tag(properties['roof:shape']), provenance: 'osm-tag' },
      { key: 'Adresse', value: address(properties as unknown as Record<string, unknown>) ?? 'non renseignée', provenance: 'osm-tag' },
      {
        key: 'Coordonnées',
        value: `${record.centroid.lat.toFixed(6)}, ${record.centroid.lng.toFixed(6)}`,
        provenance: 'derived',
      },
    ]
    const source = this.sourceFields(properties.sourceId)
    return {
      kind: 'building',
      id: record.id,
      title: properties.name ?? `Bâtiment OSM ${properties.osmId}`,
      subtitle: record.use,
      fields,
      coordinates: record.centroid,
      sourceName: source.sourceName,
      licence: source.licence,
      confidence: height.confidence,
      notes: [
        height.note,
        'Emprise issue d’OSM. Une hauteur déclarée n’est pas un relevé de terrain.',
        'Élévation au sol échantillonnée sur le MNT Terrarium (~30 m), pas le MNT ANAT 5 m.',
        'Aucune conversion de géoïde appliquée: toutes les hauteurs sont traitées dans la même référence verticale.',
      ],
    }
  }

  forRoad(properties: RoadProperties, centroid: [number, number] | null): InspectorModel {
    const source = this.sourceFields(properties.sourceId)
    const fields: InspectorField[] = [
      { key: 'Classe', value: tag(properties.highway ?? properties.railway), provenance: 'osm-tag' },
      { key: 'Longueur', value: meters(properties.lengthM), provenance: 'derived' },
      { key: 'Sens unique', value: tag(properties.oneway), provenance: 'osm-tag' },
      { key: 'Vitesse maximale', value: properties.maxspeed ? `${properties.maxspeed}` : 'non renseignée', provenance: 'osm-tag' },
      { key: 'Revêtement', value: tag(properties.surface), provenance: 'osm-tag' },
      { key: 'Pont', value: tag(properties.bridge), provenance: 'osm-tag' },
      { key: 'Tunnel', value: tag(properties.tunnel), provenance: 'osm-tag' },
      { key: 'Voie ferrée', value: properties.kind === 'railway' ? tag(properties.railway) : 'non', provenance: 'osm-tag' },
    ]
    return {
      kind: 'road',
      id: properties.id,
      title: properties.name ?? `Voie ${properties.highway ?? properties.railway ?? ''}`.trim(),
      subtitle: properties.kind === 'railway' ? 'Voie ferrée' : 'Voirie',
      fields,
      coordinates: centroid ? { lng: centroid[0], lat: centroid[1] } : null,
      sourceName: source.sourceName,
      licence: source.licence,
      confidence: source.confidence,
      notes: [
        'Alignement OSM réel. La largeur de rendu est une convention par classe, pas une mesure.',
        properties.bridge && properties.bridge !== 'no'
          ? "Pont OSM: élévation de tablier non documentée, calage schématique."
          : 'Vitesse et sens uniques proviennent d’OSM quand ils existent.',
      ],
    }
  }

  forDrainage(properties: DrainageProperties, centroid: [number, number] | null): InspectorModel {
    const source = this.sourceFields(properties.sourceId)
    const fields: InspectorField[] = [
      { key: 'Type', value: tag(properties.waterway ?? properties.man_made), provenance: 'osm-tag' },
      { key: 'Longueur', value: meters(properties.lengthM), provenance: 'derived' },
      { key: 'Couvrable / couvert', value: tag(properties.covered), provenance: 'osm-tag' },
      { key: 'Tunnel', value: tag(properties.tunnel), provenance: 'osm-tag' },
      { key: 'Largeur déclarée', value: properties.width ? `${properties.width} m` : 'non renseignée', provenance: 'osm-tag' },
    ]
    return {
      kind: 'drainage',
      id: properties.id,
      title: properties.name ?? `Réseau ${properties.waterway ?? properties.man_made ?? ''}`.trim(),
      subtitle: 'Réseau de drainage',
      fields,
      coordinates: centroid ? { lng: centroid[0], lat: centroid[1] } : null,
      sourceName: source.sourceName,
      licence: source.licence,
      confidence: source.confidence,
      notes: [
        'Profondeur, diamètre, capacité et état non renseignés: aucune valeur inventée.',
        'Tracé de surface OSM, pas un relevé de réseau enterré.',
      ],
    }
  }

  forFacility(record: FacilityRecord): InspectorModel {
    const properties = record.properties
    const source = this.sourceFields(properties.sourceId)
    const fields: InspectorField[] = [
      { key: 'Catégorie', value: properties.category, provenance: 'osm-tag' },
      { key: 'Opérateur', value: tag(properties.operator), provenance: 'osm-tag' },
      { key: 'Adresse', value: address(properties as unknown as Record<string, unknown>) ?? 'non renseignée', provenance: 'osm-tag' },
      { key: 'Horaires', value: tag(properties.opening_hours), provenance: 'osm-tag' },
      { key: 'Identifiant OSM', value: `${properties.osmType}/${properties.osmId}`, provenance: 'osm-tag' },
      {
        key: 'Coordonnées',
        value: `${record.lat.toFixed(6)}, ${record.lng.toFixed(6)}`,
        provenance: 'derived',
      },
    ]
    return {
      kind: 'facility',
      id: record.id,
      title: properties.name ?? `Équipement ${properties.category}`,
      subtitle: 'Équipement public',
      fields,
      coordinates: { lng: record.lng, lat: record.lat },
      sourceName: source.sourceName,
      licence: source.licence,
      confidence: source.confidence,
      notes: ['Position OSM. Date de vérification terrain non disponible.'],
    }
  }
}
