'use client'

import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useRef, useState } from 'react'
import { Map as MapLibreMap, setWorkerUrl, type StyleSpecification } from 'maplibre-gl'
import { t } from '@/lib/i18n'
import { getMap, registerMap } from '@/lib/map/mapRuntime'
import { DEFAULT_VIEW } from '@/lib/map/defaults'
import { getTwinEngine, registerTwinEngine } from '@/lib/twin/runtime'
import { throttle } from '@/lib/time'
import type { BasemapMeta, TwinManifest } from '@/lib/data/types'
import { TwinEngine, type TwinEngineCallbacks, type TwinLayer } from '@/reconstruction/engine/TwinEngine'
import { useWorkspaceStore } from '@/store/workspace'
import { MapControls } from './MapControls'
import { Canvas2DMap } from './Canvas2DMap'

// The basemap is generated locally from the DEM (scripts/make-basemap.mjs).
// No third-party tile service is used.
function buildBaseStyle(basemap: BasemapMeta | undefined): StyleSpecification {
  const sources: StyleSpecification['sources'] = {}
  const layers: StyleSpecification['layers'] = [
    { id: 'background', type: 'background', paint: { 'background-color': '#e9e7df' } },
  ]
  if (basemap) {
    const [w, s, e, n] = basemap.bounds
    sources.basemap = {
      type: 'image',
      url: basemap.url,
      coordinates: [
        [w, n],
        [e, n],
        [e, s],
        [w, s],
      ],
    }
    layers.push({ id: 'basemap', type: 'raster', source: 'basemap', paint: { 'raster-opacity': 1 } })
  }
  return { version: 8, sources, layers }
}

