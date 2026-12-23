'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { readSession } from '@/lib/auth/session'
import { parseManifest } from '@/lib/data/manifest'
import { useWorkspaceStore } from '@/store/workspace'
import { useState } from 'react'
import { InspectorPanel } from './InspectorPanel'
import { MapViewport } from './MapViewport'
import { Sidebar } from './Sidebar'
import { StatusBar } from './StatusBar'
import { TopBar } from './TopBar'

function DataPlaceholder() {
  const status = useWorkspaceStore((s) => s.dataStatus)
  const error = useWorkspaceStore((s) => s.manifestError)
  return (
    <div className="grid h-full min-h-[320px] place-items-center bg-sunken/50 p-8 text-center">
      {status === 'error' ? (
        <div role="alert" className="max-w-md rounded border border-danger/30 bg-danger-soft px-4 py-3 text-[12.5px] text-danger">
          <p className="font-medium">Impossible de charger le manifeste de données.</p>
          <p className="mt-1 opacity-80">{error}</p>
          <p className="mt-2 text-[11px] opacity-80">
            Générez les données avec <code className="font-mono">pnpm data:all</code> puis rechargez.
          </p>
        </div>
      ) : (
        <p className="rounded border border-line bg-panel px-3 py-2 text-[12px] text-ink-soft">
          Chargement du manifeste géospatial…
        </p>
      )}
    </div>
  )
}

export function Workspace() {
  const router = useRouter()
  const [authorized, setAuthorized] = useState(false)
  const manifest = useWorkspaceStore((s) => s.manifest)
  const setManifest = useWorkspaceStore((s) => s.setManifest)
  const setDataStatus = useWorkspaceStore((s) => s.setDataStatus)
  const setManifestError = useWorkspaceStore((s) => s.setManifestError)
  const sidebarOpen = useWorkspaceStore((s) => s.sidebarOpen)
  const inspectorOpen = useWorkspaceStore((s) => s.inspectorOpen)
  const setSidebarOpen = useWorkspaceStore((s) => s.setSidebarOpen)
  const setInspectorOpen = useWorkspaceStore((s) => s.setInspectorOpen)

  useEffect(() => {
    if (readSession()) {
      setAuthorized(true)
    } else {
      router.replace('/')
    }
  }, [router])

  useEffect(() => {
    let cancelled = false
    setDataStatus('loading')
    fetch('/data/manifest.json')
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json() as Promise<unknown>
      })
      .then((value) => parseManifest(value))
      .then((parsed) => {
        if (!cancelled) setManifest(parsed)
      })
      .catch((error: unknown) => {
        if (!cancelled) setManifestError(error instanceof Error ? error.message : String(error))
      })
    return () => {
      cancelled = true
    }
  }, [setDataStatus, setManifest, setManifestError])

  const closeDrawers = () => {
    setSidebarOpen(false)
    setInspectorOpen(false)
  }

  if (!authorized) {
    return (
      <div className="grid h-dvh place-items-center bg-canvas text-[12.5px] text-ink-soft">
        Redirection vers l’accès…
      </div>
    )
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas text-ink">
      <TopBar />
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <Sidebar
          className={`absolute inset-y-0 left-0 z-40 w-[252px] shrink-0 border-r bg-panel shadow-xl transition-transform duration-200 lg:static lg:z-auto lg:translate-x-0 lg:shadow-none ${
            sidebarOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        />
        <main className="relative min-h-0 min-w-0 flex-1">
          {manifest ? <MapViewport manifest={manifest} /> : <DataPlaceholder />}
        </main>
        <InspectorPanel
          className={`absolute inset-y-0 right-0 z-40 w-[360px] max-w-[92vw] border-l bg-panel shadow-xl transition-transform duration-200 xl:static xl:z-auto xl:w-[348px] xl:translate-x-0 xl:shadow-none ${
            inspectorOpen ? 'translate-x-0' : 'translate-x-full'
          }`}
        />
        {sidebarOpen ? (
          <button
            type="button"
            aria-label="Fermer la navigation"
            onClick={closeDrawers}
            className="absolute inset-0 z-30 bg-ink/25 lg:hidden"
          />
        ) : null}
        {inspectorOpen ? (
          <button
            type="button"
            aria-label="Fermer le panneau"
            onClick={closeDrawers}
            className="absolute inset-0 z-30 bg-ink/25 xl:hidden"
          />
        ) : null}
      </div>
      <StatusBar />
    </div>
  )
}
