<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# xamdeek repository rules

The product is **xamdeek**; earlier working names are not used. These rules
extend the workspace `AGENTS.md` and never override it.

- **Language**: French UI. Strings live in `lib/i18n` as typed keys. Never ship
  machine-drafted Wolof (or any locale) as if it were reviewed.
- **Data honesty**: never invent geographic attributes, building heights,
  infrastructure or simulation output. Missing values stay null. Synthetic
  inputs keep a `synthetic` flag through the UI, API and run outputs.
- **One coordinate implementation**: `reconstruction/engine/CoordinateSystem.ts`
  (frontend) and `backend/app/geo.py` (API). EPSG:4326 for storage/display,
  EPSG:32628 for metric work. Never treat lon/lat as Cartesian metres.
- **Immutable raw data**: `data/raw/` is never edited or committed.
- **Engine boundaries**: renderers draw; analytical modules compute. Flood and
  accessibility logic never lives inside Three.js geometry code.
- **Verify before claiming done**: `pnpm typecheck && pnpm test && pnpm build`
  and `pnpm backend:test`; run `pnpm data:validate` when geodata changes.
- **No commit or push without approval**, and never `git --no-verify`.

