import { NextResponse } from 'next/server';
import { requireClanAdminContext } from '@/lib/admin/admin-api-helpers';
import { FEEDBACK_STATUSES } from '@/lib/japa/server/feedback';

/** Staff inbox for in-game JAPA feedback. */
export async function GET(request: Request) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;

  const status = new URL(request.url).searchParams.get('status');
  let query = ctx.svc
    .from('japa_feedback_reports')
    .select('id, player_id, category, summary, city_id, status, staff_note, handled_at, created_at')
    .order('created_at', { ascending: false })
    .limit(100);
  if (status && (FEEDBACK_STATUSES as readonly string[]).includes(status)) query = query.eq('status', status);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ reports: data ?? [] });
}