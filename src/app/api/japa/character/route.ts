import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { assertCitySelectableAsStart } from '@/lib/japa/cities';

async function requireUserAndPlayer(supabase: Awaited<ReturnType<typeof createClient>>) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: NextResponse.json({ error: 'Sign in required' }, { status: 401 }) };

  let player = await supabase
    .from('japa_players')
    .select('id, trc_user_id')
    .eq('trc_user_id', user.id)
    .maybeSingle();

  if (player.error) {
    return { error: NextResponse.json({ error: player.error.message }, { status: 500 }) };
  }

  if (!player.data) {
    const inserted = await supabase
      .from('japa_players')
      .insert({ trc_user_id: user.id })
      .select('id, trc_user_id')
      .single();
    if (inserted.error) {
      return { error: NextResponse.json({ error: inserted.error.message }, { status: 500 }) };
    }
    player = inserted;
  }

  return { user, player: player.data! };
}

function mapCharacter(row: {
  id: string;
  player_id: string;
  display_name: string;
  city_id: string;
  character_asset_id: string | null;
  appearance: Record<string, unknown>;
  position: { x: number; y: number; z: number; yaw: number };
  save_blob: Record<string, unknown>;
  updated_at: string;
}) {
  return {
    characterId: row.id,
    playerId: row.player_id,
    displayName: row.display_name,
    cityId: row.city_id,
    characterAssetId: row.character_asset_id,
    appearance: row.appearance ?? {},
    position: row.position ?? { x: 0, y: 0, z: 0, yaw: 0 },
    saveBlob: row.save_blob ?? {},
    updatedAt: row.updated_at,
  };
}

export async function GET() {
  const supabase = await createClient();
  const gate = await requireUserAndPlayer(supabase);
  if ('error' in gate && gate.error) return gate.error;

  const { data, error } = await supabase
    .from('japa_characters')
    .select(
      'id, player_id, display_name, city_id, character_asset_id, appearance, position, save_blob, updated_at',
    )
    .eq('player_id', gate.player!.id)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    character: data ? mapCharacter(data as Parameters<typeof mapCharacter>[0]) : null,
  });
}

export async function PUT(request: Request) {
  const supabase = await createClient();
  const gate = await requireUserAndPlayer(supabase);
  if ('error' in gate && gate.error) return gate.error;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }

  const cityId = typeof body.cityId === 'string' ? body.cityId : 'lagos';
  try {
    assertCitySelectableAsStart(cityId);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Invalid start city' },
      { status: 400 },
    );
  }

  const displayName =
    typeof body.displayName === 'string' && body.displayName.trim()
      ? body.displayName.trim().slice(0, 80)
      : 'Traveller';
  const characterAssetId =
    typeof body.characterAssetId === 'string' ? body.characterAssetId : null;
  const appearance =
    body.appearance && typeof body.appearance === 'object' ? body.appearance : {};
  const position =
    body.position && typeof body.position === 'object'
      ? {
          x: Number(body.position.x) || 0,
          y: Number(body.position.y) || 0,
          z: Number(body.position.z) || 0,
          yaw: Number(body.position.yaw) || 0,
        }
      : { x: 0, y: 0, z: 0, yaw: 0 };
  const saveBlob =
    body.saveBlob && typeof body.saveBlob === 'object' ? body.saveBlob : {};

  const existing = await supabase
    .from('japa_characters')
    .select('id')
    .eq('player_id', gate.player!.id)
    .maybeSingle();

  if (existing.error) {
    return NextResponse.json({ error: existing.error.message }, { status: 500 });
  }

  const row = {
    player_id: gate.player!.id,
    display_name: displayName,
    city_id: cityId,
    character_asset_id: characterAssetId,
    appearance,
    position,
    save_blob: saveBlob,
    updated_at: new Date().toISOString(),
  };

  const saved = existing.data
    ? await supabase
        .from('japa_characters')
        .update(row)
        .eq('id', existing.data.id)
        .eq('player_id', gate.player!.id)
        .select(
          'id, player_id, display_name, city_id, character_asset_id, appearance, position, save_blob, updated_at',
        )
        .single()
    : await supabase
        .from('japa_characters')
        .insert(row)
        .select(
          'id, player_id, display_name, city_id, character_asset_id, appearance, position, save_blob, updated_at',
        )
        .single();

  if (saved.error) {
    return NextResponse.json({ error: saved.error.message }, { status: 500 });
  }

  return NextResponse.json({
    character: mapCharacter(saved.data as Parameters<typeof mapCharacter>[0]),
  });
}
