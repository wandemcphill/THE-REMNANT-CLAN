import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { createClient } from "@/lib/supabase/server";
import type { ClanRole } from "@/types/database";

export async function requireClanAdminContext(): Promise<
  | {
      ok: true;
      userId: string;
      role: ClanRole;
      supabase: Awaited<ReturnType<typeof createClient>>;
      svc: SupabaseClient;
    }
  | { ok: false; response: Response }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let role: ClanRole | null = null;
  if (user) {
    const { data: prof } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    role = (prof?.role as ClanRole | undefined) ?? null;
  }

  const denied = denyUnlessPrivilege(
    { userId: user?.id ?? null, role },
    "clan_admin",
  );
  if (denied) {
    return { ok: false, response: denied };
  }

  const svc = createServiceRoleClient();
  if (!svc) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Service configuration unavailable" },
        { status: 503 },
      ),
    };
  }

  return { ok: true, userId: user!.id, role: role!, supabase, svc };
}

export async function logAdminAudit(
  svc: SupabaseClient,
  input: {
    eventType: string;
    actorUserId: string;
    subjectUserId?: string | null;
    entityType: string;
    entityId: string;
    detail?: Record<string, unknown>;
  },
): Promise<void> {
  await svc.from("trc_coin_audit_events").insert({
    event_type: input.eventType,
    actor_user_id: input.actorUserId,
    subject_user_id: input.subjectUserId ?? null,
    entity_type: input.entityType,
    entity_id: input.entityId,
    detail: input.detail ?? {},
  });
}
