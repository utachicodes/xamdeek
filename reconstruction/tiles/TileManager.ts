// Progressive, distance-ordered tile loading with bounded concurrency.

import type { Bounds } from '@/lib/data/types'
import { haversineMeters } from '@/lib/geo/geodesy'

export type TileState = 'idle' | 'loading' | 'loaded' | 'error'

export interface TileRuntime<TMeta, TData> {
  meta: TMeta
  state: TileState
  data?: TData
  error?: string
  distanceM: number
}

export type TileEvent<TMeta, TData> =
  | { type: 'loading'; tile: TileRuntime<TMeta, TData> }
  | { type: 'loaded'; tile: TileRuntime<TMeta, TData> }
  | { type: 'error'; tile: TileRuntime<TMeta, TData> }

export interface TileManagerOptions {
  maxConcurrent?: number
}

export interface CenterLngLat {
  lng: number
  lat: number
}

function distanceToBounds(center: CenterLngLat, bounds: Bounds): number {
  const [w, s, e, n] = bounds
  const lng = Math.min(e, Math.max(w, center.lng))
  const lat = Math.min(n, Math.max(s, center.lat))
  return haversineMeters(center, { lng, lat })
}

export class TileManager<TMeta extends { id: string; bounds: Bounds }, TData> {
  private readonly runtime = new Map<string, TileRuntime<TMeta, TData>>()
  private readonly listeners = new Set<(event: TileEvent<TMeta, TData>) => void>()
  private readonly queue: string[] = []
  private readonly maxConcurrent: number
  private active = 0
  private disposed = false

  constructor(
    metas: TMeta[],
    private readonly loader: (meta: TMeta) => Promise<TData>,
    options: TileManagerOptions = {},
  ) {
    this.maxConcurrent = Math.max(1, options.maxConcurrent ?? 3)
    for (const meta of metas) {
      this.runtime.set(meta.id, { meta, state: 'idle', distanceM: Number.POSITIVE_INFINITY })
    }
  }

  /** Queue every tile within the radius, nearest first. Loaded tiles stay cached. */
  update(center: CenterLngLat, radiusMeters: number): void {
    if (this.disposed) return
    const candidates: TileRuntime<TMeta, TData>[] = []
    for (const tile of this.runtime.values()) {
      tile.distanceM = distanceToBounds(center, tile.meta.bounds)
      if (tile.distanceM <= radiusMeters && (tile.state === 'idle')) candidates.push(tile)
    }
    candidates.sort((a, b) => a.distanceM - b.distanceM)
    for (const tile of candidates) {
      if (!this.queue.includes(tile.meta.id)) this.queue.push(tile.meta.id)
    }
    this.pump()
  }

  private pump(): void {
    while (!this.disposed && this.active < this.maxConcurrent && this.queue.length > 0) {
      const id = this.queue.shift()
      if (!id) break
      const tile = this.runtime.get(id)
      if (!tile || tile.state !== 'idle') continue
      tile.state = 'loading'
      this.active += 1
      this.emit({ type: 'loading', tile })
      this.loader(tile.meta)
        .then((data) => {
          if (this.disposed) return
          tile.data = data
          tile.state = 'loaded'
          this.emit({ type: 'loaded', tile })
        })
        .catch((error: unknown) => {
          if (this.disposed) return
          tile.state = 'error'
          tile.error = error instanceof Error ? error.message : String(error)
          this.emit({ type: 'error', tile })
        })
        .finally(() => {
          this.active -= 1
          this.pump()
        })
    }
  }

  retry(id: string): void {
    const tile = this.runtime.get(id)
    if (!tile || tile.state !== 'error') return
    tile.state = 'idle'
    tile.error = undefined
    this.queue.push(id)
    this.pump()
  }

  get(id: string): TileRuntime<TMeta, TData> | undefined {
    return this.runtime.get(id)
  }

  getAll(): TileRuntime<TMeta, TData>[] {
    return [...this.runtime.values()]
  }

  get progress(): { loaded: number; loading: number; error: number; total: number } {
    let loaded = 0
    let loading = 0
    let error = 0
    for (const tile of this.runtime.values()) {
      if (tile.state === 'loaded') loaded += 1
      else if (tile.state === 'loading') loading += 1
      else if (tile.state === 'error') error += 1
    }
    return { loaded, loading, error, total: this.runtime.size }
  }

  onEvent(listener: (event: TileEvent<TMeta, TData>) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(event: TileEvent<TMeta, TData>): void {
    for (const listener of this.listeners) listener(event)
  }

  dispose(): void {
    this.disposed = true
    this.queue.length = 0
    this.listeners.clear()
    this.runtime.clear()
  }
}
