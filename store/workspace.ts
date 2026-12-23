'use client'

import { create } from 'zustand'
import type { TwinManifest } from '@/lib/data/types'
import type { BuildingManagerStats } from '@/reconstruction/buildings/BuildingManager'
import type { FloodStats } from '@/reconstruction/analysis/FloodManager'
import type { RenderStats } from '@/reconstruction/engine/RenderManager'
import type { EngineProgress, SearchResult, TwinEngineCounts, TwinLayer, ViewMode } from '@/reconstruction/engine/TwinEngine'
import type { FeatureRef, InspectorModel } from '@/reconstruction/types/GeographicFeature'

export type ModuleId =
  | 'overview'
  | 'flood'
  | 'mobility'
  | 'services'
  | 'infrastructure'
  | 'scenarios'
  | 'reports'
  | 'catalogue'

export interface CameraState {
  center: [number, number]
  zoom: number
  pitch: number
  bearing: number
}

interface WorkspaceState {
  manifest: TwinManifest | null
  dataStatus: 'idle' | 'loading' | 'ready' | 'error'
  manifestError: string | null
  engineError: string | null

  viewMode: ViewMode
  activeModule: ModuleId
  layers: Record<TwinLayer, boolean>
  exaggeration: number
  layersPanelOpen: boolean
  sidebarOpen: boolean
  inspectorOpen: boolean

  selectedRef: FeatureRef | null
  inspector: InspectorModel | null
  cursor: { lng: number; lat: number } | null
  camera: CameraState

  progress: EngineProgress | null
  renderStats: RenderStats | null
  buildingStats: BuildingManagerStats | null
  counts: TwinEngineCounts | null
  floodStats: FloodStats | null

  searchQuery: string
  searchResults: SearchResult[]

  setManifest: (manifest: TwinManifest) => void
  setDataStatus: (status: WorkspaceState['dataStatus']) => void
  setManifestError: (message: string | null) => void
  setEngineError: (message: string | null) => void
  setViewMode: (mode: ViewMode) => void
  setActiveModule: (module: ModuleId) => void
  toggleLayer: (layer: TwinLayer) => void
  setLayer: (layer: TwinLayer, visible: boolean) => void
  setExaggeration: (value: number) => void
  setLayersPanelOpen: (open: boolean) => void
  setSidebarOpen: (open: boolean) => void
  setInspectorOpen: (open: boolean) => void
  setSelection: (ref: FeatureRef | null, inspector: InspectorModel | null) => void
  setCursor: (cursor: { lng: number; lat: number } | null) => void
  setCamera: (camera: Partial<CameraState>) => void
  setProgress: (progress: EngineProgress) => void
  setRenderStats: (stats: RenderStats) => void
  setBuildingStats: (stats: BuildingManagerStats) => void
  setCounts: (counts: TwinEngineCounts) => void
  setFloodStats: (stats: FloodStats | null) => void
  setSearch: (query: string, results: SearchResult[]) => void
  clearSearch: () => void
}

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  manifest: null,
  dataStatus: 'idle',
  manifestError: null,
  engineError: null,

  viewMode: '3d',
  activeModule: 'overview',
  layers: {
    terrain: true,
    buildings: true,
    roads: true,
    drainage: true,
    facilities: true,
    flood: false,
  },
  exaggeration: 1,
  layersPanelOpen: false,
  sidebarOpen: false,
  inspectorOpen: false,

  selectedRef: null,
  inspector: null,
  cursor: null,
  camera: { center: [-17.3906, 14.7645], zoom: 16.3, pitch: 55, bearing: 0 },

  progress: null,
  renderStats: null,
  buildingStats: null,
  counts: null,
  floodStats: null,

  searchQuery: '',
  searchResults: [],

  setManifest: (manifest) => set({ manifest, dataStatus: 'ready', manifestError: null }),
  setDataStatus: (dataStatus) => set({ dataStatus }),
  setManifestError: (manifestError) => set({ manifestError, dataStatus: 'error' }),
  setEngineError: (engineError) => set({ engineError }),
  setViewMode: (viewMode) => set({ viewMode }),
  setActiveModule: (activeModule) =>
    set((state) => ({
      activeModule,
      sidebarOpen: false,
      inspectorOpen: true,
      // Opening the flood module turns its layer on: the panel must show
      // something, and the synthetic badge stays visible in the UI.
      layers: activeModule === 'flood' ? { ...state.layers, flood: true } : state.layers,
    })),
  toggleLayer: (layer) =>
    set((state) => ({ layers: { ...state.layers, [layer]: !state.layers[layer] } })),
  setLayer: (layer, visible) =>
    set((state) => ({ layers: { ...state.layers, [layer]: visible } })),
  setExaggeration: (exaggeration) => set({ exaggeration }),
  setLayersPanelOpen: (layersPanelOpen) => set({ layersPanelOpen }),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setInspectorOpen: (inspectorOpen) => set({ inspectorOpen }),
  setSelection: (selectedRef, inspector) =>
    set((state) => ({ selectedRef, inspector, inspectorOpen: inspector ? true : state.inspectorOpen })),
  setCursor: (cursor) => set({ cursor }),
  setCamera: (camera) => set((state) => ({ camera: { ...state.camera, ...camera } })),
  setProgress: (progress) => set({ progress }),
  setRenderStats: (renderStats) => set({ renderStats }),
  setBuildingStats: (buildingStats) => set({ buildingStats }),
  setCounts: (counts) => set({ counts }),
  setFloodStats: (floodStats) => set({ floodStats }),
  setSearch: (searchQuery, searchResults) => set({ searchQuery, searchResults }),
  clearSearch: () => set({ searchQuery: '', searchResults: [] }),
}))
