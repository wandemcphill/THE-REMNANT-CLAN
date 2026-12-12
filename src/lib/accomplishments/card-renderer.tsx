import { ImageResponse } from "next/og";
import { resolvePublicMediaUrl, withPublicProfileColumns } from "@/lib/public-profile";
import { DEFAULT_GIFTER_TIER_RULES } from "@/lib/progression/gifter-tier";
import { createClient } from "@/lib/supabase/server";

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

export interface PublicAccomplishmentRow {
  id: string;
  share_slug: string;
  user_id: string;
  game_type: string | null;
  accomplishment_type: string;
  title: string;
  subtitle: string | null;
  stats_snapshot: Record<string, unknown>;
  is_public: boolean;
  share_clicks: number;
  achieved_at: string;
}

export interface PublicAccomplishmentOwner {
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  player_level: number;
  gifter_tier: number;
  is_verified: boolean;
}

const GAME_LABELS: Record<string, string> = {
  chase: "CHASE",
  quiz_arena: "Naija Quiz Arena",
  quiz_game_show: "Live Quiz Show",
  penalty_clash: "Penalty Clash",
  dice_race: "Dice Race",
  drop_zone: "Drop Zone",
  roll_and_drop: "Roll & Drop",
};

export function formatGameLabel(gameType: string | null): string {
  if (!gameType) return "The Remnant Clan";
  return GAME_LABELS[gameType] ?? gameType.replace(/_/g, " ").toUpperCase();
}

export async function loadPublicAccomplishment(slug: string): Promise<{
  accomplishment: PublicAccomplishmentRow;
  owner: PublicAccomplishmentOwner;
} | null> {
  const cleanSlug = slug.trim();
  if (!cleanSlug) return null;

  const supabase = await createClient();
  const { data: acc } = await supabase
    .from("trc_accomplishments")
    .select(
      "id, share_slug, user_id, game_type, accomplishment_type, title, subtitle, stats_snapshot, is_public, share_clicks, achieved_at",
    )
    .eq("share_slug", cleanSlug)
    .maybeSingle();

  if (!acc) return null;

  const { data: prof } = await withPublicProfileColumns((cols) =>
    supabase
      .from("profiles")
      .select(cols)
      .eq("id", acc.user_id)
      .maybeSingle(),
  );

  if (!prof) return null;

  const row = prof as unknown as Record<string, unknown>;
  const photoFlagged = Boolean(row.profile_photo_flagged);
  const rawAvatar =
    !photoFlagged && typeof row.avatar_url === "string" ? row.avatar_url : null;

  return {
    accomplishment: acc as unknown as PublicAccomplishmentRow,
    owner: {
      username: String(row.username ?? "player"),
      display_name: typeof row.display_name === "string" ? row.display_name : null,
      avatar_url: resolvePublicMediaUrl(rawAvatar),
      player_level: Number(row.player_level ?? 0),
      gifter_tier: Number(row.gifter_tier ?? 0),
      is_verified: Boolean(row.is_verified),
    },
  };
}

