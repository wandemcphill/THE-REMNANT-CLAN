import Link from "next/link";
import { ArrowLeft, Gamepad2, ShieldAlert, Sparkles, Monitor, Users, Trophy } from "lucide-react";
import { PageFrame } from "@/components/layout/PageChrome";
import { GameArtworkPlate } from "@/components/games/GameArtworkPlate";
import type { GameVisualKey } from "@/lib/products/catalog";

export type PublicPreviewGameKey = "danfo" | "japa" | "penalty-clash";

interface PreviewSpec {
  visualKey: GameVisualKey;
  eyebrow: string;
  title: string;
  tagline: string;
  description: string;
  adultOnly18Plus: boolean;
  desktopRecommended: boolean;
  badges: readonly string[];
  highlights: readonly { title: string; detail: string }[];
  modes: readonly string[];
  accessNote: string;
}

const PREVIEW_SPECS: Record<PublicPreviewGameKey, PreviewSpec> = {
  danfo: {
    visualKey: "danfo",
    eyebrow: "TRC 3D Lagos Transport Sim",
    title: "TRC Danfo",
    tagline: "Build a Lagos commercial transport empire from Keke & Korope to Yellow Danfo and BRT.",
    description:
      "Drive authentic Lagos vehicles across Ojota, Maryland, Yaba, Third Mainland Bridge, and Lagos Island. Pick up animated commuters at busy motor parks, negotiate fares with your conductor, manage fuel & maintenance, and climb seasonal profit rankings.",
    adultOnly18Plus: false,
    desktopRecommended: false,
    badges: ["3D WebGL Lagos World", "White Korope · Yellow Danfo · Keke", "Cloud Career & Rankings", "All Ages (Account Required)"],
    highlights: [
      {
        title: "Authentic Commercial Fleet",
        detail: "Start with a Keke Napep or White Korope minibus, upgrade to a Yellow Lagos Danfo, and unlock full City Transit buses at Lagos dealerships.",
      },
      {
        title: "Living Lagos Streets",
        detail: "Animated Nigerian commuters, conductors, market traders, mechanics, and LASTMA checkpoints populate real mainland and island corridors.",
      },
      {
        title: "Career Economy & Duels",
        detail: "Track daily float, bank savings, cargo contracts, outdoor billboards, and seasonal TRC profit leaderboards tied to your account.",
      },
    ],
    modes: ["Open-World Lagos Career", "Passenger Boarding & Fare Collection", "Cargo & Charter Runs", "Seasonal Profit Leaderboards"],
    accessNote:
      "Sign in or create a free TRC account to launch TRC Danfo and save your vehicles, cash, and rankings. No 18+ age check is required for TRC Danfo.",
  },
  japa: {
    visualKey: "japa",
    eyebrow: "TRC 18+ Living World Simulator",
    title: "JAPA",
    tagline: "Live, work, hustle, and build your story across Lagos, London, and Atlanta.",
    description:
      "JAPA is The Remnant Clan's 3D human life simulator with server-authoritative progression. Walk busy Nigerian neighbourhoods, drive Lagos Koropes, Danfos, and Kekes, furnish interiors, build relationships, launch ventures, and navigate real consequences.",
    adultOnly18Plus: true,
    desktopRecommended: true,
    badges: ["18+ Adult Gameplay", "Desktop Keyboard & WebGL2", "Lagos · London · Atlanta", "Server-Authoritative World"],
    highlights: [
      {
        title: "Explore Three Connected Cities",
        detail: "Start on Surulere and Lagos streets with enterable compounds, shops, and offices, then expand your life across London and Atlanta.",
      },
      {
        title: "Real Characters & Vehicles",
        detail: "Interactive 3D characters, animated street pedestrians, and authentic Nigerian commercial and private vehicles with interiors you can walk inside.",
      },
      {
        title: "One-Time Central 18+ Check",
        detail: "Gameplay requires a TRC account and a single private date-of-birth confirmation (reused automatically across JAPA and Connections — never asked twice).",
      },
    ],
    modes: ["Lagos Mainland & Island District", "London & Atlanta Relocation", "Interiors, Careers & Ventures", "Relationships, Quests & Consequences"],
    accessNote:
      "You can explore this preview freely without signing in or entering your age. Live JAPA gameplay requires a TRC account, a one-time central 18+ confirmation, and WebGL2 support.",
  },
  "penalty-clash": {
    visualKey: "penalty-clash",
    eyebrow: "TRC Arena 3D Football Shootout",
    title: "Penalty Clash",
    tagline: "Step up to the spot under stadium floodlights — 3D motion-captured kicks, dives, and head-to-head shootouts.",
    description:
      "Face AI keepers, challenge TRC friends in private rooms, or battle through live knockout tournaments. Read the keeper's lean, bend shots into the top corner, and dive for match-winning saves inside a full 3D night stadium.",
    adultOnly18Plus: false,
    desktopRecommended: false,
    badges: ["3D Stadium & Skinned Footballers", "Solo · Friends · Tournaments", "Full Broadcast & Low-Data 3D", "All Ages (Account Required)"],
    highlights: [
      {
        title: "Motion-Driven 3D Shootouts",
        detail: "Real 65-bone skinned shooter and goalkeeper characters with dedicated penalty kick, dive left/right, body block, and high-leap save animations.",
      },
      {
        title: "Play Anywhere — Full or Low-Data 3D",
        detail: "Automatic data-saver friendly 3D rendering keeps controls sharp on mobile and desktop without downgrading to static screens.",
      },
      {
        title: "Rooms, Career & Tournaments",
        detail: "Create private friend rooms, join TRC tournaments, and track your shootout stats across seasons.",
      },
    ],
    modes: ["Quick Match vs AI", "Private Friend Challenge Rooms", "Knockout Tournaments", "Live Match Spectating"],
    accessNote:
      "Sign in or create a free TRC account to step onto the pitch, create rooms, or join matches. No 18+ age check is required for Penalty Clash.",
  },
};

