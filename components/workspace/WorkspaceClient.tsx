'use client'

import dynamic from 'next/dynamic'

const Workspace = dynamic(() => import('./Workspace').then((module) => module.Workspace), {
  ssr: false,
  loading: () => (
    <div className="grid h-dvh place-items-center bg-canvas text-ink-soft">
      <p className="text-[13px]">Chargement de l’espace de travail…</p>
    </div>
  ),
})

export function WorkspaceClient() {
  return <Workspace />
}
