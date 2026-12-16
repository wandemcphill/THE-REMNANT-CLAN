import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

/** Ensure a japa_players row for the signed-in TRC user. Character ID stays distinct. */
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

  const existing = await supabase
    .from('japa_players')
    .select('id, trc_user_id')
    .eq('trc_user_id', user.id)
    .maybeSingle();

  if (existing.error) {
    return NextResponse.json({ error: existing.error.message }, { status: 500 });
  }

  if (existing.data) {
    return NextResponse.json({
      japaPlayerId: existing.data.id,
      trcUserId: existing.data.trc_user_id,
    });
  }

  const inserted = await supabase
    .from('japa_players')
    .insert({ trc_user_id: user.id })
    .select('id, trc_user_id')
    .single();

  if (inserted.error) {
    return NextResponse.json({ error: inserted.error.message }, { status: 500 });
  }

  return NextResponse.json({
    japaPlayerId: inserted.data.id,
    trcUserId: inserted.data.trc_user_id,
  });
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Sign in required' }, { status: 401 });

  const { data, error } = await supabase
    .from('japa_players')
    .select('id, trc_user_id, created_at, updated_at')
    .eq('trc_user_id', user.id)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ japaPlayerId: null, trcUserId: user.id });

  return NextResponse.json({
    japaPlayerId: data.id,
    trcUserId: data.trc_user_id,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  });
}
