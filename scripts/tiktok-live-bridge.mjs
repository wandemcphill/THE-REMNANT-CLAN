#!/usr/bin/env node
/**
 * THE REMNANT CLAN (TRC) — Zero-API-Key TikTok LIVE Auto-Gift & Destiny Helper Bridge
 *
 * Connects directly to @mumcyimisiioluwa's live TikTok Webcast stream without paid APIs
 * and streams every gift event (both direct host gifts AND Destiny Helper box guest gifts)
 * straight into TRC's Weekly, Monthly & All-Time leaderboards.
 *
 * Usage (when @mumcyimisiioluwa is LIVE):
 *   npx -p tiktok-live-connector node scripts/tiktok-live-bridge.mjs
 */

const HANDLE = process.env.TIKTOK_HOST_HANDLE || "mumcyimisiioluwa";
const TRC_WEBHOOK =
  process.env.TRC_GIFT_WEBHOOK_URL ||
  "http://localhost:3000/api/automation/live-gift";
const BRIDGE_TOKEN = process.env.TRC_LIVE_BRIDGE_TOKEN || "";
const RETIRED_BRIDGE_TOKEN = "trc-live-bridge-2026";
if (!BRIDGE_TOKEN || BRIDGE_TOKEN === RETIRED_BRIDGE_TOKEN) {
  console.error(
    "[TRC Bridge] Set TRC_LIVE_BRIDGE_TOKEN to a new secret. The previously published token is retired, and the server also needs SUPABASE_SERVICE_ROLE_KEY."
  );
  process.exit(1);
}

async function startBridge() {
  const { WebcastPushConnection } = await import("tiktok-live-connector");
  const connection = new WebcastPushConnection(HANDLE);

  const state = await connection.connect();
  console.log(
    `[TRC Bridge] Connected to @${HANDLE} LIVE (Room ID: ${state.roomId})`
  );

  connection.on("gift", async (data) => {
    // Only record once streak finishes (or immediately for non-streakable gifts)
    if (data.giftType === 1 && !data.repeatEnd) return;

    const totalCoins = Math.max(
      1,
      Number(data.diamondCount || 1) * Number(data.repeatCount || 1)
    );
    const receiver = data.receiverUserId
      ? data.AnchorId && String(data.receiverUserId) !== String(data.AnchorId)
        ? "@box_contestant"
        : `@${HANDLE}`
      : `@${HANDLE}`;

    try {
      const res = await fetch(TRC_WEBHOOK, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-trc-bridge-token": BRIDGE_TOKEN,
        },
        body: JSON.stringify({
          eventId: `${data.msgId || Date.now()}-${data.userId}-${data.giftId}`,
          senderHandle: `@${data.uniqueId}`,
          senderDisplayName: data.nickname || data.uniqueId,
          avatarUrl: data.profilePictureUrl || null,
          giftName: data.giftName || "TikTok Gift",
          coinsSpent: totalCoins,
          recipientHandle: receiver,
          source: "live_connector",
        }),
      });
      const out = await res.json();
      console.log(
        `[TRC Gift] @${data.uniqueId} sent ${totalCoins} coins (${data.giftName}) -> ${out.classifiedAs}`
      );
    } catch (err) {
      console.error("[TRC Bridge] Failed to forward gift:", err);
    }
  });
}

startBridge().catch((err) => {
  console.error(
    `[TRC Bridge] @${HANDLE} is not currently LIVE or connection ended:`,
    err.message || err
  );
});
