import { NextResponse } from 'next/server';
import { logAdminAudit, requireClanAdminContext } from '@/lib/admin/admin-api-helpers';

const MAX_SUSPENSION_DAYS = 365;

/** Members currently suspended from JAPA. */
export async function GET() {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;

  const { data, error } = await ctx.svc
    .from('japa_players')
    .select('id, trc_user_id, suspended_until, suspension_reason')
    .gt('suspended_until', new Date().toISOString())
    .order('suspended_until', { ascending: true })
    .limit(100);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = data ?? [];
  const names = new Map<string, string>();
  if (rows.length > 0) {
    const profiles = await ctx.svc
      .from('profiles')
      .select('id, username')
      .in('id', rows.map((row) => row.trc_user_id));
    for (const profile of profiles.data ?? []) names.set(profile.id as string, profile.username as string);
  }
  return NextResponse.json({
    suspensions: rows.map((row) => ({ ...row, username: names.get(row.trc_user_id as string) ?? null })),
  });
}

/** Suspend a member from JAPA by TRC username. */
export async function POST(request: Request) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;

  const body = (await request.json().catch(() => null)) as {
    username?: unknown;
    days?: unknown;
    reason?: unknown;
  } | null;
  const username = typeof body?.username === 'string' ? body.username.trim().replace(/^@/, '') : '';
  const days = Number(body?.days);
  const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 500) : '';
  if (!username) return NextResponse.json({ error: 'Enter a username' }, { status: 400 });
  if (!Number.isInteger(days) || days < 1 || days > MAX_SUSPENSION_DAYS) {
    return NextResponse.json({ error: `Choose between 1 and ${MAX_SUSPENSION_DAYS} days` }, { status: 400 });
  }
  if (reason.length < 4) return NextResponse.json({ error: 'A written reason is required' }, { status: 400 });

  const profile = await ctx.svc.from('profiles').select('id, username').ilike('username', username).maybeSingle();
  if (profile.error) return NextResponse.json({ error: profile.error.message }, { status: 500 });
  if (!profile.data) return NextResponse.json({ error: 'No member with that username' }, { status: 404 });
  if (profile.data.id === ctx.userId) {
    return NextResponse.json({ error: 'You cannot suspend yourself' }, { status: 400 });
  }

  const player = await ctx.svc
    .from('japa_players')
    .upsert({ trc_user_id: profile.data.id }, { onConflict: 'trc_user_id' })
    .select('id')
    .single();
  if (player.error) return NextResponse.json({ error: player.error.message }, { status: 500 });

  const until = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  const updated = await ctx.svc
    .from('japa_players')
    .update({ suspended_until: until, suspension_reason: reason, suspended_by: ctx.userId })
    .eq('id', player.data.id);
  if (updated.error) return NextResponse.json({ error: updated.error.message }, { status: 500 });

  await logAdminAudit(ctx.svc, {
    eventType: 'japa_member_suspended',
    actorUserId: ctx.userId,
    subjectUserId: profile.data.id,
    entityType: 'japa_player',
    entityId: player.data.id,
    detail: { until, reason },
  });
  return NextResponse.json({ playerId: player.data.id, suspendedUntil: until });
}

/** Lift a suspension. */
export async function DELETE(request: Request) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;

  const playerId = new URL(request.url).searchParams.get('playerId') ?? '';
  if (!/^[0-9a-f-]{36}$/i.test(playerId)) return NextResponse.json({ error: 'Invalid player id' }, { status: 400 });

  const { data, error } = await ctx.svc
    .from('japa_players')
    .update({ suspended_until: null, suspension_reason: null, suspended_by: null })
    .eq('id', playerId)
    .select('id, trc_user_id')
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Player not found' }, { status: 404 });

  await logAdminAudit(ctx.svc, {
    eventType: 'japa_member_unsuspended',
    actorUserId: ctx.userId,
    subjectUserId: data.trc_user_id,
    entityType: 'japa_player',
    entityId: playerId,
  });
  return NextResponse.json({ playerId });
}