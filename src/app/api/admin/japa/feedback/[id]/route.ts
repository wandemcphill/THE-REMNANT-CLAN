import { NextResponse } from 'next/server';
import { logAdminAudit, requireClanAdminContext } from '@/lib/admin/admin-api-helpers';
import { FEEDBACK_STATUSES } from '@/lib/japa/server/feedback';

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;

  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: 'Invalid report id' }, { status: 400 });

  const body = (await request.json().catch(() => null)) as { status?: unknown; staffNote?: unknown } | null;
  if (!body || typeof body.status !== 'string' || !(FEEDBACK_STATUSES as readonly string[]).includes(body.status)) {
    return NextResponse.json({ error: 'Choose a valid status' }, { status: 400 });
  }
  const staffNote = typeof body.staffNote === 'string' ? body.staffNote.trim().slice(0, 1000) : null;

  const { data, error } = await ctx.svc
    .from('japa_feedback_reports')
    .update({
      status: body.status,
      staff_note: staffNote || null,
      handled_by: ctx.userId,
      handled_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('id, status')
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: 'Report not found' }, { status: 404 });

  await logAdminAudit(ctx.svc, {
    eventType: 'japa_feedback_handled',
    actorUserId: ctx.userId,
    entityType: 'japa_feedback_report',
    entityId: id,
    detail: { status: body.status },
  });
  return NextResponse.json({ report: data });
}