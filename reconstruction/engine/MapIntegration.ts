// MapLibre custom layer that draws the Three.js twin into MapLibre's WebGL
// context, using MapLibre's camera as the single source of truth.

import type {
  CustomLayerInterface,
  CustomRenderMethodInput,
  Map as MapLibreMap,
} from 'maplibre-gl'
import { Matrix4 } from 'three'
import type { CameraManager } from '@/reconstruction/engine/CameraManager'
import type { CoordinateSystem } from '@/reconstruction/engine/CoordinateSystem'
import { InteractionManager } from '@/reconstruction/engine/InteractionManager'
import { RenderManager, type RenderStats } from '@/reconstruction/engine/RenderManager'
import type { SceneManager } from '@/reconstruction/engine/SceneManager'
import type { RaycastManager } from '@/reconstruction/selection/RaycastManager'
import type { FeatureRef } from '@/reconstruction/types/GeographicFeature'

export const TWIN_LAYER_ID = 'twin-3d'

export interface MapIntegrationCallbacks {
  onSelect?: (ref: FeatureRef | null) => void
  onStats?: (stats: RenderStats) => void
  onError?: (message: string) => void
}

export class MapIntegration implements CustomLayerInterface {
  readonly id = TWIN_LAYER_ID
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const
  private renderManager: RenderManager | null = null
  private interaction: InteractionManager | null = null
  private map: MapLibreMap | null = null

  constructor(
    private readonly cs: CoordinateSystem,
    private readonly sceneManager: SceneManager,
    private readonly cameraManager: CameraManager,
    private readonly raycasts: RaycastManager,
    private readonly callbacks: MapIntegrationCallbacks = {},
  ) {}

  onAdd(map: MapLibreMap, gl: WebGL2RenderingContext): void {
    this.map = map
    this.renderManager = new RenderManager(map.getCanvas(), gl)
    this.interaction = new InteractionManager(map, this.cameraManager, this.raycasts, {
      onSelect: (ref) => this.callbacks.onSelect?.(ref),
    })
    this.interaction.enable()
    map.triggerRepaint()
  }

  onRemove(): void {
    this.interaction?.dispose()
    this.interaction = null
    this.renderManager?.dispose()
    this.renderManager = null
    this.map = null
  }

  render(_gl: WebGL2RenderingContext, options: CustomRenderMethodInput): void {
    if (!this.renderManager) return
    try {
      // mainMatrix projects spherical mercator coordinates [0..1] to clip
      // space. Compose it with the scene anchor in float64 on the CPU:
      // uploading a 0.45 mercator translation next to a 1e-8 scale as float32
      // destroys vertex precision at high zoom. Objects stay in local metres.
      const projection = new Matrix4().fromArray(options.defaultProjectionData.mainMatrix)
      projection.multiply(this.cs.sceneToMercatorMatrix())
      this.cameraManager.updateFromProjection(
        projection.elements,
        options.fov,
        options.nearZ,
        options.farZ,
      )
      const stats = this.renderManager.render(this.sceneManager.scene, this.cameraManager.camera)
      this.callbacks.onStats?.(stats)
    } catch (error) {
      this.callbacks.onError?.(error instanceof Error ? error.message : String(error))
    }
  }

  requestRepaint(): void {
    this.map?.triggerRepaint()
  }

  dispose(): void {
    this.onRemove()
  }
}
