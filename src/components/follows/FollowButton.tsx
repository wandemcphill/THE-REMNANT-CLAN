"use client";

import { useEffect, useState, useTransition } from "react";
import { Loader2, UserPlus, UserMinus, Bell } from "lucide-react";
import {
  followActionLabel,
  unfollowActionLabel,
  type TrcFollowTargetType,
} from "@/lib/follows/types";

type FollowButtonProps = {
  targetType: TrcFollowTargetType;
  targetId: string;
  initialFollowing?: boolean;
  initialCount?: number;
  isMandatory?: boolean;
  signedIn: boolean;
  compact?: boolean;
};

export function FollowButton({
  targetType,
  targetId,
  initialFollowing = false,
  initialCount = 0,
  isMandatory = false,
  signedIn,
  compact = false,
}: FollowButtonProps) {
  const [following, setFollowing] = useState(initialFollowing || isMandatory);
  const [count, setCount] = useState(initialCount);
  const [mandatory, setMandatory] = useState(isMandatory || targetType === "platform");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `/api/follows?targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(targetId)}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        setFollowing(Boolean(data.following));
        setCount(Number(data.followerCount || 0));
        setMandatory(Boolean(data.isMandatory) || targetType === "platform");
      } catch {
        // Keep initial props
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [targetType, targetId]);

  function toggle() {
    if (!signedIn) {
      setError("Sign in to continue.");
      return;
    }
    if (mandatory || targetType === "platform") {
      setError("Official MUMCY IMISI subscription cannot be removed.");
      return;
    }

    startTransition(async () => {
      setError(null);
      const method = following ? "DELETE" : "POST";
      const res = await fetch("/api/follows", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetType, targetId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not update follow");
        return;
      }
      setFollowing(!following);
      setCount((c) => Math.max(0, c + (following ? -1 : 1)));
    });
  }

  const label = following
    ? mandatory
      ? "Subscribed"
      : unfollowActionLabel(targetType)
    : followActionLabel(targetType);

  const Icon = mandatory ? Bell : following ? UserMinus : UserPlus;

  return (
    <div className={compact ? "inline-flex flex-col gap-1" : "flex flex-col gap-2"}>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggle}
          disabled={pending || mandatory}
          title={
            mandatory
              ? "Official platform subscription is permanent"
              : undefined
          }
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition ${
            mandatory
              ? "cursor-default border-amber-400/40 bg-amber-500/15 text-amber-200"
              : following
                ? "border-zinc-600 bg-zinc-900/60 text-zinc-200 hover:border-rose-400/50 hover:text-rose-200"
                : "border-amber-400/50 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30"
          } disabled:opacity-60`}
        >
          {pending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Icon className="h-4 w-4" />
          )}
          {label}
        </button>
        <span className="text-xs text-zinc-400">
          {count.toLocaleString()}{" "}
          {targetType === "sponsor" ? "subscribers" : "followers"}
        </span>
      </div>
      {error ? <p className="text-xs text-rose-300">{error}</p> : null}
    </div>
  );
}
