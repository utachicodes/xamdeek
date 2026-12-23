'use client'

import type { ComponentType, SVGProps } from 'react'
import { t, type MessageKey } from '@/lib/i18n'
import { useWorkspaceStore, type ModuleId } from '@/store/workspace'
import {
  CatalogueIcon,
  FloodIcon,
  InfrastructureIcon,
  MobilityIcon,
  OverviewIcon,
  ReportsIcon,
  ScenariosIcon,
  ServicesIcon,
} from '@/components/ui/icons'

const NAV: { id: ModuleId; label: MessageKey; Icon: ComponentType<SVGProps<SVGSVGElement>> }[] = [
  { id: 'overview', label: 'nav.overview', Icon: OverviewIcon },
  { id: 'flood', label: 'nav.flood', Icon: FloodIcon },
  { id: 'mobility', label: 'nav.mobility', Icon: MobilityIcon },
  { id: 'services', label: 'nav.services', Icon: ServicesIcon },
  { id: 'infrastructure', label: 'nav.infrastructure', Icon: InfrastructureIcon },
  { id: 'scenarios', label: 'nav.scenarios', Icon: ScenariosIcon },
  { id: 'reports', label: 'nav.reports', Icon: ReportsIcon },
  { id: 'catalogue', label: 'nav.catalogue', Icon: CatalogueIcon },
]

export function Sidebar({ className = '' }: { className?: string }) {
  const activeModule = useWorkspaceStore((s) => s.activeModule)
  const setActiveModule = useWorkspaceStore((s) => s.setActiveModule)
  const manifest = useWorkspaceStore((s) => s.manifest)

  return (
    <aside aria-label="Modules" className={`flex min-h-0 flex-col bg-panel ${className}`}>
      <nav aria-label="Navigation des modules" className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <ul className="flex flex-col gap-0.5 p-2">
          {NAV.map(({ id, label, Icon }) => {
            const active = activeModule === id
            return (
              <li key={id}>
                <button
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveModule(id)}
                  className={`flex h-11 w-full items-center gap-2.5 rounded px-2.5 text-left text-[13px] transition-colors lg:h-9 lg:text-[12.5px] ${
                    active
                      ? 'bg-accent-soft font-medium text-accent'
                      : 'text-ink-soft hover:bg-sunken hover:text-ink'
                  }`}
                >
                  <Icon className="shrink-0" width={17} height={17} />
                  <span className="whitespace-normal">{t(label)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>

      <div className="border-t border-line p-3">
        <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-faint">
          {t('app.pilot')}
        </p>
        <p className="mt-1 text-[12.5px] font-medium leading-snug text-ink">
          {manifest?.pilot?.name ?? 'Pikine centre'}
        </p>
        <p className="mt-0.5 text-[11px] text-ink-faint">Pikine · Dakar, Sénégal</p>
        <div className="mt-2 flex flex-wrap gap-1">
          {['OSM ODbL', 'MNT ~30 m', 'EPSG:32628'].map((badge) => (
            <span
              key={badge}
              className="rounded-sm border border-line bg-canvas px-1.5 py-0.5 text-[10px] text-ink-soft"
            >
              {badge}
            </span>
          ))}
        </div>
      </div>
    </aside>
  )
}
