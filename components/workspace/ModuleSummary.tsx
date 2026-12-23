'use client'

import type { ReactNode } from 'react'
import { t, type MessageKey } from '@/lib/i18n'
import { bboxSizeKm, formatDate, formatMeters, formatNumber, formatPercent } from '@/lib/format'
import { describeVerticalReference, type VerticalReference } from '@/lib/geo/vertical'
import type { TwinManifest } from '@/lib/data/types'
import { useWorkspaceStore } from '@/store/workspace'
import { ReportsPanel } from './ReportsPanel'
import { ScenariosPanel } from './ScenariosPanel'
import { MobilityPanel } from './MobilityPanel'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-b border-line px-4 py-3.5 last:border-b-0">
      <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-ink-faint">{title}</h3>
      <div className="space-y-2 text-[12.5px] leading-relaxed text-ink-soft">{children}</div>
    </section>
  )
}

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="shrink-0 text-ink-faint">{label}</dt>
      <dd className="text-right font-medium text-ink">
        {value}
        {hint ? <span className="ml-1 font-normal text-ink-faint">{hint}</span> : null}
      </dd>
    </div>
  )
}

function Note({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warn' | 'danger' | 'accent' }) {
  const classes = {
    neutral: 'border-line bg-sunken text-ink-soft',
    warn: 'border-warn/20 bg-warn-soft text-warn',
    danger: 'border-danger/20 bg-danger-soft text-danger',
    accent: 'border-accent/20 bg-accent-soft text-accent',
  }[tone]
  return <p className={`rounded border px-2.5 py-2 text-[11.5px] leading-relaxed ${classes}`}>{children}</p>
}

function Toggle({ layer, label }: { layer: 'roads' | 'drainage' | 'facilities' | 'flood'; label: MessageKey }) {
  const checked = useWorkspaceStore((s) => s.layers[layer])
  const toggle = useWorkspaceStore((s) => s.toggleLayer)
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 rounded border border-line px-2.5 py-1.5 text-[12px] hover:bg-sunken">
      <span>{t(label)}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={() => toggle(layer)}
        className="h-4 w-4 accent-[var(--color-accent)]"
      />
    </label>
  )
}

function verticalReferenceFromManifest(manifest: TwinManifest | null): string | null {
  const source = manifest?.sources.find((s) => s.id === manifest.terrain?.sourceId)
  if (!source) return null
  const datum = source.verticalDatum ?? ''
  const reference: VerticalReference = /orthom/i.test(datum)
    ? { kind: 'orthometric', name: datum }
    : { kind: 'unknown', name: datum || 'non documenté' }
  return describeVerticalReference(reference)
}

function OverviewModule() {
  const manifest = useWorkspaceStore((s) => s.manifest)
  const counts = useWorkspaceStore((s) => s.counts)
  const progress = useWorkspaceStore((s) => s.progress)
  if (!manifest?.pilot) return null
  const size = bboxSizeKm(manifest.pilot.bbox)
  const terrain = manifest.terrain?.tiles[0]?.pilotStats
  return (
    <>
      <Section title={t('module.overview.title')}>
        <p className="text-[13px] font-medium text-ink">{manifest.pilot.name}</p>
        <p>{t('module.overview.body')}</p>
        <dl className="space-y-1.5 pt-1">
          <Stat label={t('module.overview.area')} value={`${size.width.toFixed(2)} × ${size.height.toFixed(2)} km`} hint={`(${size.areaKm2.toFixed(2)} km²)`} />
          <Stat
            label={t('module.overview.elevation')}
            value={terrain ? `${formatMeters(terrain.minElevation, 0)} – ${formatMeters(terrain.maxElevation, 0)}` : '…'}
            hint={terrain ? `moy. ${formatMeters(terrain.meanElevation, 0)}` : undefined}
          />
          <Stat label={t('module.overview.buildings')} value={formatNumber(counts?.buildingsLoaded ?? 0)} hint={`/ ${formatNumber(counts?.buildingsTotal ?? 0)}`} />
          <Stat label={t('module.overview.roads')} value={formatNumber(counts?.roads ?? 0)} />
          <Stat label={t('module.overview.facilities')} value={formatNumber(counts?.facilities ?? 0)} />
        </dl>
      </Section>
      <Section title={t('module.overview.vertical')}>
        <p>{verticalReferenceFromManifest(manifest) ?? 'non documenté'}</p>
        <Note>
          Aucune conversion de géoïde n’est appliquée. Les hauteurs OSM et celles du MNT sont traitées dans une
          référence commune pour la géométrie locale; une étude altimétrique exigerait un modèle de géoïde explicite.
        </Note>
      </Section>
      <Section title="État du chargement">
        <p>
          {t('status.buildings')}: {formatNumber(progress?.buildings.loaded ?? 0)} / {formatNumber(progress?.buildings.total ?? 0)} tuiles ·{' '}
          {formatNumber(progress?.buildingsBuilt ?? 0)} construites
        </p>
        <div className="h-1.5 overflow-hidden rounded bg-sunken" role="img" aria-label="Progression du chargement des bâtiments">
          <div
            className="h-full bg-accent transition-[width] duration-300"
            style={{
              width: `${progress && progress.buildings.total > 0 ? (progress.buildings.loaded / progress.buildings.total) * 100 : 0}%`,
            }}
          />
        </div>
      </Section>
    </>
  )
}

