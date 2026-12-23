'use client'

import { getTwinEngine } from '@/lib/twin/runtime'
import { t } from '@/lib/i18n'
import { formatPercent } from '@/lib/format'
import { useWorkspaceStore } from '@/store/workspace'
import type { InspectorModel, Provenance } from '@/reconstruction/types/GeographicFeature'
import { CloseIcon, PinIcon } from '@/components/ui/icons'
import { ModuleSummary } from './ModuleSummary'

const KIND_LABELS: Record<InspectorModel['kind'], string> = {
  building: 'Bâtiment',
  road: 'Voirie',
  drainage: 'Drainage',
  facility: 'Équipement',
  flood: 'Inondation',
}

const PROVENANCE_STYLES: Record<Provenance, { label: string; className: string }> = {
  'osm-tag': { label: 'OSM', className: 'border-line bg-sunken text-ink-soft' },
  derived: { label: 'dérivé', className: 'border-transparent bg-accent-soft text-accent' },
  estimated: { label: 'estimé', className: 'border-transparent bg-warn-soft text-warn' },
  'model-output': { label: 'modèle', className: 'border-transparent bg-water-soft text-water' },
  synthetic: { label: 'synthétique', className: 'border-transparent bg-danger-soft text-danger' },
}

function ProvenanceBadge({ provenance }: { provenance: Provenance }) {
  const style = PROVENANCE_STYLES[provenance]
  return (
    <span className={`ml-1.5 inline-block rounded-sm border px-1 py-px align-middle text-[9.5px] font-medium uppercase tracking-wide ${style.className}`}>
      {style.label}
    </span>
  )
}

function InspectorContent({ model, onClose }: { model: InspectorModel; onClose: () => void }) {
  return (
    <>
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-panel px-3.5 py-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-sunken px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-soft">
          {KIND_LABELS[model.kind]}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('inspector.close')}
          title={t('inspector.close')}
          className="flex h-8 w-8 items-center justify-center rounded text-ink-faint hover:bg-sunken hover:text-ink"
        >
          <CloseIcon />
        </button>
      </div>

      <div className="border-b border-line px-3.5 py-3">
        <h2 className="text-[14px] font-semibold leading-snug text-ink">{model.title}</h2>
        {model.subtitle ? <p className="mt-0.5 text-[12px] text-ink-faint">{model.subtitle}</p> : null}
        {model.coordinates ? (
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-soft tabular">
              <PinIcon width={13} height={13} />
              {model.coordinates.lat.toFixed(5)}, {model.coordinates.lng.toFixed(5)}
            </span>
            <button
              type="button"
              onClick={() => {
                const ref = useWorkspaceStore.getState().selectedRef
                if (ref) getTwinEngine()?.focus(ref)
              }}
              className="h-7 rounded border border-line px-2 text-[11px] text-ink-soft hover:bg-sunken hover:text-ink"
            >
              Recentrer
            </button>
          </div>
        ) : null}
      </div>

      <div className="px-3.5 py-3">
        <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
          {t('inspector.fields')}
        </h3>
        <dl className="space-y-1.5">
          {model.fields.map((field) => (
            <div key={field.key} className="grid grid-cols-[112px_1fr] items-baseline gap-2 border-b border-line/60 pb-1.5 last:border-b-0">
              <dt className="text-[11px] leading-snug text-ink-faint">{field.key}</dt>
              <dd className="min-w-0 break-words text-[12px] leading-snug text-ink">
                {field.value}
                {field.provenance ? <ProvenanceBadge provenance={field.provenance} /> : null}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="space-y-2 border-t border-line px-3.5 py-3">
        {model.confidence !== null ? (
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px]">
              <span className="text-ink-faint">{t('inspector.confidence')}</span>
              <span className="font-medium text-ink tabular">{formatPercent(model.confidence)}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded bg-sunken" role="img" aria-label={`${t('inspector.confidence')}: ${formatPercent(model.confidence)}`}>
              <div
                className={`h-full ${model.confidence >= 0.6 ? 'bg-ok' : model.confidence >= 0.4 ? 'bg-warn' : 'bg-danger'}`}
                style={{ width: `${Math.round(model.confidence * 100)}%` }}
              />
            </div>
          </div>
        ) : null}
        <p className="text-[11px] text-ink-faint">
          {t('inspector.source')}: <span className="text-ink-soft">{model.sourceName ?? 'non renseignée'}</span>
        </p>
        <p className="text-[11px] text-ink-faint">
          {t('inspector.licence')}: <span className="text-ink-soft">{model.licence ?? 'non renseignée'}</span>
        </p>
      </div>

      {model.notes.length > 0 ? (
        <div className="border-t border-line px-3.5 py-3">
          <h3 className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
            {t('inspector.notes')}
          </h3>
          <ul className="space-y-1.5">
            {model.notes.map((note, index) => (
              <li key={index} className="flex gap-1.5 text-[11.5px] leading-relaxed text-ink-soft">
                <span aria-hidden="true" className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ink-faint" />
                {note}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  )
}

export function InspectorPanel({ className = '' }: { className?: string }) {
  const inspector = useWorkspaceStore((s) => s.inspector)
  const setSelection = useWorkspaceStore((s) => s.setSelection)

  const close = () => {
    getTwinEngine()?.select(null)
    setSelection(null, null)
  }

  return (
    <aside
      aria-label="Inspecteur et contexte"
      className={`scroll-thin min-h-0 overflow-y-auto border-line bg-panel ${className}`}
    >
      {inspector ? <InspectorContent model={inspector} onClose={close} /> : <ModuleSummary />}
    </aside>
  )
}
