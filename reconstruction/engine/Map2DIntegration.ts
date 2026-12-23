// 2D companions of the 3D twin: building footprints, roads, drainage and
// facilities on the MapLibre map, sharing selection with the Three.js scene.

import type { Map as MapLibreMap, MapLayerMouseEvent } from 'maplibre-gl'
import type {
  GeoJsonFeatureCollection,
  LineStringGeometry,
  PointGeometry,
  PolygonGeometry,
} from '@/lib/data/geojson'
import type { BuildingSourceProperties } from '@/reconstruction/types/Building'
import type { DrainageProperties, FacilityProperties, RoadProperties } from '@/reconstruction/types/Infrastructure'
import type { FeatureRef } from '@/reconstruction/types/GeographicFeature'

export type Map2DLayer = 'buildings' | 'roads' | 'drainage' | 'facilities'

export interface Map2DCallbacks {
  onSelect?: (ref: FeatureRef | null) => void
}

interface GeoJsonSourceLike {
  setData(data: unknown): void
}

const SOURCE = {
  buildings: 'twin-buildings',
  roads: 'twin-roads',
  drainage: 'twin-drainage',
  facilities: 'twin-facilities',
} as const

const LAYER = {
  buildingsFill: 'twin-buildings-fill',
  buildingsLine: 'twin-buildings-line',
  roads: 'twin-roads-line',
  drainage: 'twin-drainage-line',
  facilities: 'twin-facilities-circle',
} as const

function emptyCollection(): GeoJsonFeatureCollection<never, never> {
  return { type: 'FeatureCollection', features: [] }
}

const FACILITY_COLORS: unknown[] = [
  'match',
  ['get', 'category'],
  ['hospital', 'clinic', 'doctors', 'dentist', 'nursing_home'],
  '#a13a2a',
  ['pharmacy', 'drinking_water', 'water_tap'],
  '#2b6f8f',
  ['school', 'university'],
  '#9a6b1f',
  ['marketplace', 'fuel'],
  '#a06a2c',
  ['police', 'fire_station', 'townhall'],
  '#3f4f66',
  ['place_of_worship'],
  '#6a5a7a',
  '#6a6a62',
]

export class Map2DIntegration {
  private readonly buildingTiles = new Map<
    string,
    GeoJsonFeatureCollection<PolygonGeometry, BuildingSourceProperties>
  >()
  private selectedRef: FeatureRef | null = null
  private readonly handlers: {
    event: 'click' | 'mouseenter' | 'mouseleave'
    layer: string
    handler: (event: MapLayerMouseEvent) => void
  }[] = []
  private disposed = false

  constructor(
    private readonly map: MapLibreMap,
    private readonly callbacks: Map2DCallbacks = {},
  ) {
    this.install()
  }

