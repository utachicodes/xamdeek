'use client'

// Walking accessibility from the current map centre, computed by the API
// (Dijkstra over the OSM road graph). Transit is shown as unavailable with
// its requirements instead of a fake travel time.

import { useState } from 'react'
import type { ReactNode } from 'react'
import { api, type AccessResult } from '@/lib/api/client'
import { formatNumber } from '@/lib/format'
import { useWorkspaceStore } from '@/store/workspace'
import { ApiNotice, errorMessage } from './ApiNotice'

const BUDGETS = [15, 30, 45] as const

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-3.5 last:border-b-0">
      <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-faint">{title}</h3>
      <div className="space-y-2 text-[12.5px] leading-relaxed text-ink-soft">{children}</div>
    </section>
  )
}

export function MobilityPanel() {
  const center = useWorkspaceStore((s) => s.camera.center)
  const [minutes, setMinutes] = useState<number>(15)
  const [result, setResult] = useState<AccessResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [apiError, setApiError] = useState<string | null>(null)
  const [lon, lat] = center

  const compute = async () => {
    setBusy(true)
    setApiError(null)
    try {
      setResult(await api.walkAccess(lon, lat, minutes))
    } catch (error) {
      setResult(null)
      setApiError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Section title="Accessibilité piétonne (API)">
        <p className="rounded border border-line bg-sunken px-2.5 py-2 text-[11.5px]">
          Origine = centre de la carte:{' '}
          <span className="font-mono text-ink">
            {lat.toFixed(5)}, {lon.toFixed(5)}
          </span>
        </p>
        <div className="flex items-center gap-1.5">
          <div role="group" aria-label="Budget de temps" className="flex rounded border border-line p-0.5">
            {BUDGETS.map((budget) => (
              <button
                key={budget}
                type="button"
                aria-pressed={minutes === budget}
                onClick={() => setMinutes(budget)}
                className={`h-7 rounded-sm px-2 text-[11.5px] font-medium ${
                  minutes === budget ? 'bg-ink text-white' : 'text-ink-soft hover:bg-sunken'
                }`}
              >
                {budget} min
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={compute}
            disabled={busy}
            className="h-8 flex-1 rounded bg-accent px-2.5 text-[12px] font-medium text-white disabled:opacity-50"
          >
            {busy ? 'Calcul…' : 'Calculer'}
          </button>
        </div>
        <p className="text-[10.5px] text-ink-faint">
          Vitesse de marche supposée 5 km/h, réseau OSM, sans pente ni feux. Distance réseau, pas un temps observé.
        </p>
        <div className="rounded border border-warn/20 bg-warn-soft px-2.5 py-2 text-[11px] leading-snug text-warn">
          <span className="font-medium">Transport en commun: indisponible.</span> Un flux GTFS officiel et le moteur
          r5py sont nécessaires. Aucun temps de trajet n’est affiché sans eux.
        </div>
        {apiError ? <ApiNotice error={apiError} /> : null}
      </Section>

      {result ? (
        <Section title={`Résultat · ${result.minutes} min`}>
          {result.snapped ? (
            <p className="text-[11.5px]">
              Point d’accroche réseau à <span className="font-medium text-ink">{result.snapped.distance_m} m</span> de
              l’origine.
            </p>
          ) : null}
          <dl className="space-y-1 text-[12px]">
            <div className="flex justify-between gap-2">
              <dt className="text-ink-faint">Réseau atteignable</dt>
              <dd className="font-medium text-ink">{formatNumber(result.reachable.networkKm)} km</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-faint">Nœuds atteints</dt>
              <dd className="font-medium text-ink">{formatNumber(result.reachable.nodes)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-ink-faint">Population desservie</dt>
              <dd className="text-ink-soft">non calculable (pas de données de population)</dd>
            </div>
          </dl>

          <div>
            <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-ink-faint">
              Équipements accessibles ({result.facilities.length})
            </p>
            {result.facilities.length === 0 ? (
              <p className="text-[11.5px]">Aucun équipement cartographié dans ce budget.</p>
            ) : (
              <ul className="space-y-0.5 text-[11.5px]">
                {result.facilities.slice(0, 20).map((facility) => (
                  <li key={facility.id} className="flex justify-between gap-2 border-b border-line/60 pb-0.5">
                    <span className="min-w-0 truncate text-ink">
                      {facility.name ?? facility.id}{' '}
                      <span className="text-ink-faint">· {facility.category}</span>
                    </span>
                    <span className="shrink-0 font-mono text-ink-soft">{facility.travel_minutes} min</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <details className="text-[11px] text-ink-faint">
            <summary className="cursor-pointer">Limites et sources</summary>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {result.caveats.map((caveat) => (
                <li key={caveat}>{caveat}</li>
              ))}
              {result.sources.map((source) => (
                <li key={source}>Source: {source}</li>
              ))}
            </ul>
          </details>
        </Section>
      ) : null}
    </>
  )
}