async function resolveSafeAvatarDataUri(
  avatarUrl: string | null,
  origin?: string,
): Promise<string | null> {
  if (!avatarUrl) return null;
  const resolved =
    avatarUrl.startsWith("/") && origin
      ? `${origin.replace(/\/+$/, "")}${avatarUrl}`
      : avatarUrl;
  if (!/^https:\/\//i.test(resolved) && !/^http:\/\//i.test(resolved)) {
    return null;
  }
  try {
    const res = await fetch(resolved, {
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.startsWith("image/") || contentType.includes("svg")) {
      return null;
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength > 512_000) return null;
    const base64 = Buffer.from(buf).toString("base64");
    return `data:${contentType};base64,${base64}`;
  } catch {
    return null;
  }
}

export async function renderAccomplishmentCardImage(
  slug: string,
  origin?: string,
): Promise<ImageResponse> {
  const loaded = await loadPublicAccomplishment(slug);

  if (!loaded) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            alignItems: "center",
            background: "linear-gradient(135deg, #09090b 0%, #1c1917 100%)",
            color: "#fef3c7",
            fontFamily: "sans-serif",
            padding: 48,
          }}
        >
          <div style={{ display: "flex", fontSize: 28, fontWeight: 700, color: "#f59e0b" }}>
            THE REMNANT CLAN
          </div>
          <div style={{ display: "flex", fontSize: 44, fontWeight: 800, marginTop: 16 }}>
            Verified Achievement Card
          </div>
        </div>
      ),
      { width: CARD_WIDTH, height: CARD_HEIGHT },
    );
  }

  const { accomplishment, owner } = loaded;
  const gameLabel = formatGameLabel(accomplishment.game_type);
  const avatarDataUri = await resolveSafeAvatarDataUri(owner.avatar_url, origin);
  const gifterBadge =
    DEFAULT_GIFTER_TIER_RULES[owner.gifter_tier] ?? DEFAULT_GIFTER_TIER_RULES[0];
  const dateStr = new Date(accomplishment.achieved_at).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const statsEntries: Array<{ label: string; value: string }> = [];
  const snap = accomplishment.stats_snapshot ?? {};
  if (typeof snap.score === "number") {
    statsEntries.push({ label: "Score", value: String(snap.score) });
  }
  if (typeof snap.rank === "number") {
    statsEntries.push({ label: "Placement", value: `#${snap.rank}` });
  }
  if (typeof snap.captures === "number") {
    statsEntries.push({ label: "Captures", value: String(snap.captures) });
  }
  const rawRating =
    typeof snap.ratingAfter === "number"
      ? snap.ratingAfter
      : typeof snap.rating === "number"
        ? snap.rating
        : null;
  if (rawRating !== null) {
    statsEntries.push({ label: "Rating", value: String(Math.round(rawRating)) });
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "linear-gradient(135deg, #09090b 0%, #18181b 55%, #271a08 100%)",
          color: "#fafafa",
          fontFamily: "sans-serif",
          padding: 52,
          border: "4px solid #f59e0b",
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: "#f59e0b",
                color: "#09090b",
                borderRadius: 12,
                padding: "8px 18px",
                fontSize: 20,
                fontWeight: 800,
                letterSpacing: 1.5,
              }}
            >
              THE REMNANT CLAN
            </div>
            <div
              style={{
                display: "flex",
                backgroundColor: "rgba(245, 158, 11, 0.14)",
                border: "1px solid rgba(245, 158, 11, 0.45)",
                color: "#fcd34d",
                borderRadius: 12,
                padding: "8px 16px",
                fontSize: 18,
                fontWeight: 700,
              }}
            >
              {gameLabel}
            </div>
          </div>
          <div style={{ display: "flex", fontSize: 18, color: "#a1a1aa", fontWeight: 600 }}>
            Verified · {dateStr}
          </div>
        </div>

        {/* Center Hero */}
        <div style={{ display: "flex", alignItems: "center", gap: 36, marginTop: 12 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 152,
              height: 152,
              borderRadius: 999,
              border: "4px solid #f59e0b",
              backgroundColor: "#27272a",
              overflow: "hidden",
              flexShrink: 0,
            }}
          >
            {avatarDataUri ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarDataUri}
                alt={owner.username}
                width={152}
                height={152}
                style={{ objectFit: "cover", width: 152, height: 152 }}
              />
            ) : (
              <div
                style={{
                  display: "flex",
                  fontSize: 54,
                  fontWeight: 800,
                  color: "#fcd34d",
                }}
              >
                {owner.username.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <div style={{ display: "flex", fontSize: 28, fontWeight: 700, color: "#fde68a" }}>
                {owner.display_name || `@${owner.username}`}
              </div>
              <div style={{ display: "flex", fontSize: 20, color: "#a1a1aa" }}>
                @{owner.username}
              </div>
            </div>

            <div
              style={{
                display: "flex",
                fontSize: 48,
                fontWeight: 900,
                color: "#ffffff",
                marginTop: 10,
                lineHeight: 1.12,
              }}
            >
              {accomplishment.title}
            </div>

            {accomplishment.subtitle && (
              <div style={{ display: "flex", fontSize: 22, color: "#d4d4d8", marginTop: 10 }}>
                {accomplishment.subtitle}
              </div>
            )}
          </div>
        </div>

        {/* Footer stats & badges */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid rgba(255,255,255,0.12)",
            paddingTop: 22,
          }}
        >
          <div style={{ display: "flex", gap: 16 }}>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                backgroundColor: "#18181b",
                border: "1px solid rgba(245, 158, 11, 0.35)",
                borderRadius: 14,
                padding: "10px 20px",
              }}
            >
              <div style={{ display: "flex", fontSize: 13, color: "#a1a1aa" }}>PLAYER LEVEL</div>
              <div style={{ display: "flex", fontSize: 24, fontWeight: 800, color: "#fcd34d" }}>
                Lv. {owner.player_level}
              </div>
            </div>

            {owner.gifter_tier > 0 && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  backgroundColor: "#18181b",
                  border: "1px solid rgba(245, 158, 11, 0.35)",
                  borderRadius: 14,
                  padding: "10px 20px",
                }}
              >
                <div style={{ display: "flex", fontSize: 13, color: "#a1a1aa" }}>GIFTER TIER</div>
                <div style={{ display: "flex", fontSize: 22, fontWeight: 800, color: "#fbbf24" }}>
                  {gifterBadge.badgeName}
                </div>
              </div>
            )}

            {statsEntries.slice(0, 3).map((stat) => (
              <div
                key={stat.label}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  backgroundColor: "#18181b",
                  border: "1px solid rgba(255,255,255,0.12)",
                  borderRadius: 14,
                  padding: "10px 20px",
                }}
              >
                <div style={{ display: "flex", fontSize: 13, color: "#a1a1aa" }}>
                  {stat.label.toUpperCase()}
                </div>
                <div style={{ display: "flex", fontSize: 24, fontWeight: 800, color: "#ffffff" }}>
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", fontSize: 18, color: "#f59e0b", fontWeight: 700 }}>
            theremnantclan.com/results/{accomplishment.share_slug}
          </div>
        </div>
      </div>
    ),
    { width: CARD_WIDTH, height: CARD_HEIGHT },
  );
}
