'use client'

// WebGL-independent 2D map.
//
// The MapLibre canvas can fail to be presented even when its pixels are
// correct (observed in the desktop browser). This SVG view is drawn from the
// same GeoJSON layers and the same Web Mercator maths, so the 2D mode always
// shows the geographic data. Pan, wheel zoom and two-finger pinch are handled
// with pointer events. It is a companion view, not a second data model.

import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  WheelEvent as ReactWheelEvent,
} from 'react'
import type { TwinManifest } from '@/lib/data/types'
import type { GeoJsonFeatureCollection, LineStringGeometry, PointGeometry, PolygonGeometry } from '@/lib/data/geojson'
import { DEFAULT_VIEW } from '@/lib/map/defaults'
import { getTwinEngine } from '@/lib/twin/runtime'
import { useWorkspaceStore } from '@/store/workspace'

const BASE_ZOOM = 18
const TILE = 256 * 2 ** BASE_ZOOM
const CENTER: [number, number] = [-17.3906, 14.7645]
const MIN_SCALE = 2 ** (13 - BASE_ZOOM)
const MAX_SCALE = 2 ** (19 - BASE_ZOOM)

type BuildingProps = { id: string }
type RoadProps = { id: string; kind?: string }
type FacilityProps = { id: string; category?: string; name?: string }

function worldX(lng: number): number {
  return ((lng + 180) / 360) * TILE
}

