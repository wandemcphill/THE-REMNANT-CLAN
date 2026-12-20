import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Keep old bookmarks and room links working while directing discovery to Quiz. */
export default async function LegacyTrcQuizArenaPage({
  params,
  searchParams,
}: {
  params: Promise<{ segments?: string[] }>;
  searchParams: Promise<{ spectateToken?: string | string[]; spectate?: string | string[] }>;
}) {
  const { segments = [] } = await params;
  const sp = await searchParams;
  const query = new URLSearchParams();
  for (const key of ["spectateToken", "spectate"] as const) {
    const raw = sp[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === "string" && value.length > 0) query.set(key, value);
  }
  const path = segments.length ? `/${segments.map(encodeURIComponent).join("/")}` : "";
  const suffix = query.size ? `?${query.toString()}` : "";
  redirect(`/quizzes/trc-quiz-arena${path}${suffix}`);
}
