'use client'

import { useEffect, useState } from 'react'
import { t } from '@/lib/i18n'
import { getTwinEngine } from '@/lib/twin/runtime'
import { useWorkspaceStore } from '@/store/workspace'
import type { SearchResult } from '@/reconstruction/engine/TwinEngine'
import { BuildingIcon, CloseIcon, PinIcon, SearchIcon } from '@/components/ui/icons'

export function SearchBox() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [open, setOpen] = useState(false)
  const buildingStats = useWorkspaceStore((s) => s.buildingStats)
  const progress = useWorkspaceStore((s) => s.progress)

  const loadedBuildings = progress?.buildings.loaded ?? 0
  const totalBuildings = progress?.buildings.total ?? 0

  useEffect(() => {
    if (query.trim().length < 2) {
      setResults([])
      return
    }
    const engine = getTwinEngine()
    setResults(engine ? engine.search(query, 8) : [])
  }, [query, buildingStats, loadedBuildings])

  const choose = (result: SearchResult) => {
    getTwinEngine()?.focus(result.ref)
    setOpen(false)
    setQuery('')
  }

  const showPanel = open && query.trim().length >= 2

  return (
    <div className="relative w-full max-w-xl">
      <label htmlFor="twin-search" className="sr-only">
        {t('search.placeholder')}
      </label>
      <div className="flex h-9 items-center gap-2 rounded border border-line bg-canvas px-2.5 focus-within:border-accent">
        <SearchIcon className="shrink-0 text-ink-faint" />
        <input
          id="twin-search"
          type="search"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls="twin-search-results"
          aria-autocomplete="list"
          autoComplete="off"
          value={query}
          placeholder={t('search.placeholder')}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setOpen(false)
              setQuery('')
            }
            if (event.key === 'Enter' && results[0]) choose(results[0])
          }}
          className="h-full w-full bg-transparent text-[13px] text-ink outline-none placeholder:text-ink-faint"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('')
              setResults([])
            }}
            aria-label="Effacer la recherche"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-ink-faint hover:bg-sunken hover:text-ink"
          >
            <CloseIcon width={14} height={14} />
          </button>
        ) : null}
      </div>

      {showPanel ? (
        <ul
          id="twin-search-results"
          role="listbox"
          aria-label="Résultats de recherche"
          className="scroll-thin absolute z-40 mt-1 max-h-80 w-full overflow-auto rounded border border-line bg-panel py-1 shadow-lg"
        >
          {results.length === 0 ? (
            <li className="px-3 py-2 text-[12px] text-ink-faint">
              {t('search.empty')}
              {totalBuildings > 0 && loadedBuildings < totalBuildings ? (
                <span className="mt-1 block">{t('search.loading')}</span>
              ) : null}
            </li>
          ) : (
            results.map((result) => (
              <li key={`${result.ref.kind}:${result.ref.id}`} role="option" aria-selected={false}>
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(result)}
                  className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-sunken"
                >
                  <span className="mt-0.5 text-ink-faint">
                    {result.ref.kind === 'building' ? <BuildingIcon /> : <PinIcon />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] text-ink">{result.label}</span>
                    <span className="block truncate text-[11px] text-ink-faint">{result.detail}</span>
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  )
}