function worldY(lat: number): number {
  const sin = Math.sin((lat * Math.PI) / 180)
  return (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * TILE
}

const ORIGIN_X = worldX(CENTER[0])
const ORIGIN_Y = worldY(CENTER[1])

function local(lng: number, lat: number): [number, number] {
  return [worldX(lng) - ORIGIN_X, worldY(lat) - ORIGIN_Y]
}

function ringPath(ring: number[][]): string {
  let path = ''
  for (let i = 0; i < ring.length; i += 1) {
    const point = ring[i]
    if (!point) continue
    const [x, y] = local(point[0]!, point[1]!)
    path += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
  }
  return path ? `${path}Z` : ''
}

const FACILITY_COLORS: Record<string, string> = {
  hospital: '#a13a2a',
  clinic: '#a13a2a',
  doctors: '#a13a2a',
  dentist: '#a13a2a',
  pharmacy: '#2b6f8f',
  school: '#9a6b1f',
  university: '#9a6b1f',
  marketplace: '#a06a2c',
  police: '#3f4f66',
  fire_station: '#3f4f66',
  townhall: '#3f4f66',
  place_of_worship: '#6a5a7a',
  water_tap: '#2b6f8f',
  drinking_water: '#2b6f8f',
}

interface LayersData {
  buildings: GeoJsonFeatureCollection<PolygonGeometry, BuildingProps>
  roads: GeoJsonFeatureCollection<LineStringGeometry, RoadProps>
  facilities: GeoJsonFeatureCollection<PointGeometry, FacilityProps>
  flood: { overlay: string | null; bounds: [number, number, number, number] | null }
}

export function Canvas2DMap({ manifest }: { manifest: TwinManifest }) {
  const [data, setData] = useState<LayersData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [size, setSize] = useState({ width: 800, height: 480 })
  const [view, setView] = useState({ panX: 0, panY: 0, scale: 2 ** (DEFAULT_VIEW.zoom - BASE_ZOOM) })
  const containerRef = useRef<HTMLDivElement | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinch = useRef<{ distance: number; scale: number } | null>(null)
  const dragged = useRef(false)
  const layers = useWorkspaceStore((s) => s.layers)

  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    const update = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let cancelled = false
    const empty = <G, P>(): GeoJsonFeatureCollection<G, P> => ({ type: 'FeatureCollection', features: [] })
    const tiles = manifest.layers.buildings?.tiles ?? []
    Promise.all([
      Promise.all(
        tiles.map(async (tile) => {
          const response = await fetch(tile.url)
          if (!response.ok) throw new Error(`HTTP ${response.status} ${tile.url}`)
          return (await response.json()) as GeoJsonFeatureCollection<PolygonGeometry, BuildingProps>
        }),
      ),
      manifest.layers.roads
        ? fetch(manifest.layers.roads.url).then((r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`)
            return r.json() as Promise<GeoJsonFeatureCollection<LineStringGeometry, RoadProps>>
          })
        : Promise.resolve(empty<LineStringGeometry, RoadProps>()),
      manifest.layers.facilities
        ? fetch(manifest.layers.facilities.url).then((r) => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`)
            return r.json() as Promise<GeoJsonFeatureCollection<PointGeometry, FacilityProps>>
          })
        : Promise.resolve(empty<PointGeometry, FacilityProps>()),
    ])
      .then(async ([tilesData, roads, facilities]) => {
        if (cancelled) return
        let flood: LayersData['flood'] = { overlay: null, bounds: null }
        const floodMeta = manifest.layers.floodSample
        if (floodMeta) {
          const response = await fetch(floodMeta.url)
          if (response.ok) {
            const buffer = await response.arrayBuffer()
            const values = new Int16Array(buffer)
            const overlay = document.createElement('canvas')
            overlay.width = floodMeta.width
            overlay.height = floodMeta.height
            const context = overlay.getContext('2d')
            if (context) {
              const image = context.createImageData(floodMeta.width, floodMeta.height)
              for (let i = 0; i < values.length; i += 1) {
                const depth = Math.max(0, (values[i] ?? 0) * floodMeta.depthScale)
                const ratio = Math.min(1, depth / Math.max(0.1, floodMeta.maxDepthM))
                image.data[i * 4] = 30 + (1 - ratio) * 120
                image.data[i * 4 + 1] = 90 + (1 - ratio) * 90
                image.data[i * 4 + 2] = 140 + (1 - ratio) * 60
                image.data[i * 4 + 3] = depth > 0.03 ? 150 : 0
              }
              context.putImageData(image, 0, 0)
              flood = { overlay: overlay.toDataURL('image/png'), bounds: floodMeta.bounds }
            }
          }
        }
        setData({
          buildings: { type: 'FeatureCollection', features: tilesData.flatMap((tile) => tile.features) },
          roads,
          facilities,
          flood,
        })
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason))
      })
    return () => {
      cancelled = true
    }
  }, [manifest])

  const buildingPath = useMemo(
    () => (data?.buildings.features ?? []).map((f) => f.geometry.coordinates.map(ringPath).join('')).join(''),
    [data],
  )
  const roadPath = useMemo(
    () =>
      (data?.roads.features ?? [])
        .map((feature) => {
          const coords = feature.geometry.coordinates
          return coords
            .map((point, index) => {
              const [x, y] = local(point[0]!, point[1]!)
              return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`
            })
            .join('')
        })
        .join(''),
    [data],
  )
  const facilities = useMemo(
    () =>
      (data?.facilities.features ?? []).map((feature) => {
        const [lng, lat] = feature.geometry.coordinates
        const [x, y] = local(lng!, lat!)
        const category = feature.properties.category ?? 'other'
        return { id: feature.properties.id, x, y, category, color: FACILITY_COLORS[category] ?? '#6a6a62' }
      }),
    [data],
  )
  const buildingCentroids = useMemo(
    () =>
      (data?.buildings.features ?? []).map((feature) => {
        const ring = feature.geometry.coordinates[0] ?? []
        let x = 0
        let y = 0
        for (const point of ring) {
          x += point[0]!
          y += point[1]!
        }
        const [lx, ly] = local(x / Math.max(1, ring.length), y / Math.max(1, ring.length))
        return { id: feature.properties.id, x: lx, y: ly }
      }),
    [data],
  )

  const transform = `translate(${size.width / 2} ${size.height / 2}) scale(${view.scale}) translate(${-view.panX} ${-view.panY})`

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    ;(event.target as Element).setPointerCapture?.(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    dragged.current = false
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      if (a && b) pinch.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale: view.scale }
    }
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const previous = pointers.current.get(event.pointerId)
    if (!previous) return
    const next = { x: event.clientX, y: event.clientY }
    pointers.current.set(event.pointerId, next)
    if (pointers.current.size === 1) {
      const dx = next.x - previous.x
      const dy = next.y - previous.y
      if (Math.abs(dx) + Math.abs(dy) > 2) dragged.current = true
      setView((current) => ({ ...current, panX: current.panX - dx / current.scale, panY: current.panY - dy / current.scale }))
    } else if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()]
      if (!a || !b) return
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, pinch.current.scale * (distance / pinch.current.distance)))
      dragged.current = true
      setView((current) => ({ ...current, scale }))
    }
  }

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinch.current = null
  }

  const onWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    const factor = Math.exp(-event.deltaY * 0.0015)
    setView((current) => ({
      ...current,
      scale: Math.min(MAX_SCALE, Math.max(MIN_SCALE, current.scale * factor)),
    }))
  }

  const onClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (dragged.current) return
    const rect = event.currentTarget.getBoundingClientRect()
    const wx = (event.clientX - rect.left - size.width / 2) / view.scale + view.panX
    const wy = (event.clientY - rect.top - size.height / 2) / view.scale + view.panY
    let best: { id: string; distance: number } | null = null
    for (const centroid of buildingCentroids) {
      const distance = Math.hypot(centroid.x - wx, centroid.y - wy)
      if (!best || distance < best.distance) best = { id: centroid.id, distance }
    }
    if (best && best.distance < 14 / view.scale) {
      getTwinEngine()?.select({ kind: 'building', id: best.id })
    }
  }

  if (error) {
    return (
      <div className="absolute inset-0 z-10 grid place-items-center bg-canvas p-6 text-center">
        <p role="alert" className="max-w-sm rounded border border-danger/30 bg-danger-soft px-3 py-2 text-[12px] text-danger">
          Carte 2D indisponible: {error}
        </p>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      role="application"
      aria-label="Carte 2D vectorielle de Pikine"
      className="absolute inset-0 z-10 touch-none overflow-hidden bg-canvas"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
      onClick={onClick}
      onDoubleClick={() => setView((current) => ({ ...current, scale: Math.min(MAX_SCALE, current.scale * 1.6) }))}
    >
      <svg width={size.width} height={size.height} className="block" aria-hidden="true">
        <g transform={transform}>
          {manifest.basemap ? (
            <image
              href={manifest.basemap.url}
              x={local(manifest.basemap.bounds[0], manifest.basemap.bounds[3])[0]}
              y={local(manifest.basemap.bounds[0], manifest.basemap.bounds[3])[1]}
              width={worldX(manifest.basemap.bounds[2]) - worldX(manifest.basemap.bounds[0])}
              height={worldY(manifest.basemap.bounds[1]) - worldY(manifest.basemap.bounds[3])}
              preserveAspectRatio="none"
              opacity={0.9}
            />
          ) : null}
          {layers.roads ? (
            <path d={roadPath} fill="none" stroke="#9c917c" strokeWidth={1.4} vectorEffect="non-scaling-stroke" />
          ) : null}
          {layers.buildings ? (
            <path
              d={buildingPath}
              fill="#b3a894"
              fillOpacity={0.55}
              fillRule="evenodd"
              stroke="#7f7460"
              strokeWidth={0.4}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
          {layers.flood && data?.flood.overlay && data.flood.bounds ? (
            <image
              href={data.flood.overlay}
              x={local(data.flood.bounds[0], data.flood.bounds[3])[0]}
              y={local(data.flood.bounds[0], data.flood.bounds[3])[1]}
              width={worldX(data.flood.bounds[2]) - worldX(data.flood.bounds[0])}
              height={worldY(data.flood.bounds[1]) - worldY(data.flood.bounds[3])}
              preserveAspectRatio="none"
              opacity={0.62}
              style={{ imageRendering: 'pixelated' }}
            />
          ) : null}
          {layers.facilities
            ? facilities.map((facility) => (
                <circle
                  key={facility.id}
                  cx={facility.x}
                  cy={facility.y}
                  r={5 / view.scale}
                  fill={facility.color}
                  stroke="#ffffff"
                  strokeWidth={1.5 / view.scale}
                />
              ))
            : null}
        </g>
      </svg>
      <div className="pointer-events-none absolute bottom-3 left-3 rounded-sm border border-line bg-panel/90 px-2 py-1 font-mono text-[10px] text-ink-faint">
        Rendu 2D vectoriel (sans WebGL) · molette / pincement pour zoomer · glisser pour déplacer
        {data ? ` · ${data.buildings.features.length} bâtiments` : ' · chargement…'}
      </div>
    </div>
  )
}
