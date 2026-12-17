import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return withMember(request, async ({ userId, svc }) => ({ characters: await svc.listCharacters(userId) }));
}

export async function POST(request: Request) {
  return withMember(request, async ({ userId, svc }) => svc.saveCharacter(userId, await readJson(request)), { status: 201 });
}

export async function DELETE(request: Request) {
  return withMember(request, async ({ userId, svc }) => {
    const id = new URL(request.url).searchParams.get("id") ?? "";
    await svc.deleteCharacter(userId, id);
    return { ok: true };
  });
}