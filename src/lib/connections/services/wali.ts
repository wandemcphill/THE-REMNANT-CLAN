/**
 * Nikah Wali. Scoped, revocable, fully audited, and by construction unable to read private messages: the allowed
 * scope list (also a DB CHECK) has no message scope, and no function here touches dm_messages.
 * The invite token is shown once, stored only as a SHA-256 hash, and is single-use (compare-and-set on status).
 */
import { createHash, randomBytes } from "node:crypto";
import { fail } from "../settings";
import { WALI_SCOPES, type WaliLinkRow, type WaliScope } from "../types";
import { DAY_MS, type Deps } from "./deps";
import { loadFactsBatch, requireViewer } from "./facts";
import { mediaForViewer } from "./media";
import { projectCard } from "./projection";
import { list, needUuid, text } from "./util";

const hash = (t: string) => createHash("sha256").update(t).digest("hex");

async function walAudit(deps: Deps, linkId: string, actor: string | null, action: string, summary: string) {
  await deps.store.insert("waliAudit", { waliLinkId: linkId, actorUserId: actor, action, summary, createdAt: deps.now() });
}

export async function inviteWali(deps: Deps, memberId: string, input: { waliName: string; relationship?: string; scopes: unknown }) {
  const m = await requireViewer(deps, memberId);
  if (!m.profile.enabledPillars.includes("nikah")) return fail(403, "pillar_disabled", "Turn on Nikah first");
  const scopes = list(input.scopes, 8) as WaliScope[];
  if (scopes.length === 0 || scopes.some((s) => !WALI_SCOPES.includes(s))) return fail(400, "invalid_scope", "Unsupported Wali permission. A Wali can never read private messages.");
  const token = randomBytes(24).toString("base64url");
  let link: WaliLinkRow;
  try {
    link = await deps.store.insert("waliLinks", {
      memberUserId: memberId, waliUserId: null, waliName: text(input.waliName, 60, 2, "Wali name"), waliRelationship: text(input.relationship ?? "", 40),
      inviteTokenHash: hash(token), scopes: [...new Set(scopes)], status: "pending", createdAt: deps.now(), expiresAt: deps.now() + 7 * DAY_MS, acceptedAt: null, revokedAt: null,
    });
  } catch {
    return fail(409, "wali_exists", "You already have an active or pending Wali. Revoke it first.");
  }
  await walAudit(deps, link.id, memberId, "invited", `Invited ${link.waliName} with scopes: ${link.scopes.join(", ")}`);
  return { id: link.id, token, expiresAt: link.expiresAt, scopes: link.scopes };
}

export async function acceptWali(deps: Deps, waliUserId: string, token: string) {
  const link = await deps.store.one("waliLinks", { inviteTokenHash: hash(text(token, 200, 10, "Invite")) });
  if (!link) return fail(404, "invalid_invite", "This invitation is not valid");
  if (link.memberUserId === waliUserId) return fail(400, "invalid_invite", "You cannot be your own Wali");
  if (link.status !== "pending") return fail(409, "invalid_invite", "This invitation has already been used or withdrawn");
  if (link.expiresAt < deps.now()) {
    await deps.store.update("waliLinks", { id: link.id, status: "pending" }, { status: "expired" });
    return fail(410, "expired_invite", "This invitation has expired");
  }
  const [u] = await deps.store.update("waliLinks", { id: link.id, status: "pending" }, { status: "active", waliUserId, acceptedAt: deps.now() });
  if (!u) return fail(409, "invalid_invite", "This invitation has already been used");
  await walAudit(deps, link.id, waliUserId, "accepted", "Wali accepted the invitation");
  await deps.notifier.notify({ recipientId: link.memberUserId, actorId: waliUserId, kind: "connections", title: "Your Wali accepted", body: `${link.waliName} is now linked as your Wali.`, url: "/connections/nikah/wali", contextType: "connections_wali", contextId: link.id });
  return { memberUserId: link.memberUserId, scopes: u.scopes };
}

