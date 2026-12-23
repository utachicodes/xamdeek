'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { parseManifest } from '@/lib/data/manifest'
import type { TwinManifest } from '@/lib/data/types'
import { bboxSizeKm, formatNumber } from '@/lib/format'
import {
  DEMO_CREDENTIALS,
  demoSession,
  readSession,
  saveSession,
  clearSession,
  type Session,
} from '@/lib/auth/session'
import { FloodIcon, MobilityIcon, ServicesIcon } from '@/components/ui/icons'

const FEATURES = [
  { Icon: FloodIcon, title: 'Inondation', body: 'Profondeurs sur terrain réel, bâtiments exposés, entrées synthétiques étiquetées.' },
  { Icon: MobilityIcon, title: 'Mobilité', body: 'Accessibilité piétonne par plus court chemin, vitesse supposée documentée.' },
  { Icon: ServicesIcon, title: 'Services', body: 'Équipements géolocalisés et provenance de chaque attribut.' },
]

const inputClass =
  'h-10 w-full rounded border border-line bg-canvas px-2.5 text-[16px] text-ink outline-none placeholder:text-ink-faint focus:border-accent sm:text-[13px]'

export function LandingPage() {
  const router = useRouter()
  const [manifest, setManifest] = useState<TwinManifest | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [checked, setChecked] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setSession(readSession())
    setChecked(true)
    let cancelled = false
    fetch('/data/manifest.json')
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        return response.json() as Promise<unknown>
      })
      .then((value) => parseManifest(value))
      .then((parsed) => {
        if (!cancelled) setManifest(parsed)
      })
      .catch(() => {
        // No numbers are invented if the manifest is unavailable.
      })
    return () => {
      cancelled = true
    }
  }, [])

  const enter = (next: Session) => {
    saveSession(next)
    setSession(next)
    router.push('/workspace')
  }

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (email.trim().toLowerCase() !== DEMO_CREDENTIALS.email || password !== DEMO_CREDENTIALS.password) {
      setError('Aucun service d’identité n’est configuré. Utilisez l’accès démonstration.')
      return
    }
    setError(null)
    enter({ email: DEMO_CREDENTIALS.email, name: 'Démo', method: 'password', createdAt: new Date().toISOString() })
  }

  const size = manifest?.pilot ? bboxSizeKm(manifest.pilot.bbox) : null
  const buildings = manifest?.layers.buildings?.count
  const facilities = manifest?.layers.facilities?.count

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-canvas text-ink">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <img src="/data/basemap/terrain-hillshade.png" alt="" className="h-full w-full object-cover opacity-30" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(245,245,242,0.35),rgba(245,245,242,0.96)_68%)]" />
        <div
          className="absolute inset-0 opacity-[0.13]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #1c1c1a 1px, transparent 1px), linear-gradient(to bottom, #1c1c1a 1px, transparent 1px)',
            backgroundSize: '72px 72px',
          }}
        />
      </div>

      <header className="relative z-10 flex h-14 items-center justify-between border-b border-line/70 px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="grid h-8 w-8 grid-cols-2 gap-[3px] rounded-sm border border-line-strong bg-sunken p-[5px]"
          >
            <span className="bg-accent" />
            <span className="bg-ink/20" />
            <span className="bg-ink/20" />
            <span className="bg-accent/40" />
          </span>
          <span className="text-[13px] font-semibold tracking-tight">xamdeek</span>
        </div>
        <span className="rounded border border-line bg-panel/80 px-2.5 py-1 font-mono text-[10.5px] text-ink-soft">
          EPSG:32628 · Pikine, Dakar
        </span>
      </header>

      <main className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-4 py-10 text-center sm:px-6">
        <p className="inline-flex items-center gap-2 rounded-full border border-line bg-panel/80 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-accent">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
          Zone pilote · Pikine, Dakar
        </p>

        <h1 className="mt-5 max-w-3xl text-balance text-[34px] font-semibold leading-[1.04] tracking-[-0.035em] sm:text-[48px] lg:text-[60px]">
          Le jumeau numérique de Dakar, <span className="text-accent">bâti sur des données réelles.</span>
        </h1>
        <p className="mt-4 max-w-xl text-[13.5px] leading-relaxed text-ink-soft sm:text-[14.5px]">
          Explorez Pikine en 3D, inspectez le bâti et les équipements, mesurez l’exposition aux
          inondations et testez des scénarios. Chaque valeur affiche sa provenance, chaque
          estimation est marquée comme telle.
        </p>

        <dl className="mt-7 flex flex-wrap items-center justify-center divide-x divide-line rounded border border-line bg-panel/85">
          <div className="px-5 py-2.5">
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-faint">Emprise</dt>
            <dd className="mt-0.5 text-[16px] font-semibold tabular">{size ? `${size.areaKm2.toFixed(2)} km²` : '…'}</dd>
          </div>
          <div className="px-5 py-2.5">
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-faint">Bâtiments</dt>
            <dd className="mt-0.5 text-[16px] font-semibold tabular">{buildings === undefined ? '…' : formatNumber(buildings)}</dd>
          </div>
          <div className="px-5 py-2.5">
            <dt className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-faint">Équipements</dt>
            <dd className="mt-0.5 text-[16px] font-semibold tabular">{facilities === undefined ? '…' : formatNumber(facilities)}</dd>
          </div>
        </dl>

        <div className="mt-8 w-full max-w-sm text-left">
          <div className="rounded-lg border border-line bg-panel p-5 shadow-[0_1px_0_rgba(28,28,26,0.04)]">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-[14px] font-semibold tracking-tight text-ink">Accès au jumeau</h2>
              <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-ink-faint">Démo</span>
            </div>
            <p className="mt-1 text-[11.5px] leading-relaxed text-ink-faint">
              Démonstration locale. Aucune authentification serveur n’est configurée.
            </p>

            {!checked ? (
              <div className="mt-4 h-10 animate-pulse rounded bg-sunken" />
            ) : session ? (
              <div className="mt-4 space-y-2.5">
                <div className="rounded border border-accent/20 bg-accent-soft px-3 py-2 text-[11.5px] text-accent">
                  Session active: <span className="font-medium">{session.email}</span>
                </div>
                <button
                  type="button"
                  onClick={() => router.push('/workspace')}
                  className="h-11 w-full rounded bg-accent text-[13px] font-medium text-white hover:opacity-90"
                >
                  Continuer vers le jumeau
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearSession()
                    setSession(null)
                  }}
                  className="h-10 w-full rounded border border-line text-[12px] text-ink-soft hover:bg-sunken"
                >
                  Se déconnecter
                </button>
              </div>
            ) : (
              <>
                <form onSubmit={onSubmit} className="mt-4 space-y-2.5">
                  <label className="block text-[10.5px] font-medium uppercase tracking-wide text-ink-faint">
                    E-mail
                    <input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      autoComplete="username"
                      placeholder="demo@xamdeek.sn"
                      className={`${inputClass} mt-1`}
                    />
                  </label>
                  <label className="block text-[10.5px] font-medium uppercase tracking-wide text-ink-faint">
                    Mot de passe
                    <input
                      type="password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      autoComplete="current-password"
                      placeholder="••••••••"
                      className={`${inputClass} mt-1`}
                    />
                  </label>
                  {error ? (
                    <p role="alert" className="rounded border border-warn/20 bg-warn-soft px-2.5 py-2 text-[11px] leading-snug text-warn">
                      {error}
                    </p>
                  ) : null}
                  <button type="submit" className="h-10 w-full rounded bg-ink text-[12.5px] font-medium text-white hover:opacity-90">
                    Se connecter
                  </button>
                </form>
                <div className="my-3 flex items-center gap-2 font-mono text-[9px] uppercase tracking-widest text-ink-faint">
                  <span className="h-px flex-1 bg-line" />
                  ou
                  <span className="h-px flex-1 bg-line" />
                </div>
                <button
                  type="button"
                  onClick={() => enter(demoSession())}
                  className="h-11 w-full rounded border border-accent bg-accent-soft text-[12.5px] font-medium text-accent hover:bg-accent hover:text-white"
                >
                  Entrer en démonstration
                </button>
                <p className="mt-3 text-center font-mono text-[10px] text-ink-faint">
                  {DEMO_CREDENTIALS.email} · {DEMO_CREDENTIALS.password}
                </p>
              </>
            )}
          </div>
        </div>

        <ul className="mt-8 grid w-full max-w-3xl gap-2 sm:grid-cols-3">
          {FEATURES.map(({ Icon, title, body }) => (
            <li key={title} className="rounded border border-line bg-panel/75 p-3 text-left">
              <div className="flex items-center gap-1.5">
                <Icon className="text-accent" width={15} height={15} />
                <p className="text-[11.5px] font-semibold text-ink">{title}</p>
              </div>
              <p className="mt-1 text-[10.5px] leading-relaxed text-ink-soft">{body}</p>
            </li>
          ))}
        </ul>

        <p className="mt-6 max-w-xl text-[10.5px] leading-relaxed text-ink-faint">
          Sources installées: OpenStreetMap (ODbL) et MNT AWS Terrarium (~30 m). Les données ANAT ne
          sont pas présentes. L’échantillon d’inondation est marqué synthétique.
        </p>
      </main>

      <footer className="relative z-10 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t border-line/70 px-4 py-2.5 font-mono text-[9.5px] text-ink-faint">
        <span>© 2026 xamdeek</span>
        <span>OSM contributors · ODbL</span>
        <span>MNT AWS Terrarium / Mapzen</span>
        <span>EPSG:4326 → EPSG:32628</span>
      </footer>
    </div>
  )
}
