import Link from "next/link";
import { CheckCircle2, Heart, Shield, Users } from "lucide-react";
import { ROLE_META } from "@/lib/clan-config";
import { EmptyState } from "@/components/ui/StatePrimitives";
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
      className={`shrink-0 overflow-hidden rounded-2xl border border-[var(--trc-border-strong)] bg-[var(--trc-surface-elevated)] ${className}`}
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center font-black text-[var(--trc-blue)]">
          {name.slice(0, 2).toUpperCase()}
        </div>
      )}
    </div>
  );
}

function HostMedallion({ name, avatarUrl }: { name: string; avatarUrl: string | null }) {
  return (
    <div className="relative mx-auto sm:mx-0 h-44 w-44 sm:h-52 sm:w-52 shrink-0">
      <div className="absolute -inset-3 rounded-full bg-[var(--trc-blue-soft)] blur-xl" />
      <div className="absolute inset-0 rounded-full bg-[conic-gradient(from_140deg,var(--trc-blue),var(--trc-flame),#d4a23c,var(--trc-blue))] p-[3px] shadow-md">
        <div className="h-full w-full rounded-full bg-[var(--trc-surface)] p-1.5">
          <div className="h-full w-full overflow-hidden rounded-full border border-[var(--trc-border-strong)] bg-[var(--trc-surface-elevated)]">
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={avatarUrl}
                alt={`${name}, platform host`}
                className="h-full w-full object-cover object-top"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-4xl font-black text-[var(--trc-blue)]">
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
        <h2 className="trc-editorial-title mt-1 text-xl sm:text-2xl font-bold text-[var(--trc-ink)]">
          {founderName} and her moderators
        </h2>
        <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">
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

      <div className="trc-sheet rounded-2xl p-4 sm:p-5">
        <p className="trc-eyebrow">Moderators</p>
        <div className="trc-hairline-list mt-2">
          {people.chiefModerator ? (
            <Link
              href={`/profile/${people.chiefModerator.username}`}
              className="trc-hairline-item flex-col !items-start transition"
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
                <p className="mt-1 line-clamp-2 text-sm text-[var(--trc-ink-soft)]">
                  {people.chiefModerator.bio}
                </p>
              )}
            </Link>
          ) : (
            <EmptyState
              variant="inline"
              title="Chief moderator not named yet"
              description="The chief moderator's picture and profile appear here for everyone."
            />
          )}
          {otherModerators.map((moderator) => (
            <Link
              key={moderator.id}
              href={`/profile/${moderator.username}`}
              className="trc-hairline-item transition"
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
        <h3 className="trc-editorial-title text-lg font-bold text-[var(--trc-ink)]">Top gifters</h3>
        {people.topGifters.length === 0 ? (
          <EmptyState
            title="No top gifters named yet"
            description="Top gifters will appear here when the clan names them. Their profiles stay public."
          />
        ) : (
          <div className="trc-sheet rounded-2xl px-4 sm:px-5 py-1">
            <div className="trc-hairline-list">
              {people.topGifters.map((gifter) => (
                <Link
                  key={gifter.id}
                  href={`/profile/${gifter.username}`}
                  className="trc-hairline-item transition"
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
    <div className="flex flex-col items-center gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:gap-8 sm:p-7">
      <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center sm:gap-6 min-w-0">
        <HostMedallion name={name} avatarUrl={avatarUrl} />
        <div className="min-w-0 text-center sm:text-left">
          <p className="trc-eyebrow">Platform host</p>
          <div className="mt-1 flex items-center justify-center gap-2 sm:justify-start">
            <h3 className="trc-editorial-title text-3xl font-bold tracking-tight text-[var(--trc-ink)]">{name}</h3>
            <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--trc-blue)]" />
          </div>
          <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">{handle}</p>
          <p className="mt-3 text-sm text-[var(--trc-ink-soft)]">
            <Users className="inline h-3.5 w-3.5 text-[var(--trc-blue)]" /> {followers} followers
            <span className="mx-2 text-[var(--trc-ink-muted)]">·</span>
            <Heart className="inline h-3.5 w-3.5 text-[var(--trc-flame)]" /> {likes} likes
          </p>
          <p className="mt-2 text-sm text-[var(--trc-ink-muted)]">
            {connected
              ? "Official creator & daily show host."
              : "Her public profile appears here when the directory is connected."}
          </p>
        </div>
      </div>
      {href ? (
        <span className="trc-btn-quiet shrink-0 whitespace-nowrap">
          View Host Profile →
        </span>
      ) : null}
    </div>
  );
  const className =
    "trc-sheet trc-texture-adire block rounded-2xl border-[var(--trc-border-strong)]";
  if (!href) return <article className={className}>{body}</article>;
  return (
    <Link href={href} className={`${className} transition hover:border-[var(--trc-blue)]`}>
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
          <span className="truncate font-bold text-[var(--trc-ink)]">{name}</span>
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--trc-blue)]" />
        </div>
        <p className="text-sm text-[var(--trc-ink-muted)] truncate">{handle}</p>
        <p className="mt-1 text-sm font-medium text-[var(--trc-blue)]">
          {rank ? `#${rank} ` : ""}
          {meta?.label || role}
        </p>
      </div>
    </div>
  );
}