export function MapViewport({ manifest }: { manifest: TwinManifest }) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const engineError = useWorkspaceStore((s) => s.engineError)
  const viewMode = useWorkspaceStore((s) => s.viewMode)
  const layers = useWorkspaceStore((s) => s.layers)
  const exaggeration = useWorkspaceStore((s) => s.exaggeration)
  const center = manifest.pilot?.center

  useEffect(() => {
    const container = containerRef.current
    if (!container || !center) return
    setWorkerUrl('/maplibre/maplibre-gl-worker.mjs')
    const map = new MapLibreMap({
      container,
      style: buildBaseStyle(manifest.basemap),
      center,
      zoom: DEFAULT_VIEW.zoom,
      pitch: DEFAULT_VIEW.pitch,
      bearing: DEFAULT_VIEW.bearing,
      maxPitch: 75,
      dragRotate: true,
      touchPitch: true,
      touchZoomRotate: true,
      attributionControl: {
        compact: true,
        customAttribution: manifest.basemap?.attribution ?? '© OpenStreetMap contributors',
      },
    })
    registerMap(map)
    if (process.env.NODE_ENV !== 'production') {
      ;(window as unknown as { __xamdeekMap?: MapLibreMap }).__xamdeekMap = map
    }
    let alive = true
    // The flex layout settles after MapLibre initialises; without this the
    // canvas stays at its first (tiny) size and the map looks empty.
    let resizeFrame = 0
    const observer = new ResizeObserver(() => {
      if (resizeFrame) cancelAnimationFrame(resizeFrame)
      resizeFrame = requestAnimationFrame(() => {
        resizeFrame = 0
        map.resize()
      })
    })
    observer.observe(container)
    map.on('load', () => {
      if (alive) setMapReady(true)
    })
    map.on('error', (event) => {
      console.error('[map] erreur MapLibre', event.error ?? 'erreur carte')
    })
    const onMove = throttle(() => {
      useWorkspaceStore.getState().setCamera({
        center: [map.getCenter().lng, map.getCenter().lat],
        zoom: map.getZoom(),
        pitch: map.getPitch(),
        bearing: map.getBearing(),
      })
    }, 100)
    const onMouseMove = throttle((event: { lngLat: { lng: number; lat: number } }) => {
      useWorkspaceStore.getState().setCursor({ lng: event.lngLat.lng, lat: event.lngLat.lat })
    }, 100)
    map.on('move', onMove)
    map.on('mousemove', onMouseMove)
    map.on('mouseout', () => useWorkspaceStore.getState().setCursor(null))
    return () => {
      alive = false
      observer.disconnect()
      if (resizeFrame) cancelAnimationFrame(resizeFrame)
      map.remove()
      registerMap(null)
      if (process.env.NODE_ENV !== 'production') {
        delete (window as unknown as { __xamdeekMap?: MapLibreMap }).__xamdeekMap
      }
    }
  }, [manifest])

  useEffect(() => {
    if (!mapReady) return
    const map = getMap()
    if (!map) return
    let cancelled = false
    const callbacks: TwinEngineCallbacks = {
      onSelect: (ref, inspector) => useWorkspaceStore.getState().setSelection(ref, inspector),
      onStats: (stats) => useWorkspaceStore.getState().setRenderStats(stats),
      onProgress: (progress) => useWorkspaceStore.getState().setProgress(progress),
      onBuildingStats: (stats) => useWorkspaceStore.getState().setBuildingStats(stats),
      onCounts: (counts) => useWorkspaceStore.getState().setCounts(counts),
      onFloodStats: (stats) => useWorkspaceStore.getState().setFloodStats(stats),
      onError: (message) => useWorkspaceStore.getState().setEngineError(message),
    }
    const engine = new TwinEngine(manifest, callbacks)
    registerTwinEngine(engine)
    if (process.env.NODE_ENV !== 'production') {
      ;(window as unknown as { __xamdeekEngine?: TwinEngine }).__xamdeekEngine = engine
    }
    engine
      .initialize()
      .then(() => {
        if (cancelled) return
        engine.attachToMap(map)
        const state = useWorkspaceStore.getState()
        engine.setViewMode(state.viewMode)
        for (const [layer, visible] of Object.entries(state.layers)) {
          engine.setLayerVisibility(layer as TwinLayer, visible)
        }
        if (state.exaggeration !== 1) engine.setExaggeration(state.exaggeration)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        useWorkspaceStore
          .getState()
          .setEngineError(error instanceof Error ? error.message : String(error))
      })
    return () => {
      cancelled = true
      registerTwinEngine(null)
      engine.dispose()
      if (process.env.NODE_ENV !== 'production') {
        delete (window as unknown as { __xamdeekEngine?: TwinEngine }).__xamdeekEngine
      }
    }
  }, [mapReady, manifest])

  useEffect(() => {
    const engine = getTwinEngine()
    if (!engine) return
    for (const [layer, visible] of Object.entries(layers)) {
      engine.setLayerVisibility(layer as TwinLayer, visible)
    }
  }, [layers])

  useEffect(() => {
    getTwinEngine()?.setViewMode(viewMode)
  }, [viewMode])

  useEffect(() => {
    getTwinEngine()?.setExaggeration(exaggeration)
  }, [exaggeration])

  return (
    <div className="relative h-full min-h-[320px] w-full overflow-hidden bg-sunken">
      <div
        ref={containerRef}
        role="application"
        aria-label="Carte interactive de Pikine, Dakar"
        className="absolute inset-0"
      />
      {viewMode === '2d' ? <Canvas2DMap manifest={manifest} /> : null}
      <MapControls showCamera={viewMode === '3d'} />
      {!mapReady ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-canvas/60">
          <p className="rounded border border-line bg-panel px-3 py-2 text-[12px] text-ink-soft shadow-sm">
            {t('common.loading')}
          </p>
        </div>
      ) : null}
      {engineError ? (
        <div
          role="alert"
          className="absolute left-3 top-3 z-30 max-w-md rounded border border-danger/30 bg-danger-soft px-3 py-2 text-[12px] leading-relaxed text-danger shadow-sm"
        >
          <strong className="mr-1 font-semibold">{t('error.engine')}</strong>
          {engineError}
        </div>
      ) : null}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-sm border border-line bg-panel/90 px-2 py-1 font-mono text-[10px] text-ink-faint">
        {viewMode === '3d' ? 'Three.js · WebGL2 · MapLibre' : 'MapLibre GL · 2D'}
        {' · '}
        {Object.values(layers).filter(Boolean).length} couches
        {' · '}×{exaggeration} vertical
      </div>
    </div>
  )
}
