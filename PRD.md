# THE REMNANT CLAN (TRC) — Master Product Requirements Document (v2.0)

> **Authoritative Combined Specification** — Unifying *The Remnant Clan App PRD v1.0* with the *Expanded Platform, Box Battles, Marketing, Subscriber, Affiliate & Anti-Copy Brand Brief*.

---

## 1. Vision & Brand Identity

- **Platform Name**: **The Remnant Clan** (Short Form / Brand Mark: **TRC**)
- **Founder & Owner**: **Mumcy Imisi**
- **Vision**: The Remnant Clan App is the official digital headquarters for **Mumcy Imisi's** TikTok community. It complements TikTok rather than replacing it — turning live social reach into a creator-owned community, marketing & advertising powerhouse, competition hub, and cross-platform traffic driver.
- **Future Scalability**: Engineered as a creator-agnostic **Community Operating System** underneath so additional TikTok creators can later deploy branded instances on the same core engine.

### Brand & Anti-Copy Logo System
1. **Master TRC Brand Logo**:
   - Stylish luxury monogram crest (`TRC` / `THE REMNANT CLAN`) designed for web headers, Android/iOS app icons, Play Store & App Store listings, sponsor media kits, and social share cards.
2. **Transferable Anti-Copy Member Seal (TikTok Avatar & Handle Badge)**:
   - Built into the **Clan Passport** for approved roles (Mumcy Imisi, Chief Moderators, Moderators, Gifters, Partners/Sponsors, Affiliate Owners, and Verified Subscribers).
   - Combines fine **guilloché security linework**, **role-specific metallic finishes**, the member's **baked-in `@username`**, and a **unique Clan Serial Code** (e.g., `TRC-CM-001`, `TRC-GFT-012`) plus a public verification page (`/verify/[serial]`) so impersonators cannot screenshot or counterfeit the badge on TikTok.

---

## 2. Multi-Platform Distribution

- **Web Browser**: Instant access on any desktop or mobile browser with full SEO & OpenGraph previews for marketing links.
- **Direct Browser Download (Android Priority + iOS)**:
  - **PWA 1-Tap Install**: Native browser install prompt (`beforeinstallprompt`) allowing Android users to download/install TRC straight from Chrome/Samsung/Edge into their phone's app drawer, plus guided iOS Home Screen install and direct `.apk` download support.
- **Play Store & App Store**: Capacitor native mobile wrapper producing signed **Google Play Store (`.aab`/`.apk`)** and **Apple App Store (`.ipa`)** builds from the single unified codebase.

---

## 3. Core Principles

- **Community-first** & **Leadership-driven**
- **Minimal personal information** (frictionless sign-up to maximize countable registered users for advertisers)
- **Creator collaboration** (Affiliate Creator Hub driving traffic to TikTok)
- **Gamified daily engagement** (Missions, Loyalty Points, Streaks, Giveaways, Raffles, Help Queue)
- **Advertiser-optimized** (Top-of-platform live registered member counter + measurable ad impressions & outbound clicks)
- **Cloudflare R2 for media** (photo albums, images, and 2-minute videos, with S3-compatible presigned uploads and automatic Supabase Storage fallback in dev/staging)

---

## 4. Registration & Authentication

- **Required Fields**:
  - `Username`
  - `Password`
- **Strict Privacy & Simplicity Rule**:
  - **No email, phone number, Google, Apple, Facebook, or TikTok OAuth login.**
- **Optional Profile Fields**:
  - Profile photo
  - Birthday (`day/month` only — no birth year)
  - City & Country
  - Bio
  - Social / Business links & TikTok `@handle`

---

## 5. Roles & Permissions Matrix

*(Note: **Patron & Matron** roles have been permanently removed.)*

