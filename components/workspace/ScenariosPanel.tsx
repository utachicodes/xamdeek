'use client'

// Scenario workspace: real scenarios, real exposure runs, real comparisons
// against the FastAPI backend. When the API is down, nothing is simulated:
// the panel says so and stops.

import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  api,
  type CompareResult,
  type EngineCapability,
  type Run,
  type Scenario,
} from '@/lib/api/client'
import { formatDate, formatMeters, formatNumber } from '@/lib/format'
import { useWorkspaceStore } from '@/store/workspace'
import { ApiNotice, errorMessage } from './ApiNotice'

const ENGINE_STATUS: Record<EngineCapability['status'], { label: string; dot: string; text: string }> = {
  available: { label: 'disponible', dot: 'bg-ok', text: 'text-ink' },
  unavailable: { label: 'indisponible', dot: 'bg-warn', text: 'text-warn' },
  'not-configured': { label: 'non configuré', dot: 'bg-ink-faint', text: 'text-ink-soft' },
}

const RUN_STATUS: Record<Run['status'], { label: string; className: string }> = {
  queued: { label: 'en attente', className: 'border-line bg-sunken text-ink-soft' },
  running: { label: 'en cours', className: 'border-accent/30 bg-accent-soft text-accent' },
  succeeded: { label: 'réussi', className: 'border-ok/30 bg-ok-soft text-ok' },
  failed: { label: 'échec', className: 'border-danger/30 bg-danger-soft text-danger' },
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-3.5 last:border-b-0">
      <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-faint">{title}</h3>
      <div className="space-y-2 text-[12.5px] leading-relaxed text-ink-soft">{children}</div>
    </section>
  )
}

function metric(run: Run, key: string): number | null {
  const value = run.outputs?.summary[key]
  return typeof value === 'number' ? value : null
}

function RunRow({ run }: { run: Run }) {
  const status = RUN_STATUS[run.status]
  const exposed = metric(run, 'exposedBuildings')
  const total = metric(run, 'totalBuildings')
  const floodedKm = metric(run, 'floodedRoadKm')
  const facilities = metric(run, 'affectedFacilities')
  const threshold = run.outputs?.thresholds.depthThresholdM ?? run.parameters.depth_threshold_m
  return (
    <li className="rounded border border-line px-2.5 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className={`rounded-sm border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${status.className}`}>
          {status.label}
        </span>
        <span className="font-mono text-[10.5px] text-ink-faint">{run.id}</span>
      </div>
      <p className="mt-1.5 text-[11.5px] text-ink-soft">
        Seuil {formatMeters(typeof threshold === 'number' ? threshold : null)} · {formatDate(run.created_at)}
      </p>
      {run.status === 'succeeded' ? (
        <dl className="mt-1 space-y-0.5 text-[11.5px]">
          <div className="flex justify-between gap-2">
            <dt className="text-ink-faint">Bâtiments exposés</dt>
            <dd className="font-medium text-ink">
              {formatNumber(exposed ?? 0)} / {formatNumber(total ?? 0)}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-ink-faint">Voirie inondée</dt>
            <dd className="font-medium text-ink">{formatNumber(floodedKm ?? 0)} km</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-ink-faint">Équipements touchés</dt>
            <dd className="font-medium text-ink">{formatNumber(facilities ?? 0)}</dd>
          </div>
          {run.outputs?.labels.some((label) => label.synthetic) ? (
            <p className="mt-1 rounded border border-danger/20 bg-danger-soft px-1.5 py-1 text-[10.5px] leading-snug text-danger">
              Entrée synthétique de démonstration: chiffres non décisionnels.
            </p>
          ) : null}
        </dl>
      ) : null}
      {run.error ? <p className="mt-1 text-[11px] text-danger">{run.error}</p> : null}
    </li>
  )
}

