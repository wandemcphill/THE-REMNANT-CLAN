# Workstream A — Design System Foundation Guide

## Owned Files (Team A Only)
- `DESIGN.md`
- `src/app/globals.css`
- `src/components/layout/PageChrome.tsx`
- `src/components/layout/AppShell.tsx`
- `src/components/theme/ThemeProvider.tsx`
- `src/components/ui/StatePrimitives.tsx`

Screen teams (B–H) must consume these primitives rather than creating ad-hoc cards, empty states, or error banners.

## Required Consumption Rules
1. Wrap every route in `PageFrame` + `PageHeader` (from `src/components/layout/PageChrome.tsx`).
2. Use `LoadingSkeleton`, `EmptyState`, and `StatusBanner` from `src/components/ui/StatePrimitives.tsx` for loading, empty, error, success, and confirmation states.
3. Preserve TRC terminology: **affiliates** (never athletes) and **box games** (never buzz).
4. Do not add decorative emojis to buttons, badges, or category pills.
5. Keep all financial RPC calls and authorization logic untouched; coordinate any contract changes with Workstream B.