| Role | Public Presence on TRC | Posting & Engagement | Direct Messaging (DM) | Key Capabilities |
| :--- | :--- | :--- | :--- | :--- |
| **Mumcy Imisi** *(Owner)* | Featured #1 on First Page + Full Official Founder Page | Full posting: photos, photo albums, 2-min videos, Broadcasts | Private 1-on-1 DMs with Leadership, Gifters, Partners & Affiliates | Full platform control: Box Games, Giveaways/Raffles (General & Subscriber-only), Manual Top Gifter updates, Help Queue, Roles, Ads & LIVE Dashboard |
| **Chief Moderators** | Featured on First Page + Individual Profile Page | Post announcements & media; like & comment | **Mumcy Imisi ↔ Chief Moderator** | Manage gifters/members/subscribers, Box Games, Missions, Giveaways & Help Queue |
| **Moderators** | Featured on First Page + Individual Profile Page | Moderate comments, events & announcements; like & comment | **Mumcy Imisi ↔ Moderator** | Moderate feed comments, LIVE community chat, and Box Game rosters |
| **Gifters** | Featured on Home + Gifters Hub + Full Public/Business Profile | **Post content, upload photos, photo albums & 2-min videos** | **Mumcy Imisi ↔ Gifter** | Showcase bio, location, businesses & products; featured on Top Gifter leaderboard |
| **Partners (Sponsors / Advertisers)** | Featured on Home + Partners Hub + Brand/Business Page | **Post promotional photos, albums & 2-min videos** | **Mumcy Imisi ↔ Partner** | Advertise businesses/products, sponsor Box Games/Giveaways/Missions, view live ad analytics |
| **Affiliate Community Owners** | Affiliate Creator Hub + Dedicated Host Page | Manage own Upcoming Box Games, Weekly Schedule, bio & **Community Member Count (number only)** | **Mumcy Imisi ↔ Affiliate Owner** | Promote their TikTok communities with one-click deep-links straight to TikTok |
| **Subscribers** *(Mumcy Imisi's TikTok Subscribers)* | **Subscribers Page List ONLY** (**Picture + TikTok `@username` only** — no individual profile page) | Like & comment on posts; join events & vote | **No DMs** | Exclusive eligibility for **Subscriber-Only Giveaways, Raffles & Special Programs** |
| **Community Members** | Counted in Top Live Registered Users Counter + Clan Passport + `/directory` | Like & comment on posts/albums/videos; register for Box Games & CHASE; vote | **Progressive Member-to-Member DMs** *(Stage 0–4 + Paid Recipient Passes; strictly blocked from Mumcy Imisi & protected roles — see §6.9)* | Join Giveaways & Raffles, earn Loyalty Points via Missions, compete in CHASE/Arena, request support in Help Segment |

---

## 6. Major Features & Modules

### 6.1 Top Advertiser Counter & First Page (Home HQ)
- **Top Live Metrics Header**: Displays **Total Registered Clan Members** prominently at the top of the platform alongside active reach and community impact stats to attract corporate and individual advertisers.
- **Leadership Showcase**: Lists **Mumcy Imisi**, **Chief Moderators**, and **Moderators** right on the First Page — clicking any card opens their profile page.
- **Gifters & Partners Showcase**: Highlights top Gifters (with manual Top Gifter ranking updates) and active Partners/Sponsors.
- **Controlled Media Feed**: Displays **Broadcasts**, **Photo Albums**, **Pictures**, and **2-Minute Short Videos** posted by authorized roles. Community Members engage via **Likes**, **Comments**, and social shares. *(No video livestreaming is hosted inside TRC; LIVE buttons deep-link directly to TikTok.)*

### 6.2 LIVE Dashboard (`/live`)
Companion command screen active alongside TikTok LIVE sessions:
- **Join TikTok LIVE** (one-tap deep-link to Mumcy Imisi's live stream)
- **Register for Box Games**
- **Live Voting** (audience polls & battle round voting)
- **Join Giveaways & Raffles**
- **Community Chat** (moderated public live-room stream; private member-to-member DMs live separately in `/messages` under §6.9 rules)
- **LIVE Announcements**
- **Mission Tracking** & **Loyalty Points** counter
- **Manual Top Gifter Updates & Verified Gifter Tier 0–6** leaderboard

### 6.3 Events, Box Games & Voting (`/battles`)
- **8 Pre-Configured Flagship Box Games**:
  1. **State Box Game** *(Nigerian states competing head-to-head)*
  2. **Church Box Game** *(C&S [Cherubim & Seraphim], CAC [Christ Apostolic Church], CCC [Celestial Church of Christ], plus extensible denominations)*
  3. **Country Box Game** *(Countries competing)*
  4. **Most Beautiful Box Battle**
  5. **Most Handsome Box Battle**
  6. **Football Box Game**
  7. **Akewi Box Battle** *(Traditional Yoruba poetic chant / Ewi showcase)*
  8. **Bible Quiz Box Battle**
- **Dynamic Box Game Builder**: Mumcy Imisi and Chief Moderators can create unlimited new Box Battle formats, custom sign-up fields, schedules, sponsor banners, live voting polls, and winner archives.

### 6.4 Giveaways & Raffles (`/giveaways`)
- **Recharge Card Giveaways**: Admin uploads airtime PINs (MTN, Airtel, Glo, 9mobile) that stay masked until the draw completes and reveal **privately only to the winning user(s)**.
- **Instant Lucky Draws & Cash/Gift Giveaways**: Transparent countdown draws with public winner announcements.
- **Raffles**: Members earn or redeem Raffle Tickets from Mission/Loyalty Points for transparent prize draws.
- **Subscriber-Only Toggle**: Mumcy Imisi can restrict any Giveaway or Raffle exclusively to verified **Subscribers** (or open it to all registered Community Members).

### 6.5 Community Help Segment (`/help`)
- Dedicated **Request for Help** queue where registered members in need submit structured assistance requests.
- Displayed as an organized list (`Pending Review` → `Queued` → `Helped`) managed by Mumcy Imisi and Chief Moderators to drive daily goodwill and return visits.

### 6.6 Mission Center, Loyalty Points & Clan Passport (`/missions`, `/passport`)
- **Mission Center**: Daily check-in streaks, event missions, TikTok engagement tasks, and Sponsored Challenges awarding **Loyalty Points** and **Raffle Tickets**.
- **Clan Passport**: Personalized digital Clan ID card displaying rank, loyalty points, collectible badges, optional day/month birthday, and the **Anti-Copy TRC Seal Generator** for eligible roles.

### 6.7 Subscribers List (`/subscribers`) & Affiliate Creator Hub (`/affiliates`)
- **Subscribers Page**: Clean directory list showing **only Picture + TikTok Username** of Mumcy Imisi's subscribers, plus active Subscriber-Only programs.
- **Affiliate Creator Hub**: Directory of partner TikTok Box Game hosts; clicking an affiliate opens their dedicated TRC page (photo, bio, **community member count as a number**, weekly schedule, upcoming Box Games) with a prominent button taking viewers straight to their **TikTok**.

### 6.8 Advertising & Partner Engine (`/advertise`)
- Built for corporate brands, SMEs, and individuals to advertise on TRC:
  - Self-serve / inquiry media kit showcasing verified registered user counts and engagement metrics.
  - Ad placements: Top/Feed Banners, Partner Business Pages, Sponsored Missions, Sponsored Box Games, Sponsored Giveaways, and Broadcast spotlights.
  - Real-time **Impression & Outbound Click Analytics** driving measurable traffic from TRC to partner websites, WhatsApp Business, Instagram, and TikTok.

### 6.9 Messaging (`/messages`) — Reconciled Member-to-Member Access & Protected-Role Boundaries
- **Supersedes blanket ordinary member prohibition** while strictly preserving protected-role isolation:
  - Ordinary `member` accounts **cannot** initiate DMs to `mumcy_imisi`, `chief_moderator`, `moderator`, `gifter` (privileged staff/protected role), `partner`, or `affiliate` (`private.is_ordinary_member_role`, Postgres/RPC-enforced in `20261298`).
  - Existing authorized Tier 1 leadership/owner relationships (`private.can_dm_pair`) remain fully intact.
- **Progressive Access Stages (`DM_ACCESS_SCORE = PLAYER_LEVEL + 5 × GIFTER_TIER`)**:
  - **Stage 0 (Score < 12)**: Receive & accept/reply only; cannot initiate free new requests.
  - **Stage 1 (12–24)**: Up to 3 new recipient requests per rolling 7 days.
  - **Stage 2 (25–39)**: Up to 10 new recipient requests per rolling 7 days.
  - **Stage 3 (40–59)**: Up to 50 new recipient requests per rolling 30 days.
  - **Stage 4 (60+ AND Player Level ≥ 35 AND Gifter Tier ≥ 3)**: Unrestricted ordinary-member initiation (subject to blocks, cooldowns, mutes & reports).
- **Paid Recipient-Specific DM Passes & Genuine Coin Burn**:
  - Single-recipient (`single_7d` = 100 TRC, `single_permanent` = 350 TRC) and Multi-recipient 5-pack / 10-pack bundles (`bundle5_7d` = 400, `bundle5_permanent` = 1,400, `bundle10_7d` = 700, `bundle10_permanent` = 2,450 TRC, admin-configurable).
  - Ordinary spendable TRC Coin debits to `platform:trc_coin:dm_escrow` upon request and **genuinely burns** to `platform:trc_coin:burned` (`trc_coin_reconcile_supply()` tracks both) only upon recipient acceptance; timed 7-day clocks begin on recipient acceptance, while declines/expiries refund single passes or restore bundle slots. Recipient blocks override all access stages and paid passes.

### 6.10 Social Gaming Expansion Modules (CHASE, Player Level 0–70, Stickers, Gifts, Challenges & Sharing)
- **CHASE (`/chase`, `/arena/[matchId]`)**: Lightweight flat 2P/3P/4P strategic prediction game (7 hot-seat questions per stage; 4P -> 3P -> 2P elimination; Rules A–E: `+2` normal correct, `+6` capture / `-2` hot-seat penalty once per question, `+1` misdirection bonus when ≥2 chasers pick the same alternative wrong answer, coexisting capture + misdirection; `reset_per_stage` default retaining cumulative total; symmetric sudden death; solo practice unranked).
- **Shared Player Identity & Social Graph (`/profile/[username]`, `/feed`, `/directory`, in-game `PlayerProfileDrawer`)**: Extended `public.profiles` (`avatar_url` with `AvatarCropModal`, `education_level`, `profession`, `interests`, optional `age_display`, privacy toggles), public follows (`/api/follows`), private `trc_member_favourites`, configurable `trc_follower_milestones` (`25/100/500/2000`), and `trc_public_activity_events`.
- **Separate Per-Game Leaderboards & Player Level 0–70 (`/leaderboards`)**: Independent weekly/seasonal/all-time standings per game (`chase`, `quiz_arena`, `box_battle`, etc.) via clean-room Glicko-2 (`trc_glicko2_v1`); Level 0 provisional -> Level 1–70 earned strictly via verified match results (coins, gifts, stickers, and followers never affect rank or level).
- **Stickers, Simple Gifts & Gifter Tier 0–6 (`/stickers`, in-match & in-DM)**: `frimousse` local Unicode emoji (`public/emoji-data/en/`) + 57 original TRC Nigerian slang sticker SVGs across 15 categories (`pending_native_review` governance for unverified indigenous terms), permanent pack ownership, gift-a-sticker-pack, 12 simple gifts, and Gifter Tier 0–6 (`0 / 250 / 1,000 / 3,000 / 10,000 / 30,000 / 100,000` eligible TRC gifted, reversed on refunds).
- **Challenge Deep-Links & Accomplishment Sharing (`/challenge/[token]`, `/results/[slug]`)**: 144-bit opaque tokens preserved across username+password `/auth?next=...`, auto-starting Chase/Quiz Arena matches cleanly without open redirects; `next/og` `ImageResponse` cards + Open Graph previews + WhatsApp/X/Telegram/Facebook/Copy/Download/Web Share + honest TikTok PNG+caption export.