  private install(): void {
    const map = this.map
    map.addSource(SOURCE.buildings, {
      type: 'geojson',
      data: emptyCollection(),
      promoteId: 'id',
    })
    map.addSource(SOURCE.roads, { type: 'geojson', data: emptyCollection(), promoteId: 'id' })
    map.addSource(SOURCE.drainage, { type: 'geojson', data: emptyCollection(), promoteId: 'id' })
    map.addSource(SOURCE.facilities, { type: 'geojson', data: emptyCollection(), promoteId: 'id' })

    map.addLayer({
      id: LAYER.buildingsFill,
      type: 'fill',
      source: SOURCE.buildings,
      paint: {
        'fill-color': [
          'case',
          ['boolean', ['feature-state', 'selected'], false],
          '#0f6b61',
          [
            'interpolate',
            ['linear'],
            ['coalesce', ['to-number', ['get', 'levelsTag']], 1],
            1,
            '#cfc7b3',
            5,
            '#9f9178',
          ],
        ],
        'fill-opacity': 0.62,
      },
    })
    map.addLayer({
      id: LAYER.buildingsLine,
      type: 'line',
      source: SOURCE.buildings,
      paint: {
        'line-color': [
          'case',
          ['boolean', ['feature-state', 'selected'], false],
          '#0f6b61',
          '#8c816d',
        ],
        'line-width': ['case', ['boolean', ['feature-state', 'selected'], false], 2.5, 0.8],
      },
    })
    map.addLayer({
      id: LAYER.roads,
      type: 'line',
      source: SOURCE.roads,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['match', ['get', 'kind'], 'railway', '#4f4a44', '#9c917c'],
        'line-width': [
          'interpolate',
          ['linear'],
          ['zoom'],
          12,
          ['match', ['get', 'highway'], ['primary', 'secondary'], 2.2, 1],
          16,
          ['match', ['get', 'highway'], ['primary', 'secondary'], 6, 'residential', 3, 1.5],
        ],
      },
    })
    map.addLayer({
      id: LAYER.drainage,
      type: 'line',
      source: SOURCE.drainage,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': ['case', ['==', ['get', 'covered'], 'yes'], '#8aa7b3', '#2b6f8f'],
        'line-width': 2,
        'line-dasharray': [2, 1.5],
      },
    })
    map.addLayer({
      id: LAYER.facilities,
      type: 'circle',
      source: SOURCE.facilities,
      paint: {
        'circle-color': FACILITY_COLORS as never,
        'circle-radius': [
          'case',
          ['boolean', ['feature-state', 'selected'], false],
          9,
          ['match', ['get', 'category'], ['hospital', 'school', 'marketplace'], 7, 5],
        ],
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': ['case', ['boolean', ['feature-state', 'selected'], false], 3, 1.5],
        'circle-opacity': 0.95,
      },
    })

    this.bind('click', LAYER.buildingsFill, (event) => {
      const id = event.features?.[0]?.id
      if (id !== undefined) this.callbacks.onSelect?.({ kind: 'building', id: String(id) })
    })
    this.bind('click', LAYER.roads, (event) => {
      const id = event.features?.[0]?.properties?.id
      if (id) this.callbacks.onSelect?.({ kind: 'road', id: String(id) })
    })
    this.bind('click', LAYER.drainage, (event) => {
      const id = event.features?.[0]?.properties?.id
      if (id) this.callbacks.onSelect?.({ kind: 'drainage', id: String(id) })
    })
    this.bind('click', LAYER.facilities, (event) => {
      const id = event.features?.[0]?.id
      if (id !== undefined) this.callbacks.onSelect?.({ kind: 'facility', id: String(id) })
    })

    for (const layer of [LAYER.buildingsFill, LAYER.roads, LAYER.drainage, LAYER.facilities]) {
      this.bind('mouseenter', layer, () => {
        this.map.getCanvas().style.cursor = 'pointer'
      })
      this.bind('mouseleave', layer, () => {
        this.map.getCanvas().style.cursor = ''
      })
    }
  }

  private bind(
    event: 'click' | 'mouseenter' | 'mouseleave',
    layer: string,
    handler: (event: MapLayerMouseEvent) => void,
  ): void {
    this.map.on(event, layer, handler)
    this.handlers.push({ event, layer, handler })
  }

  setBuildingTile(
    id: string,
    collection: GeoJsonFeatureCollection<PolygonGeometry, BuildingSourceProperties>,
  ): void {
    if (this.disposed) return
    this.buildingTiles.set(id, collection)
    const features: unknown[] = []
    for (const tile of this.buildingTiles.values()) features.push(...tile.features)
    this.source(SOURCE.buildings)?.setData({ type: 'FeatureCollection', features })
  }

  removeBuildingTile(id: string): void {
    if (!this.buildingTiles.delete(id)) return
    const features: unknown[] = []
    for (const tile of this.buildingTiles.values()) features.push(...tile.features)
    this.source(SOURCE.buildings)?.setData({ type: 'FeatureCollection', features })
  }

  setRoads(collection: GeoJsonFeatureCollection<LineStringGeometry, RoadProperties>): void {
    this.source(SOURCE.roads)?.setData(collection)
  }

  setDrainage(collection: GeoJsonFeatureCollection<LineStringGeometry, DrainageProperties>): void {
    this.source(SOURCE.drainage)?.setData(collection)
  }

  setFacilities(collection: GeoJsonFeatureCollection<PointGeometry, FacilityProperties>): void {
    this.source(SOURCE.facilities)?.setData(collection)
  }

  setSelected(ref: FeatureRef | null): void {
    if (this.disposed) return
    const previous = this.selectedRef
    if (previous) this.setState(previous, false)
    this.selectedRef = ref
    if (ref) this.setState(ref, true)
  }

  private setState(ref: FeatureRef, selected: boolean): void {
    if (ref.kind === 'building') {
      this.map.setFeatureState({ source: SOURCE.buildings, id: ref.id }, { selected })
    } else if (ref.kind === 'facility') {
      this.map.setFeatureState({ source: SOURCE.facilities, id: ref.id }, { selected })
    }
  }

  setLayerVisible(layer: Map2DLayer, visible: boolean): void {
    if (this.disposed) return
    const ids: string[] =
      layer === 'buildings'
        ? [LAYER.buildingsFill, LAYER.buildingsLine]
        : layer === 'roads'
          ? [LAYER.roads]
          : layer === 'drainage'
            ? [LAYER.drainage]
            : [LAYER.facilities]
    for (const id of ids) {
      if (this.map.getLayer(id)) {
        this.map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none')
      }
    }
  }

  /**
   * In 3D the extruded masses replace the flat footprint fill; a faint fill
   * remains for context and the facility dots are dimmed (3D markers exist).
   */
  setViewMode(mode: '2d' | '3d'): void {
    if (this.disposed) return
    if (this.map.getLayer(LAYER.buildingsFill)) {
      this.map.setPaintProperty(LAYER.buildingsFill, 'fill-opacity', mode === '3d' ? 0.12 : 0.62)
    }
    if (this.map.getLayer(LAYER.facilities)) {
      this.map.setPaintProperty(LAYER.facilities, 'circle-opacity', mode === '3d' ? 0.45 : 0.95)
    }
  }

  private source(id: string): GeoJsonSourceLike | undefined {
    if (!this.map.getSource(id)) return undefined
    return this.map.getSource(id) as unknown as GeoJsonSourceLike
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    for (const { event, layer, handler } of this.handlers) {
      this.map.off(event, layer, handler)
    }
    this.handlers.length = 0
    this.map.getCanvas().style.cursor = ''
    for (const layer of Object.values(LAYER)) {
      if (this.map.getLayer(layer)) this.map.removeLayer(layer)
    }
    for (const source of Object.values(SOURCE)) {
      if (this.map.getSource(source)) this.map.removeSource(source)
    }
    this.buildingTiles.clear()
    this.selectedRef = null
  }
}
