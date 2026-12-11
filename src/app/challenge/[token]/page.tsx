import type { Metadata } from "next";
import { PageFrame } from "@/components/layout/PageChrome";
import {
  ChallengeLandingClient,
  type ChallengePreviewData,
} from "@/components/challenges/ChallengeLandingClient";
import { CHALLENGE_GAME_CONFIG } from "@/lib/challenges/challenge-service";
import { createClient, getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = await supabase.rpc("trc_get_challenge_preview", {
    p_token: token,
  });
  const challenge = data as ChallengePreviewData | null;

  if (!challenge || !challenge.found || !challenge.challenger) {
    return {
      title: "Game Challenge | The Remnant Clan",
      description: "Join a competitive social game challenge on The Remnant Clan.",
    };
  }

  const gameLabel =
    CHALLENGE_GAME_CONFIG[challenge.game_type ?? "chase"]?.label ?? "TRC Arena";

  return {
    title: `@${challenge.challenger.username} challenged you to ${gameLabel} | The Remnant Clan`,
    description:
      challenge.daring_message ||
      `Accept @${challenge.challenger.username}'s competitive ${gameLabel} invitation on TRC.`,
    openGraph: {
      title: `@${challenge.challenger.username} challenges you in ${gameLabel}`,
      description:
        challenge.daring_message ||
        "Tap to claim your seat in this server-authoritative TRC match.",
      type: "website",
    },
  };
}

export default async function ChallengePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();
  const user = await getServerAuthUser();

  let currentUsername: string | null = null;
  if (user) {
    const { data: prof } = await supabase
      .from("profiles")
      .select("username")
      .eq("id", user.id)
      .maybeSingle();
    currentUsername = prof?.username ?? null;
  }

  const { data } = await supabase.rpc("trc_get_challenge_preview", {
    p_token: token,
  });

  return (
    <PageFrame width="read">
      <ChallengeLandingClient
        challenge={(data as ChallengePreviewData | null) ?? null}
        isAuthenticated={Boolean(user)}
        currentUsername={currentUsername}
      />
    </PageFrame>
  );
}
