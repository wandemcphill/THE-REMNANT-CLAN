import { NextResponse } from 'next/server';
import { requireClanAdminContext } from '@/lib/admin/admin-api-helpers';

/** Event counts from members who opted in to JAPA telemetry. */
export async function GET(request: Request) {
  const ctx = await requireClanAdminContext();
  if (!ctx.ok) return ctx.response;

  const days = Math.min(90, Math.max(1, Number(new URL(request.url).searchParams.get('days')) || 7));
  const { data, error } = await ctx.svc.rpc('japa_telemetry_summary', { p_days: days });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ days, summary: data ?? [] });
}