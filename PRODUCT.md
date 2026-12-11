# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

Web-first Next.js application with PWA install and Capacitor wrappers for Android/iOS. Design language is shared web UI, not native OS chrome.

## Users

- **Community members** of Mumcy Imisi’s TikTok clan who register with username + password only, engage with feed/LIVE companion tools, missions, raffles, box games, and wallet features.
- **Leadership & staff**: Mumcy Imisi (owner), Chief Moderators, Moderators.
- **Gifters, Partners/Sponsors, Affiliate community owners** with elevated public presence and restricted DM access to Mumcy.
- **Approved traders** operating marketplace/wholesale coin flows.
- **Advertisers** evaluating live registered-member reach.

## Product Purpose

Official digital headquarters for The Remnant Clan: turn TikTok social reach into a creator-owned community OS — competitions (Box Games), raffles/giveaways, loyalty missions, sponsorship/ads, clan identity (Passport/anti-copy seal), and a TRC Coin economy with traders and escrow — without replacing TikTok LIVE.

## Positioning

Creator-owned clan HQ with privacy-minimal registration, TikTok deep-links for LIVE (no in-app livestreaming), affiliate host pages that drive traffic back to TikTok, and a financially controlled coin/trader/raffle stack with ledger integrity — not a generic social network clone.

## Brand commitments

- Platform name: **The Remnant Clan** / **TRC**; founder **Mumcy Imisi**.
- Terminology: **affiliates** (not athletes); **box games** (not buzz games).
- Visual art direction (binding): **Tri-World Hybrid** (`auto` default resolving `clan` Lagos Editorial, `stage` Signal Studio, `vault` Pulse Super-App, and `ops` Staff Console), with opt-in **Studio Dark** (`dark`) and legacy **Obsidian Gold** (`obsidian`) skins.
- Anti-copy Clan Passport seal with unique serial verification.
- Patron & Matron roles permanently removed.

## Constraints

- Auth: username + password only — no email/phone/OAuth required for registration (preserved across `/challenge/[token]` deep-link onboarding via `safeNextPath`).
- Protected-role DM isolation preserved (`mumcy_imisi`, `chief_moderator`, `moderator`, `gifter` role, `partner`, `affiliate` remain unreachable by ordinary member DMs), while ordinary member-to-member DMs unlock progressively via `DM_ACCESS_SCORE = PLAYER_LEVEL + 5 × GIFTER_TIER` (Stages 0–4) or recipient-specific paid DM unlock passes with escrow & genuine `burned` coin accounting (`20261298`).
- Strict separation of progression: Money, gifts, stickers, and followers must never buy competitive match results, game-specific leaderboard ranks, or cross-game Player Level `0–70`.
- Subscribers list shows picture + TikTok `@username` only (no individual subscriber profile pages).
- Financial controls: ledger idempotency, escrow rules, raffle commit-reveal, worker auth, payment_mode verified before live changes.
- Media via Cloudflare R2 with Supabase Storage fallback (`sharp` WebP pipeline); ≤2-minute videos.
- Do not invent business rules that contradict PRD or finance docs.

## Evidence / source of truth

- `PRD.md` (authoritative product requirements v2.0)
- `docs/finance/**` financial architecture and go-live checklist
- `docs/community/**` expansion defect matrix
- `docs/COORDINATION.md` dual-workstream coordinator record

## Accessibility

Target usable keyboard navigation, visible focus, and WCAG AA contrast across Warm Chalk (`clan`), Broadcast Carbon (`stage`), Frosted Mist (`vault`/`ops`), and opt-in dark skins; admin/trader operate surfaces must remain scannable under task load.

## Open decisions

- Exact production payment activation date (sandbox gates still open).
- Legacy `obsidian` opt-in skin remains available via ThemeSwitcher alongside the primary `auto` Tri-World Hybrid architecture and `dark` Studio mode.