function CompareBlock({ result }: { result: CompareResult }) {
  const keys = ['exposedBuildings', 'floodedRoadKm', 'affectedFacilities']
  const metrics = result.deltas.metrics ?? {}
  return (
    <div className="rounded border border-line bg-sunken px-2.5 py-2 text-[11.5px]">
      <p className="font-medium text-ink">
        {result.comparable ? 'Comparaison des deux derniers runs réussis' : 'Comparaison non directe'}
      </p>
      {result.reason ? <p className="mt-0.5 text-warn">{result.reason}</p> : null}
      <dl className="mt-1 space-y-0.5">
        {keys.map((key) => {
          const entry = metrics[key]
          if (!entry) return null
          const sign = entry.delta > 0 ? '+' : ''
          return (
            <div key={key} className="flex justify-between gap-2">
              <dt className="text-ink-faint">{key}</dt>
              <dd className="font-mono text-ink">
                {entry.a} → {entry.b} ({sign}
                {entry.delta})
              </dd>
            </div>
          )
        })}
      </dl>
      {result.deltas.synthetic ? (
        <p className="mt-1 text-[10.5px] text-danger">Au moins un run repose sur une entrée synthétique.</p>
      ) : null}
    </div>
  )
}

export function ScenariosPanel() {
  const manifest = useWorkspaceStore((s) => s.manifest)
  const [engines, setEngines] = useState<EngineCapability[] | null>(null)
  const [scenarios, setScenarios] = useState<Scenario[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [runs, setRuns] = useState<Run[] | null>(null)
  const [name, setName] = useState('')
  const [threshold, setThreshold] = useState('0,2')
  const [busy, setBusy] = useState<string | null>(null)
  const [apiError, setApiError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [comparison, setComparison] = useState<CompareResult | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([api.engines(), api.scenarios()])
      .then(([engineResponse, scenarioList]) => {
        if (cancelled) return
        setEngines(engineResponse.engines)
        setScenarios(scenarioList)
        setSelectedId((current) => current ?? scenarioList[0]?.id ?? null)
      })
      .catch((error: unknown) => {
        if (!cancelled) setApiError(errorMessage(error))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const loadRuns = useCallback(async (scenarioId: string) => {
    const list = await api.runs(scenarioId)
    setRuns(list)
  }, [])

  useEffect(() => {
    if (!selectedId) {
      setRuns(null)
      setComparison(null)
      return
    }
    let cancelled = false
    loadRuns(selectedId)
      .then(() => {
        if (!cancelled) setComparison(null)
      })
      .catch((error: unknown) => {
        if (!cancelled) setApiError(errorMessage(error))
      })
    return () => {
      cancelled = true
    }
  }, [selectedId, loadRuns])

  const createScenario = async () => {
    const trimmed = name.trim()
    if (trimmed.length === 0) {
      setNotice('Saisissez un nom de scénario.')
      return
    }
    setBusy('create')
    setNotice(null)
    try {
      const created = await api.createScenario({
        name: trimmed,
        commune_id: manifest?.pilot?.id,
      })
      setScenarios((current) => [created, ...(current ?? [])])
      setSelectedId(created.id)
      setName('')
    } catch (error) {
      setNotice(errorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const launchRun = async () => {
    if (!selectedId) return
    const value = Number.parseFloat(threshold.replace(',', '.'))
    if (!Number.isFinite(value) || value < 0 || value > 10) {
      setNotice('Seuil attendu: un nombre entre 0 et 10 mètres.')
      return
    }
    setBusy('run')
    setNotice(null)
    try {
      await api.createExposureRun(selectedId, value)
      await loadRuns(selectedId)
    } catch (error) {
      setNotice(errorMessage(error))
      await loadRuns(selectedId).catch(() => undefined)
    } finally {
      setBusy(null)
    }
  }

  const compareLatest = async () => {
    const succeeded = (runs ?? []).filter((run) => run.status === 'succeeded')
    const latest = succeeded[0]
    const previous = succeeded[1]
    if (!latest || !previous) {
      setNotice('Deux runs réussis sont nécessaires pour comparer.')
      return
    }
    setBusy('compare')
    setNotice(null)
    try {
      setComparison(await api.compare(previous.id, latest.id))
    } catch (error) {
      setNotice(errorMessage(error))
    } finally {
      setBusy(null)
    }
  }

  const selected = scenarios?.find((scenario) => scenario.id === selectedId) ?? null
  const succeededCount = (runs ?? []).filter((run) => run.status === 'succeeded').length

  return (
    <>
      <Section title="Moteurs d’analyse (API)">
        {apiError ? <ApiNotice error={apiError} /> : null}
        {!apiError && engines === null ? <p>Interrogation de l’API…</p> : null}
        {engines ? (
          <ul className="space-y-1.5">
            {engines.map((engine) => {
              const status = ENGINE_STATUS[engine.status]
              return (
                <li key={engine.id} className="rounded border border-line px-2.5 py-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${status.dot}`} />
                      {engine.id}
                    </span>
                    <span className={`text-[10.5px] uppercase tracking-wide ${status.text}`}>{status.label}</span>
                  </div>
                  {engine.description ? <p className="mt-0.5 text-[11px]">{engine.description}</p> : null}
                  {engine.requires ? (
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[10.5px] text-ink-faint">
                      {engine.requires.map((requirement) => (
                        <li key={requirement}>{requirement}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              )
            })}
          </ul>
        ) : null}
      </Section>

      <Section title="Scénarios enregistrés">
        <div className="flex gap-1.5">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nom du scénario"
            aria-label="Nom du scénario"
            className="h-8 min-w-0 flex-1 rounded border border-line bg-canvas px-2 text-[12px] text-ink outline-none placeholder:text-ink-faint focus:border-accent"
          />
          <button
            type="button"
            onClick={createScenario}
            disabled={busy !== null}
            className="h-8 shrink-0 rounded bg-accent px-2.5 text-[12px] font-medium text-white disabled:opacity-50"
          >
            {busy === 'create' ? 'Création…' : 'Créer'}
          </button>
        </div>
        {scenarios && scenarios.length === 0 ? <p>Aucun scénario enregistré.</p> : null}
        {scenarios && scenarios.length > 0 ? (
          <ul className="space-y-1">
            {scenarios.map((scenario) => (
              <li key={scenario.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(scenario.id)}
                  aria-pressed={scenario.id === selectedId}
                  className={`flex w-full items-center justify-between gap-2 rounded border px-2.5 py-1.5 text-left text-[12px] ${
                    scenario.id === selectedId
                      ? 'border-accent/40 bg-accent-soft font-medium text-accent'
                      : 'border-line hover:bg-sunken'
                  }`}
                >
                  <span className="truncate">{scenario.name}</span>
                  <span className="shrink-0 font-mono text-[10px] text-ink-faint">{scenario.id}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </Section>

      {selected ? (
        <Section title={`Exécutions · ${selected.name}`}>
          <div className="flex items-end gap-1.5">
            <label className="min-w-0 flex-1 text-[11px] text-ink-faint">
              Seuil de profondeur (m)
              <input
                value={threshold}
                onChange={(event) => setThreshold(event.target.value)}
                inputMode="decimal"
                className="mt-0.5 h-8 w-full rounded border border-line bg-canvas px-2 text-[12px] text-ink outline-none focus:border-accent"
              />
            </label>
            <button
              type="button"
              onClick={launchRun}
              disabled={busy !== null}
              className="h-8 rounded border border-accent bg-accent px-2.5 text-[12px] font-medium text-white disabled:opacity-50"
            >
              {busy === 'run' ? 'Exécution…' : 'Lancer l’exposition'}
            </button>
          </div>
          <p className="text-[10.5px] text-ink-faint">
            Analyse d’exposition uniquement: aucun moteur hydrologique n’est exécuté. Les interventions
            (canal, bassin, pompe) exigent LISFLOOD-FP et sont refusées par l’API.
          </p>

          {runs === null ? <p>Chargement des runs…</p> : null}
          {runs && runs.length === 0 ? <p>Aucune exécution enregistrée.</p> : null}
          {runs && runs.length > 0 ? (
            <ul className="space-y-1.5">
              {runs.map((run) => (
                <RunRow key={run.id} run={run} />
              ))}
            </ul>
          ) : null}

          {succeededCount >= 2 ? (
            <button
              type="button"
              onClick={compareLatest}
              disabled={busy !== null}
              className="h-8 w-full rounded border border-line bg-panel text-[12px] font-medium text-ink hover:bg-sunken disabled:opacity-50"
            >
              {busy === 'compare' ? 'Comparaison…' : 'Comparer les deux derniers runs réussis'}
            </button>
          ) : null}
          {comparison ? <CompareBlock result={comparison} /> : null}
        </Section>
      ) : null}

      {notice ? (
        <Section title="Message">
          <p className="rounded border border-warn/20 bg-warn-soft px-2.5 py-2 text-[11.5px] text-warn">{notice}</p>
        </Section>
      ) : null}
    </>
  )
}
