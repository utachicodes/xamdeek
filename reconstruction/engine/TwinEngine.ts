// Facade that owns the reconstruction runtime: data loading, scene managers,
// the MapLibre 3D layer and the 2D companion layers. React talks to this class
// through callbacks and a small imperative API.

import {
  ClampToEdgeWrapping,
  DoubleSide,
  GreaterEqualDepth,
  MeshStandardMaterial,
  SRGBColorSpace,
  TextureLoader,
} from 'three'
import type { Map as MapLibreMap } from 'maplibre-gl'
import type {
  GeoJsonFeatureCollection,
  LineStringGeometry,
  PointGeometry,
  PolygonGeometry,
} from '@/lib/data/geojson'
import type { BuildingTileMeta, TwinManifest } from '@/lib/data/types'
import { describeVerticalReference, type VerticalReference } from '@/lib/geo/vertical'
import { CameraManager } from '@/reconstruction/engine/CameraManager'
import { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'
import { Map2DIntegration } from '@/reconstruction/engine/Map2DIntegration'
import { MapIntegration, TWIN_LAYER_ID } from '@/reconstruction/engine/MapIntegration'
import { SceneManager } from '@/reconstruction/engine/SceneManager'
import { RaycastManager } from '@/reconstruction/selection/RaycastManager'
import { FeatureInspector } from '@/reconstruction/selection/FeatureInspector'
import { AssetLoader } from '@/reconstruction/tiles/AssetLoader'
import { TileManager } from '@/reconstruction/tiles/TileManager'
import { BuildingLoader } from '@/reconstruction/buildings/BuildingLoader'
import { BuildingManager, type BuildingManagerStats } from '@/reconstruction/buildings/BuildingManager'
import { InfrastructureManager } from '@/reconstruction/infrastructure/InfrastructureManager'
import { FloodManager, type FloodStats } from '@/reconstruction/analysis/FloodManager'
import { ElevationSampler } from '@/reconstruction/terrain/ElevationSampler'
import { TerrainLoader } from '@/reconstruction/terrain/TerrainLoader'
import { TerrainManager } from '@/reconstruction/terrain/TerrainBuilder'
import { createTerrainMaterial } from '@/reconstruction/terrain/TerrainMaterial'
import type { RenderStats } from '@/reconstruction/engine/RenderManager'
import type { BuildingSourceProperties, RawBuildingTile } from '@/reconstruction/types/Building'
import type { InspectorModel } from '@/reconstruction/types/GeographicFeature'
import type { DrainageProperties, FacilityProperties, RoadProperties } from '@/reconstruction/types/Infrastructure'
import type { TerrainStats } from '@/reconstruction/types/Terrain'

export type ViewMode = '2d' | '3d'
export type TwinLayer = 'terrain' | 'buildings' | 'roads' | 'drainage' | 'facilities' | 'flood'

export interface EngineProgress {
  terrain: 'idle' | 'loading' | 'ready' | 'error'
  core: 'idle' | 'loading' | 'ready' | 'error'
  buildings: { loaded: number; loading: number; error: number; total: number }
  buildingsBuilt: number
  tilesBuilt: number
}

export interface SearchResult {
  ref: import('@/reconstruction/types/GeographicFeature').FeatureRef
  label: string
  detail: string
  coordinates: { lng: number; lat: number }
}

export interface TwinEngineCounts {
  buildingsLoaded: number
  buildingsTotal: number
  roads: number
  railways: number
  bridges: number
  drainage: number
  facilities: number
  facilityCategories: Record<string, number>
}

export interface TwinEngineCallbacks {
  onSelect?: (ref: import('@/reconstruction/types/GeographicFeature').FeatureRef | null, inspector: InspectorModel | null) => void
  onStats?: (stats: RenderStats) => void
  onProgress?: (progress: EngineProgress) => void
  onBuildingStats?: (stats: BuildingManagerStats) => void
  onCounts?: (counts: TwinEngineCounts) => void
  onFloodStats?: (stats: FloodStats) => void
  onError?: (message: string) => void
}

type CoreCollections = {
  roads: GeoJsonFeatureCollection<LineStringGeometry, RoadProperties>
  drainage: GeoJsonFeatureCollection<LineStringGeometry, DrainageProperties>
  facilities: GeoJsonFeatureCollection<PointGeometry, FacilityProperties>
}

function emptyCollection<G, P>(): GeoJsonFeatureCollection<G, P> {
  return { type: 'FeatureCollection', features: [] }
}

function inferVerticalReference(manifest: TwinManifest): VerticalReference {
  const source = manifest.sources.find((s) => s.id === manifest.terrain?.sourceId)
  const datum = source?.verticalDatum ?? ''
  if (/orthom/i.test(datum)) {
    return {
      kind: 'orthometric',
      name: datum,
      geoidModel: /EGM96/i.test(datum) ? 'EGM96 (mentionné, non appliqué)' : undefined,
    }
  }
  return { kind: 'unknown', name: datum || 'non documenté' }
}

export class TwinEngine {
  readonly cs: CoordinateSystem
  readonly verticalReference: VerticalReference
  readonly mapIntegration: MapIntegration
  private readonly sceneManager: SceneManager
  private readonly cameraManager: CameraManager
  private readonly raycasts = new RaycastManager()
  private readonly assets = new AssetLoader()
  private readonly inspector: FeatureInspector
  private readonly loadedBuildings = new Map<
    string,
    GeoJsonFeatureCollection<PolygonGeometry, BuildingSourceProperties>
  >()
  private terrainManager: TerrainManager | null = null
  private sampler: ElevationSampler | null = null
  private buildingManager: BuildingManager | null = null
  private infrastructure: InfrastructureManager | null = null
  private buildingTiles: TileManager<BuildingTileMeta, RawBuildingTile> | null = null
  private buildingLoader: BuildingLoader | null = null
  private floodManager: FloodManager | null = null
  private floodStats: FloodStats | null = null
  private core: CoreCollections | null = null
  private map2d: Map2DIntegration | null = null
  private map: MapLibreMap | null = null
  private viewMode: ViewMode = '3d'
  private exaggeration = 1
  private layerVisibility: Record<TwinLayer, boolean> = {
    terrain: true,
    buildings: true,
    roads: true,
    drainage: true,
    facilities: true,
    flood: false,
  }
  private progress: EngineProgress = {
    terrain: 'idle',
    core: 'idle',
    buildings: { loaded: 0, loading: 0, error: 0, total: 0 },
    buildingsBuilt: 0,
    tilesBuilt: 0,
  }
  private terrainStats: TerrainStats | null = null

  constructor(
    private readonly manifest: TwinManifest,
    private readonly callbacks: TwinEngineCallbacks = {},
  ) {
    if (!manifest.pilot) throw new Error('Manifeste sans zone pilote.')
    this.verticalReference = inferVerticalReference(manifest)
    this.cs = new CoordinateSystem(
      { lng: manifest.pilot.center[0], lat: manifest.pilot.center[1], elevation: 0 },
      { verticalReference: this.verticalReference, utmZone: 28 },
    )
    this.sceneManager = new SceneManager()
    this.cameraManager = new CameraManager()
    this.mapIntegration = new MapIntegration(
      this.cs,
      this.sceneManager,
      this.cameraManager,
      this.raycasts,
      {
        onSelect: (ref) => this.select(ref),
        onStats: (stats) => this.callbacks.onStats?.(stats),
        onError: (message) => this.fail(message),
      },
    )
    this.inspector = new FeatureInspector(manifest.sources)
  }

  get pilot() {
    const pilot = this.manifest.pilot
    if (!pilot) throw new Error('Manifeste sans zone pilote.')
    return pilot
  }

  get verticalLabel(): string {
    return describeVerticalReference(this.verticalReference)
  }

  async initialize(): Promise<void> {
    try {
      await this.initializeTerrain()
      this.initializeManagers()
      await this.loadCoreLayers()
      await this.loadFloodSample()
      this.startBuildingTiles()
    } catch (error) {
      this.fail(error instanceof Error ? error.message : String(error))
      throw error
    }
  }

  private async initializeTerrain(): Promise<void> {
    if (!this.manifest.terrain) throw new Error('Manifeste sans terrain: impossible de reconstruire en 3D.')
    this.progress.terrain = 'loading'
    this.emitProgress()
    const loader = new TerrainLoader(this.assets)
    const tiles = await loader.loadAll(this.manifest.terrain)
    const first = tiles[0]
    if (!first) throw new Error('Aucune tuile de terrain chargée.')
    this.sampler = new ElevationSampler(tiles)
    this.terrainStats = this.sampler.stats
    this.terrainManager = new TerrainManager(this.cs, {
      exaggeration: this.exaggeration,
      material: await this.createTerrainMaterial(),
    })
    this.terrainManager.setTile(first)
    this.sceneManager.terrainGroup.add(this.terrainManager.group)
    this.progress.terrain = 'ready'
    this.emitProgress()
  }

  private async createTerrainMaterial(): Promise<MeshStandardMaterial> {
    const basemap = this.manifest.basemap
    if (!basemap) return createTerrainMaterial()
    try {
      const texture = await new TextureLoader().loadAsync(basemap.url)
      texture.colorSpace = SRGBColorSpace
      texture.wrapS = ClampToEdgeWrapping
      texture.wrapT = ClampToEdgeWrapping
      texture.anisotropy = 4
      return createTerrainMaterial({ map: texture })
    } catch {
      // The texture is decoration; terrain still renders with vertex colours.
      return createTerrainMaterial()
    }
  }

  private initializeManagers(): void {
    if (!this.sampler) throw new Error('Terrain non initialisé.')
    this.buildingManager = new BuildingManager(
      this.cs,
      this.sampler,
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.85,
        metalness: 0,
        flatShading: true,
        // The mercator anchor has a negative determinant; double-sided faces
        // remove any winding ambiguity for extruded solids.
        side: DoubleSide,
        depthFunc: GreaterEqualDepth,
      }),
    )
    this.sceneManager.buildingsGroup.add(this.buildingManager.group)
    this.infrastructure = new InfrastructureManager(this.cs, this.sampler)
    this.sceneManager.infrastructureGroup.add(this.infrastructure.group)

    this.raycasts.add((raycaster) => {
      const record = this.buildingManager?.pick(raycaster)
      return record ? { kind: 'building', id: record.id } : null
    })
    this.raycasts.add((raycaster) => {
      const facility = this.infrastructure?.pickFacility(raycaster)
      return facility ? { kind: 'facility', id: facility.id } : null
    })
    this.raycasts.add((raycaster) => {
      const road = this.infrastructure?.pickRoad(raycaster)
      return road ? { kind: 'road', id: road.id } : null
    })
    this.raycasts.add((raycaster) => {
      const drainage = this.infrastructure?.pickDrainage(raycaster)
      return drainage ? { kind: 'drainage', id: drainage.id } : null
    })
  }

  private async loadCoreLayers(): Promise<void> {
    const layers = this.manifest.layers
    this.progress.core = 'loading'
    this.emitProgress()
    const [roads, drainage, facilities] = await Promise.all([
      layers.roads
        ? this.assets.loadJson<GeoJsonFeatureCollection<LineStringGeometry, RoadProperties>>(layers.roads.url)
        : Promise.resolve(emptyCollection<LineStringGeometry, RoadProperties>()),
      layers.drainage
        ? this.assets.loadJson<GeoJsonFeatureCollection<LineStringGeometry, DrainageProperties>>(layers.drainage.url)
        : Promise.resolve(emptyCollection<LineStringGeometry, DrainageProperties>()),
      layers.facilities
        ? this.assets.loadJson<GeoJsonFeatureCollection<PointGeometry, FacilityProperties>>(layers.facilities.url)
        : Promise.resolve(emptyCollection<PointGeometry, FacilityProperties>()),
    ])
    this.core = { roads, drainage, facilities }
    this.infrastructure?.setRoads(roads.features, this.exaggeration)
    this.infrastructure?.setDrainage(drainage.features, this.exaggeration)
    this.infrastructure?.setFacilities(facilities.features, this.exaggeration)
    this.progress.core = 'ready'
    this.emitProgress()
    this.callbacks.onCounts?.(this.getCounts())
  }

  private async loadFloodSample(): Promise<void> {
    const sample = this.manifest.layers.floodSample
    if (!sample || !this.buildingManager || !this.sampler) return
    this.floodManager = new FloodManager(this.cs, this.sampler, this.buildingManager)
    this.sceneManager.floodGroup.add(this.floodManager.group)
    try {
      this.floodStats = await this.floodManager.load(sample, this.assets)
      this.floodManager.setVisible(this.layerVisibility.flood)
      this.callbacks.onFloodStats?.(this.floodStats)
    } catch (error) {
      this.fail(`Inondation (démonstration): ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  private startBuildingTiles(): void {
    const buildings = this.manifest.layers.buildings
    if (!buildings || buildings.tiles.length === 0) return
    this.buildingLoader = new BuildingLoader(this.assets)
    this.buildingTiles = new TileManager(buildings.tiles, (meta) => {
      if (!this.buildingLoader) throw new Error('Chargeur de bâtiments absent.')
      return this.buildingLoader.loadTile(meta)
    })
    this.buildingTiles.onEvent((event) => {
      if (event.type === 'loaded' && event.tile.data) {
        const raw = event.tile.data
        this.buildingManager?.addTile(raw, this.exaggeration)
        const collection: GeoJsonFeatureCollection<PolygonGeometry, BuildingSourceProperties> = {
          type: 'FeatureCollection',
          features: raw.features,
        }
        this.loadedBuildings.set(raw.meta.id, collection)
        this.map2d?.setBuildingTile(raw.meta.id, collection)
        this.callbacks.onBuildingStats?.(this.buildingManager?.getStats() ?? {
          tiles: 0,
          buildings: 0,
          skipped: 0,
          vertices: 0,
          triangles: 0,
        })
        this.callbacks.onCounts?.(this.getCounts())
        this.floodManager?.onBuildingsChanged()
        this.floodStats = this.floodManager?.getStats() ?? null
        if (this.floodStats) this.callbacks.onFloodStats?.(this.floodStats)
      } else if (event.type === 'error') {
        this.fail(`Tuile bâtie ${event.tile.meta.id}: ${event.tile.error ?? 'échec de chargement'}`)
      }
      this.updateProgress()
      this.mapIntegration.requestRepaint()
    })
    const [lng, lat] = this.pilot.center
    this.buildingTiles.update({ lng, lat }, 1000)
  }

  attachToMap(map: MapLibreMap): void {
    this.map = map
    this.map2d = new Map2DIntegration(map, { onSelect: (ref) => this.select(ref) })
    if (this.core) {
      this.map2d.setRoads(this.core.roads)
      this.map2d.setDrainage(this.core.drainage)
      this.map2d.setFacilities(this.core.facilities)
    }
    for (const [id, collection] of this.loadedBuildings) {
      this.map2d.setBuildingTile(id, collection)
    }
    this.applyLayerVisibility()
    this.setViewMode(this.viewMode)
    map.on('moveend', this.handleMove)
  }

  detachFromMap(): void {
    if (!this.map) return
    this.map.off('moveend', this.handleMove)
    if (this.map.getLayer(TWIN_LAYER_ID)) this.map.removeLayer(TWIN_LAYER_ID)
    this.map2d?.dispose()
    this.map2d = null
    this.map = null
  }

  private readonly handleMove = (): void => {
    const center = this.map?.getCenter()
    if (!center) return
    this.buildingTiles?.update({ lng: center.lng, lat: center.lat }, 1000)
  }

  setViewMode(mode: ViewMode): void {
    this.viewMode = mode
    this.map2d?.setViewMode(mode)
    if (!this.map) return
    if (mode === '3d') {
      if (!this.map.getLayer(TWIN_LAYER_ID)) this.map.addLayer(this.mapIntegration)
      this.map.easeTo({ pitch: 50, duration: 500 })
    } else {
      if (this.map.getLayer(TWIN_LAYER_ID)) this.map.removeLayer(TWIN_LAYER_ID)
      this.map.easeTo({ pitch: 0, bearing: 0, duration: 500 })
    }
  }

  setLayerVisibility(layer: TwinLayer, visible: boolean): void {
    this.layerVisibility[layer] = visible
    if (layer === 'terrain') this.terrainManager?.setVisible(visible)
    else if (layer === 'buildings') {
      this.buildingManager?.setVisible(visible)
      this.map2d?.setLayerVisible('buildings', visible)
    } else if (layer === 'roads') {
      this.infrastructure?.setLayerVisible('roads', visible)
      this.map2d?.setLayerVisible('roads', visible)
    } else if (layer === 'drainage') {
      this.infrastructure?.setLayerVisible('drainage', visible)
      this.map2d?.setLayerVisible('drainage', visible)
    } else if (layer === 'facilities') {
      this.infrastructure?.setLayerVisible('facilities', visible)
      this.map2d?.setLayerVisible('facilities', visible)
    } else if (layer === 'flood') {
      this.floodManager?.setVisible(visible)
    }
    this.mapIntegration.requestRepaint()
  }

  getLayerVisibility(): Record<TwinLayer, boolean> {
    return { ...this.layerVisibility }
  }

  setExaggeration(value: number): void {
    if (value === this.exaggeration) return
    this.exaggeration = value
    this.terrainManager?.setExaggeration(value)
    this.buildingManager?.rebuild(value)
    this.infrastructure?.rebuild(value)
    this.floodManager?.setExaggeration(value)
    this.mapIntegration.requestRepaint()
  }

  select(ref: import('@/reconstruction/types/GeographicFeature').FeatureRef | null): void {
    this.map2d?.setSelected(ref)
    if (!ref) {
      this.buildingManager?.clearHighlight()
      this.callbacks.onSelect?.(null, null)
      this.mapIntegration.requestRepaint()
      return
    }
    let inspector: InspectorModel | null = null
    if (ref.kind === 'building') {
      const record = this.buildingManager?.getRecord(ref.id)
      if (record) {
        this.buildingManager?.highlight(ref.id)
        inspector = this.inspector.forBuilding(record)
        if (inspector && this.floodManager && this.layerVisibility.flood) {
          const depth = this.floodManager.depthForBuilding(ref.id)
          if (depth > 0) {
            inspector.fields.push({
              key: 'Exposition inondation (démo)',
              value: `profondeur max ${depth.toFixed(2)} m`,
              provenance: 'synthetic',
            })
            inspector.notes.push(
              'Profondeur issue d’un échantillon SYNTHÉTIQUE de démonstration, pas d’une simulation hydrologique.',
            )
          }
        }
      }
    } else {
      this.buildingManager?.clearHighlight()
      if (ref.kind === 'facility') {
        const record = this.infrastructure?.getFacility(ref.id)
        if (record) inspector = this.inspector.forFacility(record)
      } else if (ref.kind === 'road') {
        const properties = this.infrastructure?.getRoad(ref.id)
        if (properties) inspector = this.inspector.forRoad(properties, properties.centroid ?? null)
      } else if (ref.kind === 'drainage') {
        const properties = this.infrastructure?.getDrainage(ref.id)
        if (properties) inspector = this.inspector.forDrainage(properties, properties.centroid ?? null)
      }
    }
    this.callbacks.onSelect?.(ref, inspector)
    this.mapIntegration.requestRepaint()
  }

  coordinatesFor(ref: import('@/reconstruction/types/GeographicFeature').FeatureRef): { lng: number; lat: number } | null {
    if (ref.kind === 'building') {
      const record = this.buildingManager?.getRecord(ref.id)
      return record ? record.centroid : null
    }
    if (ref.kind === 'facility') {
      const record = this.infrastructure?.getFacility(ref.id)
      return record ? { lng: record.lng, lat: record.lat } : null
    }
    if (ref.kind === 'road') {
      const centroid = this.infrastructure?.getRoad(ref.id)?.centroid
      return centroid ? { lng: centroid[0], lat: centroid[1] } : null
    }
    if (ref.kind === 'drainage') {
      const centroid = this.infrastructure?.getDrainage(ref.id)?.centroid
      return centroid ? { lng: centroid[0], lat: centroid[1] } : null
    }
    return null
  }

  focus(ref: import('@/reconstruction/types/GeographicFeature').FeatureRef): void {
    const coordinates = this.coordinatesFor(ref)
    if (coordinates && this.map) {
      this.map.flyTo({
        center: [coordinates.lng, coordinates.lat],
        zoom: Math.max(this.map.getZoom(), 16),
        pitch: this.viewMode === '3d' ? 55 : 0,
        duration: 900,
        essential: true,
      })
    }
    this.select(ref)
  }

  search(query: string, limit = 10): SearchResult[] {
    const q = query.trim().toLowerCase()
    if (q.length < 2) return []
    const results: SearchResult[] = []
    const seen = new Set<string>()

    for (const record of this.buildingManager?.allRecords() ?? []) {
      const haystack = [
        record.properties.name,
        record.id,
        record.properties['addr:street'],
        record.properties['addr:housenumber'],
        record.use,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
      if (!haystack.includes(q) || seen.has(record.id)) continue
      seen.add(record.id)
      results.push({
        ref: { kind: 'building', id: record.id },
        label: record.properties.name ?? `Bâtiment OSM ${record.properties.osmId}`,
        detail: `${record.use} · ${record.height.heightM.toFixed(1)} m (${record.height.verification === 'declared' ? 'déclarée' : 'estimée'})`,
        coordinates: record.centroid,
      })
      if (results.length >= limit) return results
    }

    for (const properties of this.infrastructure?.allRoads() ?? []) {
      if (!properties.name || !properties.name.toLowerCase().includes(q)) continue
      const id = properties.id
      if (seen.has(id)) continue
      seen.add(id)
      const centroid = properties.centroid
      if (!centroid) continue
      results.push({
        ref: { kind: 'road', id },
        label: properties.name,
        detail: `Voirie · ${properties.highway ?? properties.railway ?? ''}`,
        coordinates: { lng: centroid[0], lat: centroid[1] },
      })
      if (results.length >= limit) return results
    }
    return results
  }

  getTerrainStats(): TerrainStats | null {
    return this.terrainStats
  }

  getFloodStats(): FloodStats | null {
    return this.floodStats
  }

  getCounts(): TwinEngineCounts {    const infra = this.infrastructure?.counts
    const categories: Record<string, number> = {}
    for (const feature of this.core?.facilities.features ?? []) {
      const category = feature.properties.category
      categories[category] = (categories[category] ?? 0) + 1
    }
    return {
      buildingsLoaded: this.buildingManager?.getStats().buildings ?? 0,
      buildingsTotal: this.manifest.layers.buildings?.count ?? 0,
      roads: infra?.roads ?? 0,
      railways: infra?.railways ?? 0,
      bridges: infra?.bridges ?? 0,
      drainage: infra?.drainage ?? 0,
      facilities: infra?.facilities ?? 0,
      facilityCategories: categories,
    }
  }

  getManifest(): TwinManifest {
    return this.manifest
  }

  getProgress(): EngineProgress {
    return {
      ...this.progress,
      buildings: { ...this.progress.buildings },
    }
  }

  private updateProgress(): void {
    const progress = this.buildingTiles?.progress
    this.progress.buildings = {
      loaded: progress?.loaded ?? 0,
      loading: progress?.loading ?? 0,
      error: progress?.error ?? 0,
      total: progress?.total ?? 0,
    }
    const stats = this.buildingManager?.getStats()
    this.progress.buildingsBuilt = stats?.buildings ?? 0
    this.progress.tilesBuilt = stats?.tiles ?? 0
    this.emitProgress()
  }

  private emitProgress(): void {
    this.callbacks.onProgress?.(this.getProgress())
  }

  private applyLayerVisibility(): void {
    for (const layer of Object.keys(this.layerVisibility) as TwinLayer[]) {
      if (layer !== 'flood') this.setLayerVisibility(layer, this.layerVisibility[layer])
    }
  }

  private fail(message: string): void {
    this.callbacks.onError?.(message)
  }

  dispose(): void {
    this.detachFromMap()
    this.buildingTiles?.dispose()
    this.buildingTiles = null
    this.buildingManager?.dispose()
    this.buildingManager = null
    this.infrastructure?.dispose()
    this.infrastructure = null
    this.terrainManager?.dispose()
    this.terrainManager = null
    this.floodManager?.dispose()
    this.floodManager = null
    this.raycasts.clear()
    this.assets.clear()
    this.loadedBuildings.clear()
  }
}
