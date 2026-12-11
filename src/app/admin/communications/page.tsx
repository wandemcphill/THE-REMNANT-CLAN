import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { resolveAdminPageGate } from "@/lib/auth/admin-page-gate";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import {
  CommunicationsHubClient,
  type CommOverview,
} from "@/components/admin/CommunicationsHubClient";
import type { Profile } from "@/types/database";

export default async function CommunicationsAdminPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: me } = user
    ? await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle()
    : { data: null };

  const currentUser = me as Profile | null;
  const gate = resolveAdminPageGate({
    userId: user?.id,
    role: currentUser?.role,
    required: "clan_admin",
    nextPath: "/admin/communications",
  });

  if (gate.status === "unauthenticated") {
    redirect(gate.signInHref);
  }
  if (gate.status === "forbidden" || !currentUser) {
    return (
      <PageFrame>
        <AccessDeniedState
          required="clan_admin"
          description="The communications worker hub is limited to Mumcy Imisi and chief moderators."
        />
      </PageFrame>
    );
  }

  const { data, error } = await supabase.rpc("trc_comm_admin_overview", {
    p_channel: null,
    p_event_type: null,
    p_context_id: null,
    p_from: null,
    p_to: null,
  });

  return (
    <PageFrame>
      <AdminSubNav viewerRole={currentUser.role} />
      <PageHeader
        eyebrow="Admin"
        title="Communications hub"
        description="Operate the outbox worker, inspect provider/scheduler readiness and sanitized failures, manage safeguards, and queue consent-verified broadcasts. Sponsors cannot open this desk or read member contact details."
      />
      <CommunicationsHubClient
        initial={(data || {}) as CommOverview}
        initialError={error?.message ?? null}
        viewerUserId={currentUser.id}
      />
    </PageFrame>
  );
}
