import { redirect } from "next/navigation";
import { ConnectionsQuizDuelClient } from "@/components/connections/ConnectionsQuizDuelClient";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function ConnectionsQuizDuelPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    const next = \`/connections/play/quiz/\${encodeURIComponent(token)}\`;
    redirect(\`/auth?mode=login&next=\${encodeURIComponent(next)}\`);
  }
  return <ConnectionsQuizDuelClient token={token} />;
}