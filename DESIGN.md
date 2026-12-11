# DESIGN.md — The Remnant Clan (Obsidian Gold)

## Visual Identity
- **World**: **Obsidian Gold** (`data-theme="sovereign-obsidian"`). Sovereign, high-contrast dark luxury tuned for creator community headquarters, live competitions, and financial operations.
- **Anti-references (forbidden)**: generic purple SaaS gradients, warm cream/terracotta editorial defaults, emoji-laden badges, flat unstyled zinc boxes, and ungrounded neon glow spam.

## Color Tokens (`src/app/globals.css`)
- **Ground**: `--trc-obsidian` / `--trc-bg`: `#070709`
- **Surfaces**: `--trc-surface`: `#101016`, `--trc-surface-elevated` / `--trc-surface-2`: `#171721`
- **Card Gradient**: `--trc-card-from`: `rgba(22, 22, 31, 0.92)` → `--trc-card-to`: `rgba(13, 13, 19, 0.96)`
- **Gold Accent**: `--trc-gold`: `#e6b953`, `--trc-gold-bright`: `#f7d27a`
- **Crimson Signal**: `--trc-crimson`: `#b81d3a` (live indicator, high-signal alerts)
- **Borders**: `--trc-border`: `rgba(230, 185, 83, 0.16)`, `--trc-card-border`: `rgba(230, 185, 83, 0.14)`
- **Body Ink**: `--trc-body-text`: `#f6f3ec`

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