export async function declineWali(deps: Deps, waliUserId: string, token: string) {
  const link = await deps.store.one("waliLinks", { inviteTokenHash: hash(text(token, 200, 10, "Invite")) });
  if (!link || link.status !== "pending") return fail(404, "invalid_invite", "This invitation is not valid");
  await deps.store.update("waliLinks", { id: link.id, status: "pending" }, { status: "declined" });
  await walAudit(deps, link.id, waliUserId, "declined", "Wali declined the invitation");
}

export async function revokeWali(deps: Deps, memberId: string, linkId: string) {
  const [u] = await deps.store.update("waliLinks", { id: needUuid(linkId), memberUserId: memberId, status: { in: ["pending", "active"] } }, { status: "revoked", revokedAt: deps.now() });
  if (!u) return fail(404, "not_found", "No active Wali link");
  await walAudit(deps, u.id, memberId, "revoked", "Member revoked Wali access");
  return { revoked: true };
}

export async function updateWaliScopes(deps: Deps, memberId: string, linkId: string, scopesIn: unknown) {
  const scopes = list(scopesIn, 8) as WaliScope[];
  if (scopes.length === 0 || scopes.some((s) => !WALI_SCOPES.includes(s))) return fail(400, "invalid_scope", "Unsupported Wali permission");
  const [u] = await deps.store.update("waliLinks", { id: needUuid(linkId), memberUserId: memberId, status: { in: ["pending", "active"] } }, { scopes: [...new Set(scopes)] });
  if (!u) return fail(404, "not_found", "No active Wali link");
  await walAudit(deps, u.id, memberId, "scopes_changed", `Scopes: ${u.scopes.join(", ")}`);
  return u;
}

/** The member's own view: their link and the full audit of everything their Wali has seen. */
export async function myWali(deps: Deps, memberId: string) {
  const link = (await deps.store.select("waliLinks", { memberUserId: memberId, status: { in: ["pending", "active"] } }))[0] ?? null;
  const trail = link ? await deps.store.select("waliAudit", { waliLinkId: link.id }, { order: ["createdAt", "desc"], limit: 100 }) : [];
  return { link: link ? { id: link.id, waliName: link.waliName, relationship: link.waliRelationship, status: link.status, scopes: link.scopes, expiresAt: link.expiresAt } : null, audit: trail };
}

async function activeLink(deps: Deps, waliUserId: string, memberId: string, scope: WaliScope): Promise<WaliLinkRow> {
  const link = await deps.store.one("waliLinks", { memberUserId: needUuid(memberId, "member id"), waliUserId, status: "active" });
  if (!link || !link.scopes.includes(scope)) return fail(403, "wali_scope", "You do not have permission to see this");
  return link;
}

export async function waliMembers(deps: Deps, waliUserId: string) {
  const links = await deps.store.select("waliLinks", { waliUserId, status: "active" });
  const facts = await loadFactsBatch(deps, links.map((l) => l.memberUserId));
  return links.map((l) => ({ memberUserId: l.memberUserId, displayName: facts.get(l.memberUserId)?.profile.displayName ?? "Member", scopes: l.scopes }));
}

/** Approved Nikah counterparts (profiles the member has accepted or matched with). Never messages. */
export async function waliApprovedProfiles(deps: Deps, waliUserId: string, memberId: string) {
  const link = await activeLink(deps, waliUserId, memberId, "view_approved_profiles");
  const [a, b] = await Promise.all([
    deps.store.select("matches", { userA: memberId, pillar: "nikah", status: "active" }),
    deps.store.select("matches", { userB: memberId, pillar: "nikah", status: "active" }),
  ]);
  const ids = [...a.map((m) => m.userB), ...b.map((m) => m.userA)];
  const facts = await loadFactsBatch(deps, [memberId, ...ids]);
  const member = facts.get(memberId);
  if (!member) return [];
  const out = [];
  for (const id of ids) {
    const f = facts.get(id);
    if (!f || f.profile.status !== "active") continue;
    // The Wali sees the counterpart exactly as the MEMBER is allowed to see them (blur modes and grants apply).
    out.push(projectCard(member, f, "nikah", await mediaForViewer(deps, memberId, id, { coverOnly: true })));
  }
  await walAudit(deps, link.id, waliUserId, "viewed_profiles", `Viewed ${out.length} approved profile(s)`);
  return out;
}

