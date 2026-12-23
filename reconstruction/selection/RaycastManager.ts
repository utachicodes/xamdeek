// Composable raycast providers: buildings first, then facilities, then lines.

import type { Raycaster } from 'three'
import type { FeatureRef } from '@/reconstruction/types/GeographicFeature'

export type PickProvider = (raycaster: Raycaster) => FeatureRef | null

export class RaycastManager {
  private readonly providers: PickProvider[] = []

  add(provider: PickProvider): () => void {
    this.providers.push(provider)
    return () => {
      const index = this.providers.indexOf(provider)
      if (index >= 0) this.providers.splice(index, 1)
    }
  }

  pick(raycaster: Raycaster): FeatureRef | null {
    for (const provider of this.providers) {
      const hit = provider(raycaster)
      if (hit) return hit
    }
    return null
  }

  clear(): void {
    this.providers.length = 0
  }
}
