import { describe, expect, it, vi } from 'vitest'
import { TileManager } from '@/reconstruction/tiles/TileManager'

const metas = [
  { id: 'near', bounds: [-17.389, 14.765, -17.388, 14.766] as [number, number, number, number] },
  { id: 'far', bounds: [-17.396, 14.759, -17.395, 14.76] as [number, number, number, number] },
]

describe('TileManager', () => {
  it('loads nearest tiles first with bounded concurrency', async () => {
    const order: string[] = []
    let active = 0
    let maxActive = 0
    const manager = new TileManager(metas, async (meta) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      order.push(meta.id)
      await new Promise((resolve) => setTimeout(resolve, 5))
      active -= 1
      return meta.id
    }, { maxConcurrent: 1 })

    manager.update({ lng: -17.3906, lat: 14.7645 }, 5000)
    await vi.waitFor(() => expect(manager.progress.loaded).toBe(2))
    expect(order).toEqual(['near', 'far'])
    expect(maxActive).toBe(1)
  })

  it('does not reload cached tiles on a later update', async () => {
    const loader = vi.fn(async (meta: { id: string }) => meta.id)
    const manager = new TileManager(metas, loader, { maxConcurrent: 2 })
    manager.update({ lng: -17.3906, lat: 14.7645 }, 5000)
    await vi.waitFor(() => expect(manager.progress.loaded).toBe(2))
    manager.update({ lng: -17.3906, lat: 14.7645 }, 5000)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('surfaces errors and allows an explicit retry', async () => {
    let attempts = 0
    const manager = new TileManager([metas[0]!], async (meta) => {
      attempts += 1
      if (attempts === 1) throw new Error('boom')
      return meta.id
    })
    manager.update({ lng: -17.3906, lat: 14.7645 }, 5000)
    await vi.waitFor(() => expect(manager.progress.error).toBe(1))
    const failed = manager.get('near')
    expect(failed?.error).toMatch(/boom/)
    manager.retry('near')
    await vi.waitFor(() => expect(manager.progress.loaded).toBe(1))
    expect(attempts).toBe(2)
  })

  it('ignores tiles outside the requested radius', async () => {
    const loader = vi.fn(async (meta: { id: string }) => meta.id)
    const manager = new TileManager(metas, loader)
    manager.update({ lng: -17.3906, lat: 14.7645 }, 50)
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(loader).not.toHaveBeenCalled()
    expect(manager.progress.loaded).toBe(0)
  })
})
