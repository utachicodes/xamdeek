'use client'

import { getMap } from '@/lib/map/mapRuntime'
import { DEFAULT_2D_VIEW, DEFAULT_VIEW } from '@/lib/map/defaults'
import { useWorkspaceStore } from '@/store/workspace'
import { t } from '@/lib/i18n'
import { IconButton } from '@/components/ui/IconButton'
import {
  FullscreenIcon,
  LayersIcon,
  MinusIcon,
  PlusIcon,
  ResetIcon,
  RotateIcon,
  TiltIcon,
} from '@/components/ui/icons'
import { LayersPanel } from './LayersPanel'

function fullscreen(): void {
  if (typeof document === 'undefined') return
  if (document.fullscreenElement) void document.exitFullscreen()
  else void document.documentElement.requestFullscreen?.()
}

export function MapControls({ showCamera = true }: { showCamera?: boolean }) {
  const viewMode = useWorkspaceStore((s) => s.viewMode)
  const layersPanelOpen = useWorkspaceStore((s) => s.layersPanelOpen)
  const setLayersPanelOpen = useWorkspaceStore((s) => s.setLayersPanelOpen)
  const manifest = useWorkspaceStore((s) => s.manifest)

  const map = () => getMap()
  const zoomBy = (delta: number) => {
    const m = map()
    if (m) m.easeTo({ zoom: m.getZoom() + delta, duration: 200 })
  }
  const tiltBy = (delta: number) => {
    const m = map()
    if (!m) return
    m.easeTo({ pitch: Math.max(0, Math.min(75, m.getPitch() + delta)), duration: 200 })
  }
  const rotateBy = (delta: number) => {
    const m = map()
    if (m) m.easeTo({ bearing: m.getBearing() + delta, duration: 200 })
  }
  const reset = () => {
    const m = map()
    const center = manifest?.pilot?.center
    if (!m || !center) return
    const view = viewMode === '3d' ? DEFAULT_VIEW : DEFAULT_2D_VIEW
    m.flyTo({
      center,
      zoom: view.zoom,
      pitch: view.pitch,
      bearing: view.bearing,
      duration: 700,
      essential: true,
    })
  }

  return (
    <div className="pointer-events-none absolute right-3 bottom-3 z-20 flex flex-col items-end gap-2">
      {layersPanelOpen ? <LayersPanel /> : null}
      {showCamera ? (
      <div className="pointer-events-auto flex flex-col overflow-hidden rounded border border-line bg-panel/95 shadow-sm backdrop-blur-[2px]">
        <button
          type="button"
          onClick={() => zoomBy(1)}
          aria-label={t('controls.zoomIn')}
          title={t('controls.zoomIn')}
          className="flex h-10 w-10 items-center justify-center border-b border-line text-ink-soft hover:bg-sunken hover:text-ink"
        >
          <PlusIcon />
        </button>
        <button
          type="button"
          onClick={() => zoomBy(-1)}
          aria-label={t('controls.zoomOut')}
          title={t('controls.zoomOut')}
          className="flex h-10 w-10 items-center justify-center border-b border-line text-ink-soft hover:bg-sunken hover:text-ink"
        >
          <MinusIcon />
        </button>
        <button
          type="button"
          onClick={() => tiltBy(12)}
          aria-label={t('controls.tiltUp')}
          title={t('controls.tiltUp')}
          className="flex h-10 w-10 items-center justify-center border-b border-line text-ink-soft hover:bg-sunken hover:text-ink"
        >
          <TiltIcon />
        </button>
        <button
          type="button"
          onClick={() => tiltBy(-12)}
          aria-label={t('controls.tiltDown')}
          title={t('controls.tiltDown')}
          className="flex h-10 w-10 items-center justify-center border-b border-line text-ink-soft hover:bg-sunken hover:text-ink"
        >
          <TiltIcon className="rotate-180" />
        </button>
        <button
          type="button"
          onClick={() => rotateBy(-30)}
          aria-label={t('controls.rotateLeft')}
          title={t('controls.rotateLeft')}
          className="flex h-10 w-10 items-center justify-center border-b border-line text-ink-soft hover:bg-sunken hover:text-ink"
        >
          <RotateIcon />
        </button>
        <button
          type="button"
          onClick={() => rotateBy(30)}
          aria-label={t('controls.rotateRight')}
          title={t('controls.rotateRight')}
          className="flex h-10 w-10 items-center justify-center border-b border-line text-ink-soft hover:bg-sunken hover:text-ink"
        >
          <RotateIcon className="-scale-x-100" />
        </button>
        <button
          type="button"
          onClick={reset}
          aria-label={t('controls.reset')}
          title={t('controls.reset')}
          className="flex h-10 w-10 items-center justify-center text-ink-soft hover:bg-sunken hover:text-ink"
        >
          <ResetIcon />
        </button>
      </div>
      ) : null}
      <div className="pointer-events-auto flex gap-2">
        <IconButton
          label={t('layers.title')}
          active={layersPanelOpen}
          onClick={() => setLayersPanelOpen(!layersPanelOpen)}
        >
          <LayersIcon />
        </IconButton>
        <IconButton label={t('controls.fullscreen')} onClick={fullscreen}>
          <FullscreenIcon />
        </IconButton>
      </div>
    </div>
  )
}
