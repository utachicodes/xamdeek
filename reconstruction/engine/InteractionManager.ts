// Pointer interaction for the 3D twin: click -> raycast -> selection callback.
// Hover picking is intentionally not done in 3D (full-tile raycasts are too
// expensive per mousemove); the 2D map provides hover feedback.

import { Raycaster, Vector2 } from 'three'
import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl'
import type { CameraManager } from '@/reconstruction/engine/CameraManager'
import type { RaycastManager } from '@/reconstruction/selection/RaycastManager'
import type { FeatureRef } from '@/reconstruction/types/GeographicFeature'

export interface InteractionCallbacks {
  onSelect: (ref: FeatureRef | null) => void
}

export class InteractionManager {
  private enabled = false
  private readonly raycaster = new Raycaster()
  private readonly ndc = new Vector2()
  private readonly onClick = (event: MapMouseEvent) => {
    if (!this.enabled) return
    const canvas = this.map.getCanvas()
    const width = canvas.clientWidth || 1
    const height = canvas.clientHeight || 1
    this.ndc.set((event.point.x / width) * 2 - 1, -(event.point.y / height) * 2 + 1)
    this.raycaster.setFromCamera(this.ndc, this.camera.camera)
    this.callbacks.onSelect(this.raycasts.pick(this.raycaster))
  }

  constructor(
    private readonly map: MapLibreMap,
    private readonly camera: CameraManager,
    private readonly raycasts: RaycastManager,
    private readonly callbacks: InteractionCallbacks,
  ) {}

  enable(): void {
    if (this.enabled) return
    this.enabled = true
    this.map.on('click', this.onClick)
  }

  disable(): void {
    if (!this.enabled) return
    this.enabled = false
    this.map.off('click', this.onClick)
  }

  dispose(): void {
    this.disable()
  }
}
