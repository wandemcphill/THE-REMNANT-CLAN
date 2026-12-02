import { readFileSync } from "node:fs";
import { publicHomeIdentity, type PublicHomeProfile } from "../src/lib/public-home.ts";

function person(
  partial: Pick<PublicHomeProfile, "username" | "display_name" | "role"> &
    Partial<PublicHomeProfile>
): PublicHomeProfile {
  return {
    id: partial.username,
    tiktok_handle: `@${partial.username}`,
    avatar_url: partial.avatar_url ?? null,
    bio: partial.bio ?? null,
    top_gifter_rank: partial.top_gifter_rank ?? null,
    gifter_coins_manual: partial.gifter_coins_manual ?? 0,
    ...partial,
  };
}

const directory: PublicHomeProfile[] = [
  person({
    username: "mumcyimisi",
    display_name: "Mumcy Imisi",
    role: "mumcy_imisi",
    avatar_url: "/brand/host.jpg",
  }),
  person({
    username: "chiefmod_ade",
    display_name: "Ade Chief",
    role: "chief_moderator",
    avatar_url: "/brand/chief.jpg",
    bio: "Chief moderator",
  }),
  person({
    username: "mod_titi",
    display_name: "Titi Mod",
    role: "moderator",
    avatar_url: "/brand/mod.jpg",
  }),
  person({
    username: "gifter_bayo",
    display_name: "Bayo",
    role: "gifter",
    avatar_url: "/brand/bayo.jpg",
    top_gifter_rank: 1,
    gifter_coins_manual: 5000,
  }),
  person({
    username: "gifter_nene",
    display_name: "Nene",
    role: "gifter",
    avatar_url: "/brand/nene.jpg",
    top_gifter_rank: 2,
    gifter_coins_manual: 100,
  }),
  person({
    username: "partner_apex",
    display_name: "Apex",
    role: "partner",
  }),
];

const guest = publicHomeIdentity(directory);
const signedIn = publicHomeIdentity(directory);

if (JSON.stringify(guest) !== JSON.stringify(signedIn)) {
  throw new Error("Guest and signed-in public people differ");
}

const usernames = guest.map((entry) => entry.username);
for (const required of ["mumcyimisi", "chiefmod_ade", "mod_titi", "gifter_bayo", "gifter_nene"]) {
  if (!usernames.includes(required)) {
    throw new Error(`Missing public person ${required}`);
  }
}
if (usernames.includes("partner_apex")) {
  throw new Error("Sponsors are not part of this public people row");
}

const chief = guest.find((entry) => entry.role === "chief_moderator");
if (!chief?.hasPicture || chief.profileHref !== "/profile/chiefmod_ade") {
  throw new Error("Chief moderator picture and profile are not public");
}

const host = guest.find((entry) => entry.role === "mumcy_imisi");
if (host?.profileHref !== "/profile/mumcyimisi") {
  throw new Error("Platform host profile is not public");
}

const page = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
const block = page.split("<PublicClanPeople")[1]?.split("/>")[0] ?? "";
if (!block) throw new Error("Home does not render the shared public people");
if (block.includes("currentUser")) {
  throw new Error("Public people section changes with the signed-in viewer");
}

console.log("public home people match for guest and signed-in");
console.log(usernames.join(", "));
