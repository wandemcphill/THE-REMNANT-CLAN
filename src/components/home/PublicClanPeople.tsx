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
        <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-200">
          <Shield className="h-4 w-4" /> On the platform
        </p>
        <h2 className="text-xl font-extrabold text-white">
          {founderName} and her moderators
        </h2>
        <p className="mt-1 text-sm text-zinc-300">
          These profiles stay open. You can read them before you create an account.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {host ? (
          <Link
            href={`/profile/${host.username}`}
            className="trc-card-glow rounded-2xl p-4 border-amber-400/50 hover:-translate-y-0.5 transition"
          >
            <PersonRow
              name={hostName}
              handle={hostHandle}
              role="mumcy_imisi"
              avatarUrl={hostAvatar}
              portraitClass="h-20 w-20"
            />
            <p className="mt-3 text-sm text-zinc-300">
              <Users className="inline h-3.5 w-3.5 text-amber-300" /> {founderFollowers}{" "}
              followers
              <span className="mx-2 text-zinc-600">·</span>
              <Heart className="inline h-3.5 w-3.5 text-rose-400" /> {founderLikes} likes
            </p>
          </Link>
        ) : (
          <article className="trc-card-glow rounded-2xl p-4 border-amber-400/50">
            <PersonRow
              name={hostName}
              handle={hostHandle}
              role="mumcy_imisi"
              avatarUrl={hostAvatar}
              portraitClass="h-20 w-20"
            />
            <p className="mt-3 text-sm text-zinc-300">
              Platform host. Her clan profile appears here when the directory is connected.
            </p>
          </article>
        )}

        {people.chiefModerator ? (
          <Link
            href={`/profile/${people.chiefModerator.username}`}
            className="trc-card rounded-2xl p-4 hover:border-amber-400/40 hover:-translate-y-0.5 transition"
          >
            <PersonRow
              name={people.chiefModerator.display_name}
              handle={
                people.chiefModerator.tiktok_handle ||
                `@${people.chiefModerator.username}`
              }
              role="chief_moderator"
              avatarUrl={people.chiefModerator.avatar_url}
              portraitClass="h-28 w-28"
            />
            {people.chiefModerator.bio && (
              <p className="mt-3 text-sm text-zinc-300 line-clamp-3">
                {people.chiefModerator.bio}
              </p>
            )}
          </Link>
        ) : (
          <article className="trc-card rounded-2xl p-4">
            <p className="text-sm font-semibold text-amber-200">Chief moderator</p>
            <p className="mt-2 text-sm text-zinc-300">
              The chief moderator&apos;s picture and profile appear here for everyone.
            </p>
          </article>
        )}
      </div>

      {otherModerators.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {otherModerators.map((moderator) => (
            <Link
              key={moderator.id}
              href={`/profile/${moderator.username}`}
              className="trc-card rounded-2xl p-4 hover:border-amber-400/40 transition"
            >
              <PersonRow
                name={moderator.display_name}
                handle={moderator.tiktok_handle || `@${moderator.username}`}
                role={moderator.role}
                avatarUrl={moderator.avatar_url}
                portraitClass="h-14 w-14"
              />
            </Link>
          ))}
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-lg font-extrabold text-white">Top gifters</h3>
        {people.topGifters.length === 0 ? (
          <div className="trc-card rounded-2xl p-5">
            <p className="text-sm text-zinc-200">
              Top gifters will appear here when the clan names them. Their profiles stay public.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {people.topGifters.map((gifter) => (
              <Link
                key={gifter.id}
                href={`/profile/${gifter.username}`}
                className="trc-card rounded-2xl p-4 hover:border-amber-400/40 transition"
              >
                <PersonRow
                  name={gifter.display_name}
                  handle={gifter.tiktok_handle || `@${gifter.username}`}
                  role="gifter"
                  avatarUrl={gifter.avatar_url}
                  portraitClass="h-16 w-16"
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
          <span className="font-extrabold text-white truncate">{name}</span>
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
