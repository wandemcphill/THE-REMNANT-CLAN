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
- Visual art direction (binding): **Obsidian Gold** (`sovereign-obsidian`) — deep obsidian surfaces, metallic gold accents, crimson signal — distinctive clan/sovereign luxury, not generic purple SaaS or cream/serif AI defaults.
- Anti-copy Clan Passport seal with unique serial verification.
- Patron & Matron roles permanently removed.

## Constraints

- Auth: username + password only — no email/phone/OAuth required for registration.
- No member-to-member private DMs; DMs only Mumcy ↔ privileged roles (RLS-enforced).
- Subscribers list shows picture + TikTok `@username` only (no individual subscriber profile pages).
- Financial controls: ledger idempotency, escrow rules, raffle commit-reveal, worker auth, payment_mode paused until sandbox verified.
- Media via Cloudflare R2 with Supabase Storage fallback; ≤2-minute videos.
- Do not invent business rules that contradict PRD or finance docs.

## Evidence / source of truth

- `PRD.md` (authoritative product requirements v2.0)
- `docs/finance/**` financial architecture and go-live checklist
- `docs/community/**` expansion defect matrix
- `docs/COORDINATION.md` dual-workstream coordinator record

## Accessibility

Target usable keyboard navigation, visible focus, and readable contrast on Obsidian Gold dark surfaces; admin/trader operate surfaces must remain scannable under task load.

## Open decisions

- Exact production payment activation date (sandbox gates still open).
- Whether secondary theme packs remain first-class after Obsidian Gold redesign (currently selectable; primary ship target is Obsidian Gold).
