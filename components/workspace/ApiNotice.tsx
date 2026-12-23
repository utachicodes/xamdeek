'use client'

// Shared inline state for panels that talk to the geospatial API.

export function ApiNotice({ error }: { error: string }) {
  return (
    <div role="alert" className="rounded border border-danger/30 bg-danger-soft px-2.5 py-2 text-[11.5px] leading-relaxed text-danger">
      <p className="font-medium">{error}</p>
      <p className="mt-1 opacity-80">
        Démarrez le service avec <code className="font-mono">pnpm backend:dev</code> (port 8000), puis réessayez.
      </p>
    </div>
  )
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
