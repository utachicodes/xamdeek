'use client'

import { t } from '@/lib/i18n'
import { useWorkspaceStore } from '@/store/workspace'
import type { TwinLayer } from '@/reconstruction/engine/TwinEngine'
import { CloseIcon } from '@/components/ui/icons'

const LAYER_ITEMS: { id: TwinLayer; label: Parameters<typeof t>[0]; note?: string }[] = [
  { id: 'terrain', label: 'layers.terrain' },
  { id: 'buildings', label: 'layers.buildings' },
  { id: 'roads', label: 'layers.roads' },
  { id: 'drainage', label: 'layers.drainage' },
  { id: 'facilities', label: 'layers.facilities' },
  { id: 'flood', label: 'layers.flood', note: 'Démonstration synthétique uniquement.' },
]

export function LayersPanel() {
  const layers = useWorkspaceStore((s) => s.layers)
  const toggleLayer = useWorkspaceStore((s) => s.toggleLayer)
  const exaggeration = useWorkspaceStore((s) => s.exaggeration)
  const setExaggeration = useWorkspaceStore((s) => s.setExaggeration)
  const setOpen = useWorkspaceStore((s) => s.setLayersPanelOpen)
  const manifest = useWorkspaceStore((s) => s.manifest)
  const floodAvailable = Boolean(manifest?.layers.floodSample)

  return (
    <div
      role="dialog"
      aria-label={t('layers.title')}
      className="pointer-events-auto w-72 rounded border border-line bg-panel shadow-lg"
    >
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <h2 className="text-[13px] font-semibold tracking-wide uppercase text-ink-soft">{t('layers.title')}</h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label={t('layers.close')}
          className="flex h-8 w-8 items-center justify-center rounded text-ink-faint hover:bg-sunken hover:text-ink"
        >
          <CloseIcon />
        </button>
      </div>
      <ul className="py-1">
        {LAYER_ITEMS.map((item) => {
          const disabled = item.id === 'flood' && !floodAvailable
          return (
            <li key={item.id}>
              <label
                className={`flex items-start gap-2.5 px-3 py-2 text-[13px] ${disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer hover:bg-sunken'}`}
              >
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-[var(--color-accent)]"
                  checked={layers[item.id]}
                  disabled={disabled}
                  onChange={() => toggleLayer(item.id)}
                />
                <span>
                  <span className="block text-ink">{t(item.label)}</span>
                  {item.note ? <span className="mt-0.5 block text-[11px] text-ink-faint">{item.note}</span> : null}
                  {disabled ? (
                    <span className="mt-0.5 block text-[11px] text-ink-faint">{t('module.flood.noSample')}</span>
                  ) : null}
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      <div className="border-t border-line px-3 py-2.5">
        <label htmlFor="exaggeration" className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ink-faint">
          {t('layers.exaggeration')}
        </label>
        <select
          id="exaggeration"
          value={exaggeration}
          onChange={(event) => setExaggeration(Number(event.target.value))}
          className="h-8 w-full rounded border border-line bg-canvas px-2 text-[13px] text-ink"
        >
          <option value={1}>1× (altitude réelle)</option>
          <option value={1.5}>1,5×</option>
          <option value={2}>2× (visualisation)</option>
          <option value={3}>3× (visualisation)</option>
        </select>
        <p className="mt-1.5 text-[11px] leading-snug text-ink-faint">
          L’exagération ne modifie ni les hauteurs de bâtiments ni les calculs; elle n’affecte que l’affichage vertical.
        </p>
      </div>
    </div>
  )
}
