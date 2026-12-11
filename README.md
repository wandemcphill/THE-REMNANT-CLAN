# The Remnant Clan (TRC) — Official Digital Headquarters

Official multi-platform digital headquarters, competition arena, marketing engine, and creator community operating system built for **Mumcy Imisi** (`@mumcyimisi`).

See [PRD.md](./PRD.md) for the authoritative Product Requirements Document (v2.0).

## Key Capabilities

- **Privacy-First Minimal Registration**: `Username` + `Password` only (zero email, phone, or third-party OAuth required) with instant Clan Passport issuance.
- **Top Advertiser Metrics Bar & Marketing Hub**: Real-time Registered Users counter, verified market reach, 4 sponsorship tiers (Bronze–Platinum), and live impression/click tracking.
- **First-Page Leadership & Partner Showcase**: Features **Mumcy Imisi**, **Chief Moderators**, **Moderators**, **Official Gifters**, and **Business Sponsors** with dedicated public/business pages.
- **Controlled Media Feed**: Photo uploads, multi-photo **Photo Albums**, and **≤2-Minute Videos** via **Cloudflare R2** (with automatic **Supabase Storage** fallback), plus public Likes & Moderated Comments.
- **LIVE Companion Dashboard (`/live`)**: One-tap jump to TikTok LIVE, Live Arena Voting, Giveaways, Realtime Moderated LIVE Community Chat, Mission Tracking, Loyalty Points & Manual Top Gifter Updates.
- **Box Battles Arena (`/battles`)**: Pre-loaded with **State Box Game**, **Church Box Game** (*C&S, CAC, CCC & more*), **Country Box Game**, **Most Beautiful**, **Most Handsome**, **Football**, **Akewi**, and **Bible Quiz Box Battle**, plus dynamic creation of unlimited new Box Battle formats.
- **Giveaways, Raffles & Encrypted Recharge Cards (`/giveaways`)**: Masked MTN/Airtel/Glo/9mobile PINs revealed exclusively to winners, Raffle Ticket draws, and **Subscribers-Only** giveaways.
- **Community Help Segment (`/help`)**: Transparent Clan welfare request & fulfillment queue.
- **Subscribers List (`/subscribers`)**: Clean list-only roll displaying **only Picture + TikTok `@username`**.
- **Affiliate Creator Hub (`/affiliates`)**: Dedicated pages for partner TikTok Box Hosts with numeric community member counts, weekly schedules, upcoming games, and one-tap links to TikTok.
- **Clan Passport & Anti-Copy TRC Seal Studio (`/passport`, `/verify/[serial]`)**: Guilloché security avatar frames & handle seals encoding each member's `@handle` and unique serial code (`TRC-xxx`).
- **Protected Leadership Direct Messaging (`/messages`)**: Enforced via Postgres Row-Level Security so private 1-on-1 DMs connect only **Mumcy Imisi ↔ Chief Moderators, Moderators, Gifters, Partners & Affiliate Owners** (zero member-to-member DMs).

## Local Development

```bash
npm install
npm run dev
```

## First production host (Render)

TRC has not been production-deployed yet. For a first Render **Web Service**, use the root [`render.yaml`](./render.yaml) Blueprint (`npm ci && npm run build` / `npm start`, health `GET /api/health`, Node 22). Owner steps and env checklist: [`docs/engineering/RENDER_DEPLOY.md`](./docs/engineering/RENDER_DEPLOY.md). Secrets stay placeholders in [`.env.example`](./.env.example) and [`.github/host-secrets.blueprint.yml`](./.github/host-secrets.blueprint.yml).

## Multi-Platform Mobile Delivery

1. **Browser-Direct Install (Android & iOS PWA)**: Built-in `manifest.webmanifest` + `/sw.js` + `InstallAppTrigger` enables 1-tap Android browser installation straight into the Android app drawer and guided iOS Home Screen installation.
2. **Google Play Store & Apple App Store (Capacitor)**:
   ```bash
   npx cap add android
   npx cap add ios
   npm run cap:sync
   ```
