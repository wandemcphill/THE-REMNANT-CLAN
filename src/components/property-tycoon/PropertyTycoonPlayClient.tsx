"use client";

import dynamic from "next/dynamic";

// The Godot iframe + bridge only make sense in the browser (window origin, postMessage, WebGL).
const GodotGameBridge = dynamic(() => import("./GodotGameBridge"), {
  ssr: false,
  loading: () => <p className="py-10 text-center text-sm text-[var(--trc-ink-muted)]">Loading Lagos Property Tycoon...</p>,
});

export function PropertyTycoonPlayClient(props: { matchId: string; realValueEnabled: boolean; viewerUserId?: string; giftRecipients?: { userId: string; name: string }[] }) {
  return <GodotGameBridge {...props} />;
}