export async function waliPendingNikahRequests(deps: Deps, waliUserId: string, memberId: string) {
  const link = await activeLink(deps, waliUserId, memberId, "review_nikah_requests");
  const reqs = await deps.store.select("requests", { ownerUserId: memberId, pillar: "nikah", status: { in: ["published", "paused"] } });
  const interests = reqs.length ? await deps.store.select("interests", { requestId: { in: reqs.map((r) => r.id) }, status: { in: ["pending", "saved_for_later", "accepted"] } }) : [];
  const facts = await loadFactsBatch(deps, interests.map((i) => i.submitterUserId));
  const member = facts.get(memberId) ?? (await loadFactsBatch(deps, [memberId])).get(memberId);
  const items = [];
  for (const i of interests) {
    const f = facts.get(i.submitterUserId);
    if (!f || !member) continue;
    items.push({ interestId: i.id, status: i.status, requestTitle: reqs.find((r) => r.id === i.requestId)?.title ?? "", card: projectCard(member, f, "nikah", await mediaForViewer(deps, memberId, i.submitterUserId, { coverOnly: true })) });
  }
  await walAudit(deps, link.id, waliUserId, "viewed_nikah_requests", `Reviewed ${items.length} submission(s)`);
  return items;
}

/** The Wali records an opinion for the member. They cannot accept or decline on the member's behalf. */
export async function waliAdvise(deps: Deps, waliUserId: string, memberId: string, interestId: string, opinion: "supportive" | "concerns", note: string) {
  const link = await activeLink(deps, waliUserId, memberId, "review_nikah_requests");
  const i = await deps.store.one("interests", { id: needUuid(interestId) });
  const r = i ? await deps.store.one("requests", { id: i.requestId }) : null;
  if (!i || !r || r.ownerUserId !== memberId) return fail(404, "not_found", "Submission not found");
  const n = text(note, 300);
  await walAudit(deps, link.id, waliUserId, "advised", `Advice on a submission: ${opinion}${n ? ` — ${n}` : ""}`);
  await deps.notifier.notify({ recipientId: memberId, actorId: waliUserId, kind: "connections", title: "Your Wali shared a view", body: opinion === "supportive" ? "Your Wali is supportive of a Nikah submission." : "Your Wali has concerns about a Nikah submission.", url: `/connections/requests/${r.id}`, contextType: "connections_request", contextId: r.id });
  return { recorded: true };
}

export async function waliMilestone(deps: Deps, memberId: string, summary: string) {
  const link = await deps.store.one("waliLinks", { memberUserId: memberId, status: "active" });
  if (!link || !link.waliUserId || !link.scopes.includes("receive_match_milestones")) return;
  await walAudit(deps, link.id, null, "milestone_sent", summary);
  await deps.notifier.notify({ recipientId: link.waliUserId, actorId: memberId, kind: "connections", title: "Nikah milestone", body: summary, url: "/connections/wali", contextType: "connections_wali", contextId: link.id });
}

/** Introduction notes/status only (no chat exists). Scope: participate_family_intro_thread. */
export async function waliIntroductions(deps: Deps, waliUserId: string, memberId: string) {
  const link = await activeLink(deps, waliUserId, memberId, "participate_family_intro_thread");
  const [a, b] = await Promise.all([
    deps.store.select("introductions", { participantA: memberId, context: "nikah" }),
    deps.store.select("introductions", { participantB: memberId, context: "nikah" }),
  ]);
  await walAudit(deps, link.id, waliUserId, "viewed_introductions", `Viewed ${a.length + b.length} introduction(s)`);
  return [...a, ...b].map((i) => ({ id: i.id, note: i.note, status: i.status, createdAt: i.createdAt }));
}
