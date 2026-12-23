'use client'

import { t } from '@/lib/i18n'
import { formatNumber, metersPerPixel } from '@/lib/format'
import { toUtm } from '@/lib/geo/utm'
import { useWorkspaceStore } from '@/store/workspace'

export function StatusBar() {
  const cursor = useWorkspaceStore((s) => s.cursor)
  const camera = useWorkspaceStore((s) => s.camera)
  const progress = useWorkspaceStore((s) => s.progress)
  const renderStats = useWorkspaceStore((s) => s.renderStats)
  const viewMode = useWorkspaceStore((s) => s.viewMode)

  const lng = cursor?.lng ?? camera.center[0]
  const lat = cursor?.lat ?? camera.center[1]
  const utm = toUtm(lng, lat, { zone: 28, northern: true })
  const mpp = metersPerPixel(camera.zoom, lat)

  const loaded = progress?.buildings.loaded ?? 0
  const total = progress?.buildings.total ?? 0
  const loading = total > 0 && loaded < total

  const latLabel = `${Math.abs(lat).toFixed(5)}° ${lat >= 0 ? 'N' : 'S'}`
  const lngLabel = `${Math.abs(lng).toFixed(5)}° ${lng >= 0 ? 'E' : 'O'}`

  return (
    <footer className="flex h-[30px] shrink-0 items-center gap-4 overflow-hidden border-t border-line bg-panel px-3 text-[10.5px] text-ink-faint">
      <span className="shrink-0 font-mono tabular text-ink-soft">
        {latLabel} · {lngLabel}
      </span>
      <span className="hidden shrink-0 font-mono tabular sm:inline">
        UTM 28N · E {formatNumber(Math.round(utm.easting))} · N {formatNumber(Math.round(utm.northing))}
      </span>
      <span className="hidden truncate lg:inline">{t('status.projection')}</span>

      <span className="ml-auto flex shrink-0 items-center gap-3">
        <span className="hidden sm:inline">Zoom {camera.zoom.toFixed(1)}</span>
        <span className="hidden md:inline">≈ {mpp.toFixed(1).replace('.', ',')} m/px</span>
        <span className="hidden md:inline">
          {t('status.pitch')} {Math.round(camera.pitch)}°
        </span>
        {viewMode === '3d' && renderStats ? (
          <span className="hidden font-mono tabular xl:inline">
            {renderStats.fps} {t('status.fps')} · {renderStats.drawCalls} {t('status.drawCalls')} ·{' '}
            {formatNumber(renderStats.triangles)} tri.
          </span>
        ) : null}
        <span className={`inline-flex items-center gap-1.5 ${loading ? 'text-warn' : 'text-ok'}`}>
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />
          {loading ? `${t('status.loading')} ${loaded}/${total}` : t('status.ready')}
        </span>
      </span>
    </footer>
  )
}
