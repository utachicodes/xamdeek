// Three.js renderer sharing MapLibre's WebGL2 context.
// Never clears the map's colour buffer; only the depth buffer.

import { ACESFilmicToneMapping, SRGBColorSpace, WebGLRenderer, type Camera, type Scene } from 'three'

export interface RenderStats {
  fps: number
  frameMs: number
  drawCalls: number
  triangles: number
  geometries: number
  programs: number
  textures: number
}

export class RenderManager {
  readonly renderer: WebGLRenderer
  private readonly frameTimes: number[] = []
  private readonly intervals: number[] = []
  private lastRenderAt: number | null = null
  private lastStats: RenderStats = {
    fps: 0,
    frameMs: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    programs: 0,
    textures: 0,
  }

  constructor(
    private readonly canvas: HTMLCanvasElement,
    context: WebGL2RenderingContext,
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      context,
      antialias: true,
      alpha: false,
    })
    this.renderer.autoClear = false
    this.renderer.setPixelRatio(1)
    this.renderer.getContext().clearDepth(0) // MapLibre's depth range is reversed.
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.shadowMap.enabled = false
  }

  resize(): void {
    const width = this.canvas.width
    const height = this.canvas.height
    this.renderer.setViewport(0, 0, width, height)
    this.renderer.setScissor(0, 0, width, height)
    this.renderer.setScissorTest(false)
  }

  render(scene: Scene, camera: Camera): RenderStats {
    const now = performance.now()
    if (this.lastRenderAt !== null) {
      this.intervals.push(now - this.lastRenderAt)
      if (this.intervals.length > 45) this.intervals.shift()
    }
    this.lastRenderAt = now
    this.resize()
    this.renderer.resetState()
    // MapLibre leaves the depth mask disabled after drawing its raster layers;
    // gl.clear(DEPTH) is a no-op in that state. Enable writes, clear to the far
    // value of MapLibre's reversed depth range, then draw with GreaterEqual.
    const gl = this.renderer.getContext()
    gl.depthMask(true)
    gl.clearDepth(0)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    this.renderer.render(scene, camera)
    const frameMs = performance.now() - now
    this.frameTimes.push(frameMs)
    if (this.frameTimes.length > 45) this.frameTimes.shift()
    const averageFrameMs = this.frameTimes.reduce((sum, value) => sum + value, 0) / this.frameTimes.length
    const averageInterval =
      this.intervals.length > 0
        ? this.intervals.reduce((sum, value) => sum + value, 0) / this.intervals.length
        : 0
    const info = this.renderer.info
    this.lastStats = {
      fps: averageInterval > 0 ? Math.round(1000 / averageInterval) : 0,
      frameMs: Math.round(averageFrameMs * 10) / 10,
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      programs: info.programs?.length ?? 0,
      textures: info.memory.textures,
    }
    return this.lastStats
  }

  getStats(): RenderStats {
    return { ...this.lastStats }
  }

  dispose(): void {
    this.renderer.dispose()
  }
}
