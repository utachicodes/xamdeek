'use client'

// Citizen reporting: posts to the real API and lists what is actually stored.
// The location is the current map centre, shown explicitly before sending.

import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  api,
  type CitizenReport,
  type DepthClass,
  type NewReport,
  type ReportCategory,
} from '@/lib/api/client'
import { formatDate } from '@/lib/format'
import { useWorkspaceStore } from '@/store/workspace'
import { ApiNotice, errorMessage } from './ApiNotice'

const CATEGORIES: { value: ReportCategory; label: string }[] = [
  { value: 'flood', label: 'Inondation' },
  { value: 'waste', label: 'Déchets' },
  { value: 'water', label: 'Eau' },
  { value: 'lighting', label: 'Éclairage' },
  { value: 'other', label: 'Autre' },
]

const DEPTHS: { value: DepthClass; label: string }[] = [
  { value: 'none', label: 'Aucune' },
  { value: 'low', label: 'Faible (< 30 cm)' },
  { value: 'medium', label: 'Moyenne (30–80 cm)' },
  { value: 'high', label: 'Forte (> 80 cm)' },
]

const STATUS_LABELS: Record<CitizenReport['status'], string> = {
  received: 'reçu – non vérifié',
  verified: 'vérifié',
  rejected: 'rejeté',
}

const CATEGORY_LABELS: Record<ReportCategory, string> = {
  flood: 'Inondation',
  waste: 'Déchets',
  water: 'Eau',
  lighting: 'Éclairage',
  other: 'Autre',
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-3.5 last:border-b-0">
      <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-faint">{title}</h3>
      <div className="space-y-2 text-[12.5px] leading-relaxed text-ink-soft">{children}</div>
    </section>
  )
}

const fieldClass =
  'w-full rounded border border-line bg-canvas px-2 text-[12px] text-ink outline-none focus:border-accent'

export function ReportsPanel() {
  const center = useWorkspaceStore((s) => s.camera.center)
  const [category, setCategory] = useState<ReportCategory>('flood')
  const [depth, setDepth] = useState<DepthClass>('none')
  const [description, setDescription] = useState('')
  const [reports, setReports] = useState<CitizenReport[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [lon, lat] = center

  const loadReports = useCallback(async () => {
    const page = await api.reports(8)
    setReports(page.items)
  }, [])

  useEffect(() => {
    let cancelled = false
    loadReports().catch((error: unknown) => {
      if (!cancelled) setApiError(errorMessage(error))
    })
    return () => {
      cancelled = true
    }
  }, [loadReports])

  const submit = async () => {
    const trimmed = description.trim()
    if (trimmed.length === 0) {
      setNotice('Décrivez le problème observé.')
      return
    }
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
      setNotice('Position cartographique invalide.')
      return
    }
    const payload: NewReport = { category, lon, lat, description: trimmed }
    if (category === 'flood') payload.depth_class = depth
    setBusy(true)
    setNotice(null)
    try {
      const created = await api.createReport(payload)
      setNotice(`Signalement ${created.id} enregistré (statut: reçu, non vérifié).`)
      setDescription('')
      await loadReports()
    } catch (error) {
      setNotice(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Section title="Nouveau signalement">
        {apiError ? <ApiNotice error={apiError} /> : null}
        <p className="rounded border border-line bg-sunken px-2.5 py-2 text-[11.5px]">
          Position du signalement = centre de la carte:{' '}
          <span className="font-mono text-ink">
            {lat.toFixed(5)}, {lon.toFixed(5)}
          </span>{' '}
          <span className="text-ink-faint">(EPSG:4326)</span>
        </p>
        <label className="block text-[11px] text-ink-faint">
          Catégorie
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as ReportCategory)}
            className={`${fieldClass} mt-0.5 h-8`}
          >
            {CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        {category === 'flood' ? (
          <label className="block text-[11px] text-ink-faint">
            Profondeur observée
            <select
              value={depth}
              onChange={(event) => setDepth(event.target.value as DepthClass)}
              className={`${fieldClass} mt-0.5 h-8`}
            >
              {DEPTHS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="block text-[11px] text-ink-faint">
          Description
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            maxLength={2000}
            placeholder="Ce que vous avez observé, quand, et où précisément…"
            className={`${fieldClass} mt-0.5 resize-none py-1.5`}
          />
        </label>
        <button
          type="button"
          onClick={submit}
          disabled={busy}
          className="h-8 w-full rounded bg-accent text-[12px] font-medium text-white disabled:opacity-50"
        >
          {busy ? 'Envoi…' : 'Envoyer le signalement'}
        </button>
        <p className="text-[10.5px] text-ink-faint">
          Canal: web. Les canaux SMS et USSD sont prévus dans le schéma mais pas encore opérationnels.
        </p>
        {notice ? (
          <p className="rounded border border-warn/20 bg-warn-soft px-2.5 py-2 text-[11.5px] text-warn">{notice}</p>
        ) : null}
      </Section>

      <Section title="Signalements récents">
        {reports === null ? <p>Chargement…</p> : null}
        {reports && reports.length === 0 ? <p>Aucun signalement enregistré.</p> : null}
        {reports && reports.length > 0 ? (
          <ul className="space-y-1.5">
            {reports.map((report) => (
              <li key={report.id} className="rounded border border-line px-2.5 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-medium text-ink">{CATEGORY_LABELS[report.category]}</span>
                  <span className="text-[10px] uppercase tracking-wide text-ink-faint">
                    {STATUS_LABELS[report.status]}
                  </span>
                </div>
                <p className="mt-0.5 line-clamp-2 text-[11.5px]">{report.description}</p>
                <p className="mt-0.5 font-mono text-[10px] text-ink-faint">
                  {report.lat.toFixed(4)}, {report.lon.toFixed(4)} · {formatDate(report.created_at)} ·{' '}
                  {report.inside_pilot ? 'zone pilote' : 'hors zone pilote'}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
      </Section>
    </>
  )
}
