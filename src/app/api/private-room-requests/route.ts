import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import { allowArenaRead, arenaReadKey } from "@/lib/arena/read-rate-limit";
import type { PrivateRoomGame } from "@/lib/games/private-room-access";

export const runtime = "nodejs";

const GAMES = new Set<PrivateRoomGame>(["whot", "scrabble", "checkers", "ludo"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function signedIn(request: Request) {
  const auth = await resolveNextRequestArenaAuth();
  if (!auth.userId) return { response: NextResponse.json({ ok: false, error: "Sign in required." }, { status: 401 }) };
  if (!allowArenaRead(`private-room-requests:${auth.userId}:${new URL(request.url).pathname}`, Date.now(), 60, 60_000)) {
    return { response: NextResponse.json({ ok: false, error: "Too many requests." }, { status: 429 }) };
  }
  const db = createServiceRoleClient();
  if (!db) return { response: NextResponse.json({ ok: false, error: "Private room requests are temporarily unavailable." }, { status: 503 }) };
  return { userId: auth.userId, db };
}

async function publicName(db: NonNullable<ReturnType<typeof createServiceRoleClient>>, userId: string) {
  const { data } = await db.from("profiles").select("display_name,username").eq("id", userId).maybeSingle();
  const row = data as { display_name?: string | null; username?: string | null } | null;
  return row?.display_name?.trim() || (row?.username ? `@${row.username}` : "TRC member");
}
async function roomStillRequestable(
  db: NonNullable<ReturnType<typeof createServiceRoleClient>>,
  game: PrivateRoomGame,
  roomId: string,
  hostId: string,
): Promise<boolean> {
  if (game === "scrabble" || game === "checkers") {
    const { data, error } = await db.from("trc_board_rooms")
      .select("host_id,visibility,status,expires_at")
      .eq("id", roomId).eq("game", game).maybeSingle();
    if (error || !data) return false;
    return data.host_id === hostId && data.visibility === "private" &&
      ["open", "forming"].includes(String(data.status)) &&
      (!data.expires_at || Date.parse(String(data.expires_at)) > Date.now());
  }
  if (game === "whot") {
    const { data, error } = await db.from("trc_whot_rooms")
      .select("host_user_id,visibility,status,expires_at,kind")
      .eq("id", roomId).maybeSingle();
    if (error || !data) return false;
    return data.host_user_id === hostId && data.visibility === "private" &&
      data.kind === "casual" && data.status === "open" &&
      (!data.expires_at || Date.parse(String(data.expires_at)) > Date.now());
  }
  const { data, error } = await db.from("trc_ludo_rooms")
    .select("host_user_id,status,expires_at")
    .eq("id", roomId).maybeSingle();
  if (error || !data) return false;
  return data.host_user_id === hostId && data.status === "lobby" &&
    (!data.expires_at || Date.parse(String(data.expires_at)) > Date.now());
}


export async function GET(request: Request) {
  const auth = await signedIn(request);
  if ("response" in auth) return auth.response;
  const { data, error } = await auth.db.from("trc_game_private_room_requests")
    .select("id,game,room_id,room_name,host_user_id,host_name,requester_user_id,requester_name,message,status,created_at,decided_at,expires_at")
    .or(`host_user_id.eq.${auth.userId},requester_user_id.eq.${auth.userId}`)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return NextResponse.json({ ok: false, error: "Could not load private-room requests." }, { status: 500 });
  return NextResponse.json({
    ok: true,
    incoming: (data ?? []).filter((r) => r.host_user_id === auth.userId),
    outgoing: (data ?? []).filter((r) => r.requester_user_id === auth.userId),
  });
}

export async function POST(request: Request) {
  const auth = await signedIn(request);
  if ("response" in auth) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 }); }
  const game = body.game as PrivateRoomGame;
  const roomId = typeof body.roomId === "string" ? body.roomId : "";
  const message = typeof body.message === "string" ? body.message.trim().slice(0, 280) : "";
  if (!GAMES.has(game) || !UUID_RE.test(roomId)) {
    return NextResponse.json({ ok: false, error: "Choose a game and enter a valid private room ID." }, { status: 400 });
  }

  let room: { name: string; hostId: string; expiresAt: string | null; status: string } | null = null;
  if (game === "scrabble" || game === "checkers") {
    const { data } = await auth.db.from("trc_board_rooms")
      .select("name,host_id,visibility,status,expires_at")
      .eq("id", roomId).eq("game", game).eq("visibility", "private").maybeSingle();
    if (data) room = { name: String(data.name), hostId: String(data.host_id), expiresAt: data.expires_at as string | null, status: String(data.status) };
  } else if (game === "whot") {
    const { data } = await auth.db.from("trc_whot_rooms")
      .select("title,host_user_id,visibility,status,expires_at,kind")
      .eq("id", roomId).eq("visibility", "private").eq("kind", "casual").maybeSingle();
    if (data) room = { name: String(data.title), hostId: String(data.host_user_id), expiresAt: data.expires_at as string | null, status: String(data.status) };
  } else {
    const { data } = await auth.db.from("trc_ludo_rooms")
      .select("name,host_user_id,status,expires_at")
      .eq("id", roomId).maybeSingle();
    if (data) room = { name: String(data.name), hostId: String(data.host_user_id), expiresAt: data.expires_at as string | null, status: String(data.status) };
  }

  const now = Date.now();
  if (!room || !["open", "lobby"].includes(room.status) || (room.expiresAt && Date.parse(room.expiresAt) <= now)) {
    return NextResponse.json({ ok: false, error: "That private room is no longer accepting access requests." }, { status: 404 });
  }
  if (room.hostId === auth.userId) {
    return NextResponse.json({ ok: false, error: "You are already the host of this room." }, { status: 400 });
  }

  const [hostName, requesterName] = await Promise.all([
    publicName(auth.db, room.hostId),
    publicName(auth.db, auth.userId),
  ]);
  const expiry = room.expiresAt ?? new Date(now + 24 * 60 * 60_000).toISOString();
  const { data: existing, error: existingError } = await auth.db.from("trc_game_private_room_requests")
    .select("id,status,expires_at")
    .eq("game", game).eq("room_id", roomId).eq("requester_user_id", auth.userId)
    .maybeSingle();
  if (existingError) return NextResponse.json({ ok: false, error: "Could not check your previous request." }, { status: 500 });
  const existingExpiry = existing?.expires_at ? Date.parse(String(existing.expires_at)) : 0;
  const existingStillActive = Boolean(existing) && existingExpiry > now;
  if (existingStillActive && existing?.status === "approved") {
    return NextResponse.json({ ok: false, error: "The host has already approved your access request." }, { status: 409 });
  }
  if (existingStillActive && existing?.status === "pending") {
    return NextResponse.json({ ok: false, error: "You already have a pending request for this room." }, { status: 409 });
  }
  if (existing && ["pending", "approved"].includes(String(existing.status)) && !existingStillActive) {
    const { data: expired, error: expireError } = await auth.db.from("trc_game_private_room_requests")
      .update({ status: "expired", decided_at: new Date(now).toISOString() })
      .eq("id", existing.id)
      .eq("status", existing.status)
      .lte("expires_at", new Date(now).toISOString())
      .select("id").maybeSingle();
    if (expireError || !expired) {
      return NextResponse.json({ ok: false, error: "Your previous request changed. Refresh and try again." }, { status: 409 });
    }
  }

  const payload = {
    game,
    room_id: roomId,
    room_name: room.name,
    host_user_id: room.hostId,
    host_name: hostName,
    requester_user_id: auth.userId,
    requester_name: requesterName,
    message,
    status: "pending",
    created_at: new Date(now).toISOString(),
    decided_at: null,
    expires_at: expiry,
  };
  const query = existing
    ? auth.db.from("trc_game_private_room_requests")
        .update(payload).eq("id", existing.id).in("status", ["declined", "cancelled", "expired"])
    : auth.db.from("trc_game_private_room_requests").insert(payload);
  const { data, error } = await query
    .select("id,game,room_id,room_name,host_name,requester_name,status,created_at,expires_at")
    .maybeSingle();
  if (error || !data) return NextResponse.json({ ok: false, error: "Could not submit the private-room request. It may have changed; refresh and try again." }, { status: 409 });
  return NextResponse.json({ ok: true, request: data }, { status: existing ? 200 : 201 });
}

