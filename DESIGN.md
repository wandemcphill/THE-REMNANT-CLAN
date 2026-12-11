# DESIGN.md — The Remnant Clan (Tri-World Hybrid)

## Visual Identity
- **Architecture**: **One Skeleton, Three Adaptive Worlds + Staff Ops** (`data-world="clan|stage|vault|ops"` resolved automatically from the active route), with **Tri-World Auto** (`auto`, default), **Studio Dark** (`dark`), and **Obsidian Gold** (`obsidian` opt-in skin) selectable via `ThemeSwitcher`.
  - **Clan (`clan`) — Lagos Editorial**: Warm Chalk (`#F4F3EF`) ground, Porcelain (`#FFFFFF`) elevated cards, Adire Indigo (`#1B2A6B`) anchor accents, Flame (`#E84C2B`) LIVE sparks, Teal (`#0F766E`) highlights, editorial Newsreader display typography, two-tier top masthead (zero desktop left sidebar), 12-column Bento HQ & tabbed hubs.
  - **Stage (`stage`) — Signal Studio**: Broadcast Matte Carbon (`#121417`) ground, Dark Slate (`#1B1F24`) panels, Vermilion (`#FF4D2E`) live telemetry, Acid Mint (`#2CEAA3`) competition wins, 64px icon-only rail.
  - **Vault (`vault`) — Pulse Super-App**: Frosted Mist (`#EFF3F8`) ground, Porcelain ledgers, Cobalt (`#2454FF`) actions, Emerald Mint (`#0EA571`) settled yields, contextual fintech sub-rail, 3-bucket wallet drawer, P2P inspection drawer.
  - **Ops (`ops`) — Staff Console**: Frosted Mist ground with a 4-group collapsible Ops sidebar on desktop (`ops-nav-config.ts`) and role-gated inspector desks.
- **Anti-references (forbidden)**: generic purple SaaS gradients, emoji-laden badges, flat unstyled boxes, and ungrounded neon glow spam.

## Color Tokens (`src/app/globals.css`)
- **Semantic World Tokens**: `--trc-bg`, `--trc-surface`, `--trc-surface-elevated`, `--trc-ink`, `--trc-ink-soft`, `--trc-ink-muted`, `--trc-blue`, `--trc-flame`, `--trc-mint`, `--trc-cta-bg`, `--trc-cta-ink`, `--trc-border`, `--trc-border-strong`, `--trc-ring`.
- **Legacy Aliases Kept Compatible**: `--trc-obsidian`, `--trc-gold`, `--trc-crimson`, `.trc-gold-btn` (mapped onto `.trc-btn-primary` semantic tokens).
- **Isolated Dark Escape Hatch**: `[data-surface="dark"]` renders Broadcast Studio cards inside light Clan pages (such as the homepage Stage Now portal and LIVE continuity bar).

## Typography
- **Display**: `font-display` for page headings (`h1`, `h2`) and key metric callouts.
- **Eyebrows**: `.trc-eyebrow` — uppercase, tracked gold label above section titles.
- **Body**: clean high-contrast sans (`#f6f3ec` primary, muted zinc secondary). Tabular numerals for coin balances, vote counts, and timestamps.

## Core Utility Classes & Primitives
- **Page Shell**: `PageFrame` + `PageHeader` (`src/components/layout/PageChrome.tsx`).
- **Cards**: `.trc-card` (standard container), `.trc-card-glow` (hero / focal container). Avoid nested card-inside-card stacks; use `.trc-list-row` for rows inside one card.
- **Inputs**: `.trc-field` (theme-safe border & focus ring).
- **Buttons**: `.trc-btn-primary` (gold fill, obsidian ink — primary CTA), `.trc-btn-quiet` (subtle bordered secondary action).
- **States** (`src/components/ui/StatePrimitives.tsx`):
  - `LoadingSkeleton` — structured obsidian shimmer blocks (`dense` for compact operate panels).
  - `EmptyState` — dashed gold-tinted frame with title, explanation, and optional `trc-gold-btn` CTA.
  - `StatusBanner` — `error` (crimson/rose), `success` (emerald), `warning` (amber), `info` (gold-tinted) with `role="status"` / `role="alert"`. Prefer these over one-off alert boxes on member operate screens.
- **Page shell density**: `PageFrame` uses tighter mobile vertical padding (`py-5` → `sm:py-8`); `PageHeader` title steps `text-2xl` → `sm:text-4xl`.
- **Motion**: `.trc-fade-in` (`trc-fade-up`, `220ms ease-out`). Respect `prefers-reduced-motion`.

## Surface Modes
- **Persuade / Discovery** (`/`, `/advertise`, `/partners`, `/affiliates`): bold hero hierarchy, real proof metrics, clear single primary CTA.
- **Operate** (`/wallet`, `/wallet/claim`, `/raffle`, `/notifications`, `/dashboard`, `/marketplace/*`, `/trader/*`, `/admin/*`): dense scannable tables/rows (`.trc-data-table` + `.trc-row`), `PageHeader` + `AdminSubNav` on admin desks, shared `EmptyState` / `StatusBanner` / loading primitives, explicit confirmation & idempotency notices, zero decorative clutter.
- **Live / Arena** (`/live`, `/battles`, `/raffle`, `/giveaways`): high-contrast status chips, immediate vote/entry feedback, crimson LIVE signal.