function FloodModule() {
  const manifest = useWorkspaceStore((s) => s.manifest)
  const floodOn = useWorkspaceStore((s) => s.layers.flood)
  const floodStats = useWorkspaceStore((s) => s.floodStats)
  const toggle = useWorkspaceStore((s) => s.toggleLayer)
  const sample = manifest?.layers.floodSample
  return (
    <>
      <Section title={t('module.flood.title')}>
        <p>{t('module.flood.body')}</p>
        {sample ? (
          <>
            <Note tone="danger">{t('module.flood.synthetic')}</Note>
            <dl className="space-y-1.5">
              <Stat label={t('module.flood.maxDepth')} value={formatMeters(sample.maxDepthM)} />
              <Stat label="Emprise" value={`${sample.width} × ${sample.height} cellules`} />
              <Stat label="Cellules en eau" value={formatNumber(floodStats?.wetCells ?? 0)} />
              <Stat label={t('module.flood.exposed')} value={formatNumber(floodStats?.exposedBuildings ?? 0)} hint={`/ ${formatNumber(floodStats?.totalBuildings ?? 0)}`} />
            </dl>
            <button
              type="button"
              onClick={() => toggle('flood')}
              aria-pressed={floodOn}
              className={`inline-flex h-8 items-center rounded border px-2.5 text-[12px] font-medium ${
                floodOn ? 'border-accent bg-accent text-white' : 'border-line bg-panel text-ink hover:bg-sunken'
              }`}
            >
              {floodOn ? t('module.flood.hide') : t('module.flood.show')}
            </button>
            <div aria-hidden="true">
              <div
                className="h-2 w-full rounded-sm"
                style={{ background: 'linear-gradient(to right, rgb(173,204,216), rgb(99,155,178), rgb(13,71,115))' }}
              />
              <div className="mt-1 flex justify-between font-mono text-[9.5px] text-ink-faint">
                <span>0 m</span>
                <span>{formatMeters(sample.maxDepthM)}</span>
              </div>
            </div>
            <p className="text-[10.5px] leading-snug text-ink-faint">
              Calque d’analyse superposé au bâti: la profondeur reste lisible même sous les toits.
            </p>
          </>
        ) : (
          <Note>{t('module.flood.noSample')}</Note>
        )}
      </Section>
      <Section title="Moteur hydrologique">
        <p>
          Chaîne prévue: GDAL / WhiteboxTools → préparation du terrain et du drainage → LISFLOOD-FP → sorties
          de profondeur → visualisation Three.js. Aucun calcul hydrologique n’est fait dans le navigateur.
        </p>
      </Section>
    </>
  )
}

function MobilityModule() {
  return <MobilityPanel />
}

function ServicesModule() {
  const counts = useWorkspaceStore((s) => s.counts)
  const categories = Object.entries(counts?.facilityCategories ?? {}).sort((a, b) => b[1] - a[1])
  return (
    <>
      <Section title={t('module.services.title')}>
        <p>{t('module.services.body')}</p>
        <dl className="space-y-1.5">
          {categories.length === 0 ? (
            <p>Chargement des équipements…</p>
          ) : (
            categories.map(([category, count]) => (
              <Stat key={category} label={category.replaceAll('_', ' ')} value={formatNumber(count)} />
            ))
          )}
        </dl>
      </Section>
      <Section title="Accessibilité (15 / 30 / 45 min)">
        <p>
          Non calculée dans cette version: elle exige un moteur d’accessibilité connecté (r5py ou pgRouting) et un
          réseau piéton / transport en commun. Aucun chiffre n’est affiché sans ce calcul.
        </p>
      </Section>
    </>
  )
}

