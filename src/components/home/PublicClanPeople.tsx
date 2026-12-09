import Link from "next/link";
import { CheckCircle2, Heart, Shield, Users } from "lucide-react";
import { ROLE_META } from "@/lib/clan-config";
import {
  publicHomeIdentity,
  selectPublicHomePeople,
  type PublicHomeProfile,
} from "@/lib/public-home";
import type { ClanRole } from "@/types/database";

interface PublicClanPeopleProps {
  profiles: PublicHomeProfile[];
  founderName: string;
  founderHandle: string;
  founderFollowers: string;
  founderLikes: string;
  founderAvatarUrl?: string | null;
}

function Portrait({
  name,
  avatarUrl,
  className,
}: {
  name: string;
  avatarUrl: string | null;
  className: string;
}) {
  return (
    <div
      className={`shrink-0 overflow-hidden rounded-2xl border border-amber-400/45 bg-zinc-900 ${className}`}
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center font-black text-amber-200">
          {name.slice(0, 2).toUpperCase()}
        </div>
      )}
    </div>
  );
}

function HostMedallion({ name, avatarUrl }: { name: string; avatarUrl: string | null }) {
  return (
    <div className="relative mx-auto sm:mx-0 h-44 w-44 sm:h-52 sm:w-52 shrink-0">
      <div className="absolute -inset-3 rounded-full bg-amber-400/20 blur-xl" />
      <div className="absolute inset-0 rounded-full bg-[conic-gradient(from_140deg,#f8e7b0,#e6b953,#8a5a12,#f3d48a,#e6b953)] p-[3px] shadow-[0_0_36px_rgba(230,185,83,0.45)]">
        <div className="h-full w-full rounded-full bg-[#120c08] p-1.5">
          <div className="h-full w-full overflow-hidden rounded-full border border-amber-200/40 bg-zinc-900">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrl}
                alt={`${name}, platform host`}
                className="h-full w-full object-cover object-top"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-4xl font-black text-amber-200">
                {name.slice(0, 2).toUpperCase()}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PublicClanPeople({
  profiles,
  founderName,
  founderHandle,
  founderFollowers,
  founderLikes,
  founderAvatarUrl,
}: PublicClanPeopleProps) {
  const people = selectPublicHomePeople(profiles);
  const identity = publicHomeIdentity(profiles);
  const roster = identity.map((person) => person.username).join(" ");
  const host = people.host;
  const hostName = host?.display_name || founderName;
  const hostHandle = host?.tiktok_handle || founderHandle;
  const hostAvatar = host?.avatar_url || founderAvatarUrl || null;
  const otherModerators = people.moderators.filter(
    (moderator) => moderator.username !== people.chiefModerator?.username
  );

  return (
    <section className="space-y-4" data-public-home="people" data-public-roster={roster}>
      <div>
        <p className="trc-eyebrow inline-flex items-center gap-1.5">
          <Shield className="h-3.5 w-3.5" /> On the platform
        </p>
        <h2 className="mt-1 font-display text-xl font-bold text-white">
          {founderName} and her moderators
        </h2>
        <p className="mt-1 text-sm text-zinc-300">
          These profiles stay open. You can read them before you create an account.
        </p>
      </div>

      <HostShowcase
        href={host ? `/profile/${host.username}` : null}
        name={hostName}
        handle={hostHandle}
        avatarUrl={hostAvatar}
        followers={founderFollowers}
        likes={founderLikes}
        connected={Boolean(host)}
      />

      <div className="trc-card rounded-3xl p-4 sm:p-5">
        <p className="trc-eyebrow">Moderators</p>
        <div className="mt-3">
          {people.chiefModerator ? (
            <Link
              href={`/profile/${people.chiefModerator.username}`}
              className="trc-row block transition hover:border-amber-400/40"
            >
              <PersonRow
                name={people.chiefModerator.display_name}
                handle={
                  people.chiefModerator.tiktok_handle ||
                  `@${people.chiefModerator.username}`
                }
                role="chief_moderator"
                avatarUrl={people.chiefModerator.avatar_url}
                portraitClass="h-12 w-12"
              />
              {people.chiefModerator.bio && (
                <p className="mt-2 line-clamp-2 text-sm text-zinc-300">
                  {people.chiefModerator.bio}
                </p>
              )}
            </Link>
          ) : (
            <div className="trc-empty mb-2">
              <p className="text-sm text-zinc-300">
                The chief moderator&apos;s picture and profile appear here for everyone.
              </p>
            </div>
          )}
          {otherModerators.map((moderator) => (
            <Link
              key={moderator.id}
              href={`/profile/${moderator.username}`}
              className="trc-row block transition hover:border-amber-400/40"
            >
              <PersonRow
                name={moderator.display_name}
                handle={moderator.tiktok_handle || `@${moderator.username}`}
                role={moderator.role}
                avatarUrl={moderator.avatar_url}
                portraitClass="h-11 w-11"
              />
            </Link>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="font-display text-lg font-bold text-white">Top gifters</h3>
        {people.topGifters.length === 0 ? (
          <div className="trc-empty">
            <p className="text-sm text-zinc-200">
              Top gifters will appear here when the clan names them. Their profiles stay public.
            </p>
          </div>
        ) : (
          <div className="trc-card rounded-3xl p-4 sm:p-5">
            {people.topGifters.map((gifter) => (
              <Link
                key={gifter.id}
                href={`/profile/${gifter.username}`}
                className="trc-row flex items-center transition hover:border-amber-400/40"
              >
                <PersonRow
                  name={gifter.display_name}
                  handle={gifter.tiktok_handle || `@${gifter.username}`}
                  role="gifter"
                  avatarUrl={gifter.avatar_url}
                  portraitClass="h-11 w-11"
                  rank={gifter.top_gifter_rank}
                />
              </Link>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function HostShowcase({
  href,
  name,
  handle,
  avatarUrl,
  followers,
  likes,
  connected,
}: {
  href: string | null;
  name: string;
  handle: string;
  avatarUrl: string | null;
  followers: string;
  likes: string;
  connected: boolean;
}) {
  const body = (
    <div className="flex flex-col items-center gap-5 p-6 sm:flex-row sm:items-center sm:gap-8 sm:p-8">
      <HostMedallion name={name} avatarUrl={avatarUrl} />
      <div className="min-w-0 text-center sm:text-left">
        <p className="trc-eyebrow">Platform host</p>
        <div className="mt-1 flex items-center justify-center gap-2 sm:justify-start">
          <h3 className="font-display text-3xl font-bold tracking-tight text-white">{name}</h3>
          <CheckCircle2 className="h-5 w-5 shrink-0 text-amber-400" />
        </div>
        <p className="mt-1 text-sm text-zinc-300">{handle}</p>
        <p className="mt-3 text-sm text-zinc-200">
          <Users className="inline h-3.5 w-3.5 text-amber-300" /> {followers} followers
          <span className="mx-2 text-zinc-600">·</span>
          <Heart className="inline h-3.5 w-3.5 text-rose-400" /> {likes} likes
        </p>
        <p className="mt-2 text-sm text-zinc-300">
          {connected
            ? "Open her clan profile. It stays public for guests and members."
            : "Her clan profile appears here when the directory is connected."}
        </p>
      </div>
    </div>
  );
  const className =
    "trc-card block rounded-3xl border-amber-400/55";
  if (!href) return <article className={className}>{body}</article>;
  return (
    <Link href={href} className={`${className} transition hover:border-amber-300/80`}>
      {body}
    </Link>
  );
}

function PersonRow({
  name,
  handle,
  role,
  avatarUrl,
  portraitClass,
  rank,
}: {
  name: string;
  handle: string;
  role: string;
  avatarUrl: string | null;
  portraitClass: string;
  rank?: number | null;
}) {
  const meta = ROLE_META[role as ClanRole];
  return (
    <div className="flex items-center gap-3.5">
      <Portrait name={name} avatarUrl={avatarUrl} className={portraitClass} />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="truncate font-bold text-white">{name}</span>
          <CheckCircle2 className="h-4 w-4 shrink-0 text-amber-400" />
        </div>
        <p className="text-sm text-zinc-300 truncate">{handle}</p>
        <p className="mt-1 text-sm text-amber-200">
          {rank ? `#${rank} ` : ""}
          {meta?.label || role}
        </p>
      </div>
    </div>
  );
}
