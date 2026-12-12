import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { resolveAdminPageGate } from "@/lib/auth/admin-page-gate";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export async function AdminDeskShell({
  nextPath,
  eyebrow,
  title,
  description,
  children,
}: {
  nextPath: string;
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: me } = user
    ? await supabase.from("profiles").select("id, role").eq("id", user.id).maybeSingle()
    : { data: null };

  const currentUser = me as Pick<Profile, "id" | "role"> | null;
  const gate = resolveAdminPageGate({
    userId: user?.id,
    role: currentUser?.role,
    required: "clan_admin",
    nextPath,
  });

  if (gate.status === "unauthenticated") {
    redirect(gate.signInHref);
  }

  if (gate.status === "forbidden" || !currentUser) {
    return (
      <PageFrame>
        <AccessDeniedState
          required="clan_admin"
          description="Executive operations desks are restricted to Mumcy Imisi and Chief Moderators."
        />
      </PageFrame>
    );
  }

  return (
    <PageFrame width="wide">
      <AdminSubNav viewerRole={currentUser.role} />
      <PageHeader eyebrow={eyebrow} title={title} description={description} />
      {children}
    </PageFrame>
  );
}