function InfrastructureModule() {
  const counts = useWorkspaceStore((s) => s.counts)
  return (
    <>
      <Section title={t('module.infrastructure.title')}>
        <p>{t('module.infrastructure.body')}</p>
        <dl className="space-y-1.5">
          <Stat label={t('module.infrastructure.roads')} value={formatNumber(counts?.roads ?? 0)} />
          <Stat label={t('module.infrastructure.rail')} value={formatNumber(counts?.railways ?? 0)} />
          <Stat label={t('module.infrastructure.bridges')} value={formatNumber(counts?.bridges ?? 0)} />
          <Stat label={t('module.infrastructure.drainage')} value={formatNumber(counts?.drainage ?? 0)} />
          <Stat label={t('module.infrastructure.facilities')} value={formatNumber(counts?.facilities ?? 0)} />
        </dl>
        {counts?.drainage === 0 ? (
          <Note tone="warn">
            Aucun réseau de drainage n’est cartographié dans OSM sur cette emprise. Rien n’est inventé: les données
            ANAT « Réseaux » ou un relevé de terrain sont nécessaires.
          </Note>
        ) : null}
      </Section>
      <Section title="Couches">
        <div className="space-y-1.5">
          <Toggle layer="roads" label="layers.roads" />
          <Toggle layer="drainage" label="layers.drainage" />
          <Toggle layer="facilities" label="layers.facilities" />
        </div>
      </Section>
    </>
  )
}

function ScenariosModule() {
  return <ScenariosPanel />
}

function ReportsModule() {
  return <ReportsPanel />
}

function CatalogueModule() {
  const manifest = useWorkspaceStore((s) => s.manifest)
  return (
    <>
      <Section title={t('module.catalogue.title')}>
        <p>{t('module.catalogue.body')}</p>
        <ul className="space-y-2.5">
          {manifest?.sources.map((source) => (
            <li key={source.id} className="rounded border border-line px-2.5 py-2">
              <p className="text-[12px] font-medium text-ink">{source.name}</p>
              <p className="text-[11px] text-ink-faint">{source.provider}</p>
              <dl className="mt-1 space-y-0.5 text-[11px]">
                <Stat label="Licence" value={source.licence} />
                <Stat label="Récupéré" value={formatDate(source.retrievedAt)} />
                <Stat label="CRS" value={source.crs ?? 'non documenté'} />
                <Stat label="Vertical" value={source.verticalDatum ?? 'non documenté'} />
                <Stat label="Confiance" value={formatPercent(source.confidence)} />
              </dl>
            </li>
          ))}
        </ul>
      </Section>
      <Section title="Données ANAT">
        <Note tone="warn">{t('module.catalogue.anat')}</Note>
        <p>
          Sources attendues: Dakar Bâti 2019, MNT 5 m, Voirie 2019, Réseaux 2019, Altimétrie, via Géo Sénégal.
          Les conditions de redistribution doivent être vérifiées avant tout déploiement public.
        </p>
      </Section>
      {manifest?.quality ? (
        <Section title="Qualité des données">
          <dl className="space-y-1.5">
            <Stat label="Vérifications" value={formatNumber(manifest.quality.checks)} />
            <Stat
              label="Erreurs"
              value={
                <span className={manifest.quality.errors.length === 0 ? 'text-ok' : 'text-danger'}>
                  {formatNumber(manifest.quality.errors.length)}
                </span>
              }
            />
            <Stat
              label="Avertissements"
              value={
                <span className={manifest.quality.warnings.length === 0 ? 'text-ok' : 'text-warn'}>
                  {formatNumber(manifest.quality.warnings.length)}
                </span>
              }
            />
            <Stat label="Généré" value={formatDate(manifest.quality.generatedAt)} />
          </dl>
          {manifest.quality.online ? (
            <Note>
              Contrôle d’altitude indépendant au centre pilote: MNT local{' '}
              {formatMeters(manifest.quality.online.local, 2)} contre{' '}
              {formatMeters(manifest.quality.online.independent, 2)} pour la source indépendante, écart{' '}
              {formatMeters(manifest.quality.online.delta, 2)}. {manifest.quality.online.note}
            </Note>
          ) : null}
          <p className="text-[11px] text-ink-faint">
            Validation reproductible: <code className="font-mono">pnpm data:validate</code> (option{' '}
            <code className="font-mono">--online</code> pour le croisement d’altitude).
          </p>
        </Section>
      ) : null}
    </>
  )
}

export function ModuleSummary() {
  const activeModule = useWorkspaceStore((s) => s.activeModule)
  switch (activeModule) {
    case 'overview':
      return <OverviewModule />
    case 'flood':
      return <FloodModule />
    case 'mobility':
      return <MobilityModule />
    case 'services':
      return <ServicesModule />
    case 'infrastructure':
      return <InfrastructureModule />
    case 'scenarios':
      return <ScenariosModule />
    case 'reports':
      return <ReportsModule />
    case 'catalogue':
      return <CatalogueModule />
    default:
      return null
  }
}
