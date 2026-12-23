'use client'

import { t } from '@/lib/i18n'
import { useWorkspaceStore } from '@/store/workspace'
import { IconButton } from '@/components/ui/IconButton'
import { LogoutIcon, MenuIcon, PanelIcon } from '@/components/ui/icons'
import { clearSession } from '@/lib/auth/session'
import { useRouter } from 'next/navigation'
import { SearchBox } from './SearchBox'

export function TopBar() {
  const router = useRouter()
  const viewMode = useWorkspaceStore((s) => s.viewMode)
  const setViewMode = useWorkspaceStore((s) => s.setViewMode)
  const sidebarOpen = useWorkspaceStore((s) => s.sidebarOpen)
  const inspectorOpen = useWorkspaceStore((s) => s.inspectorOpen)
  const setSidebarOpen = useWorkspaceStore((s) => s.setSidebarOpen)
  const setInspectorOpen = useWorkspaceStore((s) => s.setInspectorOpen)

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-panel px-2 sm:px-3">
      <IconButton
        label={sidebarOpen ? 'Fermer la navigation' : 'Ouvrir la navigation'}
        active={sidebarOpen}
        onClick={() => setSidebarOpen(!sidebarOpen)}
        className="lg:hidden"
      >
        <MenuIcon />
      </IconButton>

      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className="grid h-8 w-8 shrink-0 grid-cols-2 gap-[3px] rounded-sm border border-line-strong bg-sunken p-[5px]"
        >
          <span className="bg-accent" />
          <span className="bg-ink/20" />
          <span className="bg-ink/20" />
          <span className="bg-accent/40" />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[13px] font-semibold leading-tight tracking-tight">
            {t('app.name')}
          </span>
          <span className="hidden truncate text-[11px] leading-tight text-ink-faint sm:block">
            {t('app.subtitle')}
          </span>
        </span>
      </div>

      <div className="mx-auto flex w-full max-w-xl justify-center px-1 sm:px-2">
        <SearchBox />
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <div
          role="group"
          aria-label="Mode de vue"
          className="flex items-center rounded border border-line p-0.5"
        >
          <button
            type="button"
            aria-pressed={viewMode === '2d'}
            onClick={() => setViewMode('2d')}
            className={`h-9 rounded-sm px-2 text-[12px] font-medium transition-colors sm:px-2.5 ${
              viewMode === '2d' ? 'bg-ink text-white' : 'text-ink-soft hover:bg-sunken'
            }`}
          >
            {t('view.2d')}
          </button>
          <button
            type="button"
            aria-pressed={viewMode === '3d'}
            onClick={() => setViewMode('3d')}
            className={`h-9 rounded-sm px-2 text-[12px] font-medium transition-colors sm:px-2.5 ${
              viewMode === '3d' ? 'bg-ink text-white' : 'text-ink-soft hover:bg-sunken'
            }`}
          >
            {t('view.3d')}
          </button>
        </div>

        <span
          title={t('common.noScenario')}
          className="hidden items-center gap-1.5 rounded border border-line bg-canvas px-2.5 py-1.5 text-[11px] text-ink-soft 2xl:inline-flex"
        >
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-accent" />
          {t('module.scenarios.baseline')}
        </span>

        <span
          title="Une seule commune pilote est configurée dans ce manifeste."
          className="hidden items-center rounded border border-line bg-canvas px-2.5 py-1.5 text-[11px] text-ink-soft 2xl:inline-flex"
        >
          Pikine · {t('common.pilotOnly')}
        </span>

        <IconButton
          label={inspectorOpen ? 'Fermer le panneau' : 'Ouvrir le panneau'}
          active={inspectorOpen}
          onClick={() => setInspectorOpen(!inspectorOpen)}
          className="xl:hidden"
        >
          <PanelIcon />
        </IconButton>

        <IconButton
          label="Se déconnecter"
          onClick={() => {
            clearSession()
            router.push('/')
          }}
        >
          <LogoutIcon />
        </IconButton>
      </div>
    </header>
  )
}
