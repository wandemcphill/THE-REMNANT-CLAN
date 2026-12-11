import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const action = typeof body?.action === "string" ? body.action.trim() : "";
  const targetUserId =
    typeof body?.targetUserId === "string" ? body.targetUserId.trim() : "";
  const threadId =
    typeof body?.threadId === "string" ? body.threadId.trim() : null;
  const reason = typeof body?.reason === "string" ? body.reason.trim() : "";

  if (action === "block") {
    if (!targetUserId || targetUserId === user.id) {
      return NextResponse.json({ error: "Valid targetUserId required" }, { status: 400 });
    }
    const { error } = await supabase.from("trc_dm_blocks").upsert(
      {
        blocker_user_id: user.id,
        blocked_user_id: targetUserId,
        reason: reason || "user_blocked",
      },
      { onConflict: "blocker_user_id,blocked_user_id", ignoreDuplicates: true },
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, blocked: true });
  }

  if (action === "unblock") {
    if (!targetUserId) {
      return NextResponse.json({ error: "targetUserId required" }, { status: 400 });
    }
    const { error } = await supabase
      .from("trc_dm_blocks")
      .delete()
      .eq("blocker_user_id", user.id)
      .eq("blocked_user_id", targetUserId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, blocked: false });
  }

  if (action === "mute") {
    if (!threadId) {
      return NextResponse.json({ error: "threadId required" }, { status: 400 });
    }
    const { error } = await supabase.from("trc_dm_mutes").upsert(
      { user_id: user.id, thread_id: threadId },
      { onConflict: "user_id,thread_id", ignoreDuplicates: true },
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, muted: true });
  }

  if (action === "unmute") {
    if (!threadId) {
      return NextResponse.json({ error: "threadId required" }, { status: 400 });
    }
    const { error } = await supabase
      .from("trc_dm_mutes")
      .delete()
      .eq("user_id", user.id)
      .eq("thread_id", threadId);
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, muted: false });
  }

  if (action === "report") {
    if (!targetUserId || reason.length < 3) {
      return NextResponse.json(
        { error: "targetUserId and reason (min 3 chars) required" },
        { status: 400 },
      );
    }
    const { error } = await supabase.from("trc_dm_reports").insert({
      reporter_user_id: user.id,
      reported_user_id: targetUserId,
      thread_id: threadId,
      reason: reason.slice(0, 500),
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ ok: true, reported: true });
  }

  return NextResponse.json(
    { error: "action must be block, unblock, mute, unmute, or report" },
    { status: 400 },
  );
}
