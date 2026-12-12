/** Public people on the shared home. The viewer is not an input. */

export type PublicHomeRole =
  | "mumcy_imisi"
  | "chief_moderator"
  | "moderator"
  | "gifter"
  | string;

export interface PublicHomeProfile {
  id: string;
  username: string;
  display_name: string;
  tiktok_handle: string | null;
  role: PublicHomeRole;
  avatar_url: string | null;
  bio: string | null;
  top_gifter_rank: number | null;
  gifter_coins_manual: number;
}

export interface PublicHomePeople {
  host: PublicHomeProfile | null;
  chiefModerator: PublicHomeProfile | null;
  moderators: PublicHomeProfile[];
  topGifters: PublicHomeProfile[];
}

const ROLE_ORDER: Record<string, number> = {
  mumcy_imisi: 1,
  chief_moderator: 2,
  moderator: 3,
};

function byName(a: PublicHomeProfile, b: PublicHomeProfile) {
  return a.display_name.localeCompare(b.display_name);
}

export function isOfficialPlatformHost(
  profile: Pick<PublicHomeProfile, "username" | "display_name" | "role">
): boolean {
  return (
    profile.role === "mumcy_imisi" &&
    (profile.display_name === "MUMCY IMISI" ||
      profile.username.toLowerCase() === "mumcyimisi")
  );
}

/** Host, her moderators, the chief moderator, and ranked gifters. */
export function selectPublicHomePeople(
  profiles: PublicHomeProfile[]
): PublicHomePeople {
  const leadership = profiles
    .filter(
      (profile) =>
        profile.role === "mumcy_imisi" ||
        profile.role === "chief_moderator" ||
        profile.role === "moderator"
    )
    .sort(
      (a, b) =>
        (isOfficialPlatformHost(b) ? 1 : 0) -
          (isOfficialPlatformHost(a) ? 1 : 0) ||
        (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) ||
        byName(a, b)
    );

  const host =
    leadership.find((profile) => isOfficialPlatformHost(profile)) ??
    leadership.find((profile) => profile.role === "mumcy_imisi") ??
    null;
  const chiefModerator =
    leadership.find((profile) => profile.role === "chief_moderator") ?? null;
  const moderators = leadership.filter(
    (profile) => profile.role === "chief_moderator" || profile.role === "moderator"
  );
  const topGifters = profiles
    .filter((profile) => profile.role === "gifter")
    .sort((a, b) => {
      const rankA = a.top_gifter_rank ?? 9999;
      const rankB = b.top_gifter_rank ?? 9999;
      if (rankA !== rankB) return rankA - rankB;
      return (b.gifter_coins_manual ?? 0) - (a.gifter_coins_manual ?? 0);
    })
    .slice(0, 8);

  return { host, chiefModerator, moderators, topGifters };
}

/** Stable public identity list. Same profiles always produce the same people. */
export function publicHomeIdentity(profiles: PublicHomeProfile[]) {
  const selected = selectPublicHomePeople(profiles);
  const seen = new Set<string>();
  const ordered = [
    selected.host,
    selected.chiefModerator,
    ...selected.moderators,
    ...selected.topGifters,
  ];
  const people = [];
  for (const person of ordered) {
    if (!person || seen.has(person.username)) continue;
    seen.add(person.username);
    people.push({
      username: person.username,
      role: person.role,
      profileHref: `/profile/${person.username}`,
      hasPicture: Boolean(person.avatar_url),
    });
  }
  return people;
}