export async function PATCH(request: Request) {
  const auth = await signedIn(request);
  if ("response" in auth) return auth.response;
  let body: Record<string, unknown>;
  try { body = await request.json() as Record<string, unknown>; }
  catch { return NextResponse.json({ ok: false, error: "Invalid request body." }, { status: 400 }); }
  const requestId = typeof body.requestId === "string" ? body.requestId : "";
  const action = body.action;
  if (!UUID_RE.test(requestId) || !["approve", "decline", "cancel"].includes(String(action))) {
    return NextResponse.json({ ok: false, error: "Choose a valid request and action." }, { status: 400 });
  }
  const { data: row, error: readError } = await auth.db.from("trc_game_private_room_requests")
    .select("id,game,room_id,host_user_id,requester_user_id,status,expires_at")
    .eq("id", requestId).maybeSingle();
  if (readError || !row) return NextResponse.json({ ok: false, error: "Private-room request not found." }, { status: 404 });
  if (row.status !== "pending") return NextResponse.json({ ok: false, error: "This request has already been decided." }, { status: 409 });
  if (Date.parse(String(row.expires_at)) <= Date.now()) {
    await auth.db.from("trc_game_private_room_requests").update({ status: "expired", decided_at: new Date().toISOString() }).eq("id", requestId).eq("status", "pending");
    return NextResponse.json({ ok: false, error: "The private room has expired." }, { status: 410 });
  }

  const hostAction = action === "approve" || action === "decline";
  if (hostAction && row.host_user_id !== auth.userId) return NextResponse.json({ ok: false, error: "Only the room host can decide this request." }, { status: 403 });
  if (action === "cancel" && row.requester_user_id !== auth.userId) return NextResponse.json({ ok: false, error: "Only the requester can cancel this request." }, { status: 403 });

  if (action === "approve" && !(await roomStillRequestable(auth.db, row.game as PrivateRoomGame, String(row.room_id), String(row.host_user_id)))) {
    return NextResponse.json({ ok: false, error: "This private room is no longer open for access requests." }, { status: 409 });
  }

  const status = action === "approve" ? "approved" : action === "decline" ? "declined" : "cancelled";
  const { data, error } = await auth.db.from("trc_game_private_room_requests")
    .update({ status, decided_at: new Date().toISOString() })
    .eq("id", requestId).eq("status", "pending")
    .select("id,status,decided_at").maybeSingle();
  if (error || !data) return NextResponse.json({ ok: false, error: "This request changed before the action completed. Refresh and try again." }, { status: 409 });

  if (action === "approve" && row.game === "ludo") {
    const { error: inviteError } = await auth.db.from("trc_ludo_room_invites").upsert({
      room_id: row.room_id,
      invited_user_id: row.requester_user_id,
      invited_by: row.host_user_id,
      status: "pending",
      created_at: new Date().toISOString(),
      responded_at: null,
    }, { onConflict: "room_id,invited_user_id" });
    if (inviteError) {
      await auth.db.from("trc_game_private_room_requests")
        .update({ status: "pending", decided_at: null })
        .eq("id", requestId).eq("status", "approved");
      return NextResponse.json({ ok: false, error: "The room invitation could not be created. Please retry the approval." }, { status: 500 });
    }
  }
  return NextResponse.json({ ok: true, request: data });
}