export function PublicGamePreviewPage({
  game,
  returnPath,
  subrouteLabel,
}: {
  game: PublicPreviewGameKey;
  returnPath: string;
  subrouteLabel?: string;
}) {
  const spec = PREVIEW_SPECS[game];
  const loginHref = `/auth?mode=login&next=${encodeURIComponent(returnPath)}`;
  const registerHref = `/auth?mode=register&next=${encodeURIComponent(returnPath)}`;

  return (
    <PageFrame width="wide">
      <div className="space-y-8 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/games"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--trc-ink-muted)] transition hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All TRC Games
          </Link>
          <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            Public Game Preview
          </span>
        </div>

        <section className="trc-sheet overflow-hidden rounded-3xl border border-white/10">
          <div className="grid gap-0 lg:grid-cols-12">
            <div className="relative flex flex-col justify-between bg-neutral-950/60 lg:col-span-5">
              <GameArtworkPlate gameId={spec.visualKey} />
              <div className="space-y-2 border-t border-white/10 p-5">
                <div className="flex flex-wrap gap-2">
                  {spec.badges.map((badge) => (
                    <span
                      key={badge}
                      className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-neutral-200"
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between space-y-6 p-6 sm:p-8 lg:col-span-7">
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-300">
                  {spec.eyebrow}
                </p>
                <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
                  {spec.title}
                </h1>
                {subrouteLabel && (
                  <p className="inline-flex items-center gap-2 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-1.5 text-xs font-medium text-sky-200">
                    <Sparkles className="h-3.5 w-3.5" />
                    You opened a direct link ({subrouteLabel}). Sign in to jump straight back there.
                  </p>
                )}
                <p className="text-base font-medium text-neutral-100">{spec.tagline}</p>
                <p className="text-sm leading-relaxed text-[var(--trc-ink-muted)]">
                  {spec.description}
                </p>
              </div>

              {(spec.adultOnly18Plus || spec.desktopRecommended) && (
                <div className="flex flex-wrap gap-3">
                  {spec.adultOnly18Plus && (
                    <div className="inline-flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-200">
                      <ShieldAlert className="h-4 w-4 shrink-0" />
                      18+ Adult Gameplay · Central age check required only when you play
                    </div>
                  )}
                  {spec.desktopRecommended && (
                    <div className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-neutral-200">
                      <Monitor className="h-4 w-4 shrink-0" />
                      Built for Desktop Keyboard + WebGL2
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-3">
                <div className="flex flex-wrap gap-3">
                  <Link
                    href={loginHref}
                    className="trc-gold-btn inline-flex min-h-11 items-center gap-2 rounded-xl px-6 text-sm font-bold"
                  >
                    <Gamepad2 className="h-4 w-4" />
                    Sign in to Play {spec.title}
                  </Link>
                  <Link
                    href={registerHref}
                    className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-5 text-sm font-semibold text-white transition hover:bg-white/10"
                  >
                    Create Free TRC Account
                  </Link>
                </div>
                <p className="text-xs text-[var(--trc-ink-muted)]">{spec.accessNote}</p>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          {spec.highlights.map((item) => (
            <article
              key={item.title}
              className="trc-sheet rounded-2xl border border-white/10 p-5 space-y-2"
            >
              <h2 className="text-base font-bold text-white">{item.title}</h2>
              <p className="text-sm leading-relaxed text-[var(--trc-ink-muted)]">{item.detail}</p>
            </article>
          ))}
        </section>

        <section className="trc-sheet rounded-2xl border border-white/10 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-300">
                <Trophy className="h-4 w-4" />
                Included Game Modes
              </div>
              <div className="flex flex-wrap gap-2">
                {spec.modes.map((mode) => (
                  <span
                    key={mode}
                    className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs font-medium text-neutral-200"
                  >
                    {mode}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/ludo/computer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3.5 py-2 text-xs font-semibold text-neutral-200 hover:bg-white/5"
              >
                <Users className="h-3.5 w-3.5" />
                Try Instant Guest Play: Ludo vs AI
              </Link>
              <Link
                href="/games/whot-arena"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3.5 py-2 text-xs font-semibold text-neutral-200 hover:bg-white/5"
              >
                WHOT 3D Lounge
              </Link>
            </div>
          </div>
        </section>
      </div>
    </PageFrame>
  );
}
