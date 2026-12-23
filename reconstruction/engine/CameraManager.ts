// Camera bridged to MapLibre's projection matrix.
//
// MapLibre owns the camera. We copy its model-view-projection matrix into a
// Three.js PerspectiveCamera and keep matrixWorld at identity: geometry lives
// in mercator-aligned world coordinates (via the scene anchor).

import { Matrix4, PerspectiveCamera } from 'three'

export class CameraManager {
  readonly camera = new PerspectiveCamera()

  constructor() {
    this.camera.matrixAutoUpdate = false
    this.camera.matrixWorld.identity()
    this.camera.matrixWorldInverse.identity()
  }

  /** Copy MapLibre's projection matrix (mercator world -> clip space). */
  updateFromProjection(
    modelViewProjectionMatrix: ArrayLike<number>,
    fovRadians: number,
    nearZ: number,
    farZ: number,
  ): void {
    const matrix = new Matrix4().fromArray(modelViewProjectionMatrix)
    this.camera.projectionMatrix.copy(matrix)
    this.camera.projectionMatrixInverse.copy(matrix).invert()
    this.camera.fov = (fovRadians * 180) / Math.PI
    this.camera.near = nearZ
    this.camera.far = farZ
    // Do NOT call updateProjectionMatrix(): it would overwrite MapLibre's matrix.
  }}
