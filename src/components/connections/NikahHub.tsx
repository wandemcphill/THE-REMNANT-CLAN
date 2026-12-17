"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { errMsg, get, patch, post, rows, type ProfileCard } from "./api";
import { useConnections } from "./ConnectionsProvider";
import { DiscoveryView } from "./DiscoveryView";
import { btnPrimary, btnQuiet, Chip, cover, Field, MediaTile, MultiPick, Notice, Section } from "./ui";

const SCOPES = [
  { value: "view_approved_profiles", label: "See profiles I have approved" },
  { value: "review_nikah_requests", label: "Review responses to my Nikah requests" },
  { value: "receive_match_milestones", label: "Receive milestone updates" },
  { value: "participate_family_intro_thread", label: "See Nikah introduction notes" },
];
interface Link { id: string; waliName: string; relationship: string; status: string; scopes: string[]; expiresAt: number }
interface Trail { id: string; action: string; summary: string; createdAt: number }
interface Member { memberUserId: string; displayName: string; scopes: string[] }

export function NikahHub({ initial = "discover" }: { initial?: "discover" | "wali" }) {
  const { me } = useConnections();
  const [tab, setTab] = useState<"discover" | "wali">(initial);
  const nikahOn = (me.profile?.enabledPillars as string[] | undefined)?.includes("nikah");
  return (
    <div className="space-y-4">
      <div className="flex gap-1.5">
        <Chip active={tab === "discover"} tone={tab === "discover" ? "info" : "plain"} onClick={() => setTab("discover")}>Discover</Chip>
        <Chip active={tab === "wali"} tone={tab === "wali" ? "info" : "plain"} onClick={() => setTab("wali")}>Wali (family guardian)</Chip>
      </div>
      {tab === "discover" ? <DiscoveryView pillar="nikah" /> : <WaliPanel nikahOn={Boolean(nikahOn)} />}
    </div>
  );
}

function WaliPanel({ nikahOn }: { nikahOn: boolean }) {
  const params = useSearchParams();
  const [link, setLink] = useState<Link | null>(null);
  const [trail, setTrail] = useState<Trail[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [inv, setInv] = useState({ waliName: "", relationship: "", scopes: ["view_approved_profiles", "receive_match_milestones"] as string[] });
  const [token, setToken] = useState(params.get("token") ?? "");
  const [created, setCreated] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const w = await get<{ link: Link | null; audit: Trail[] }>("wali");
      setLink(w.link); setTrail(w.audit);
      setMembers(rows(await get<{ items?: Member[] }>("wali/members")));
    } catch (e) { setErr(errMsg(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function run(fn: () => Promise<unknown>, done?: string) { setErr(null); setOk(null); try { await fn(); if (done) setOk(done); await load(); } catch (e) { setErr(errMsg(e)); } }

  return (
    <div className="space-y-4">
      {err ? <Notice kind="error">{err}</Notice> : null}
      {ok ? <Notice kind="success">{ok}</Notice> : null}
      <Section title="Your Wali" hint="A Wali is a trusted family member who can support you. They never see your private messages, and you can change or remove their access at any time.">
        {!nikahOn ? <Notice kind="info">Turn on Nikah in My profile to invite a Wali.</Notice> : link ? (
          <div className="space-y-3">
            <p className="text-sm"><strong>{link.waliName}</strong> {link.relationship ? `(${link.relationship})` : ""} <Chip tone={link.status === "active" ? "ok" : "warn"}>{link.status === "pending" ? "invitation pending" : link.status}</Chip></p>
            <MultiPick options={SCOPES} value={link.scopes} onChange={(s) => s.length > 0 && run(() => patch(`wali/${link.id}/scopes`, { scopes: s }))} />
            <button className={btnQuiet} onClick={() => run(() => post(`wali/${link.id}/revoke`), "Wali access removed.")}>Remove Wali</button>
            <div><h3 className="mb-1 text-sm font-semibold">Everything your Wali has seen</h3>
              {trail.length === 0 ? <p className="text-sm text-[var(--trc-ink-muted)]">Nothing yet.</p> : <ul className="space-y-1 text-sm">{trail.map((t) => <li key={t.id}><span className="text-xs text-[var(--trc-ink-muted)]">{new Date(t.createdAt).toLocaleString()}</span> {t.summary}</li>)}</ul>}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <Field label="Wali's name"><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={60} value={inv.waliName} onChange={(e) => setInv({ ...inv, waliName: e.target.value })} /></Field>
            <Field label="Relationship (optional)"><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={40} value={inv.relationship} onChange={(e) => setInv({ ...inv, relationship: e.target.value })} /></Field>
            <Field label="What may they see?"><MultiPick options={SCOPES} value={inv.scopes} onChange={(s) => setInv({ ...inv, scopes: s })} /></Field>
            <button className={btnPrimary} disabled={inv.waliName.trim().length < 2 || inv.scopes.length === 0} onClick={() => run(async () => { const r = await post<{ token: string }>("wali/invite", inv); setCreated(`${window.location.origin}/connections/nikah/wali?token=${r.token}`); })}>Create invitation</button>
            {created ? <Notice kind="success">Send this private link to your Wali. It works once and expires in 7 days: <code className="break-all">{created}</code></Notice> : null}
          </div>
        )}
      </Section>

      <Section title="Were you invited as a Wali?" hint="Paste the invitation code from the link you were sent.">
        <div className="flex flex-wrap gap-2">
          <input className="trc-field min-h-10 min-w-0 flex-1 rounded-xl px-3" placeholder="Invitation code" value={token} onChange={(e) => setToken(e.target.value.trim())} />
          <button className={btnPrimary} disabled={token.length < 10} onClick={() => run(async () => { await post("wali/accept", { token }); setToken(""); }, "You are now linked as a Wali.")}>Accept</button>
          <button className={btnQuiet} disabled={token.length < 10} onClick={() => run(async () => { await post("wali/decline", { token }); setToken(""); }, "Invitation declined.")}>Decline</button>
        </div>
      </Section>

      {members.map((m) => <WaliMemberView key={m.memberUserId} m={m} />)}
    </div>
  );
}

function WaliMemberView({ m }: { m: Member }) {
  const [profiles, setProfiles] = useState<ProfileCard[] | null>(null);
  const [reqs, setReqs] = useState<Array<{ interestId: string; status: string; requestTitle: string; card: ProfileCard }> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  async function loadP() { try { setProfiles(rows(await get<{ data?: ProfileCard[]; items?: ProfileCard[] }>(`wali/members/${m.memberUserId}/profiles`))); } catch (e) { setErr(errMsg(e)); } }
  async function loadR() { try { setReqs(rows(await get<{ data?: NonNullable<typeof reqs>; items?: NonNullable<typeof reqs> }>(`wali/members/${m.memberUserId}/requests`))); } catch (e) { setErr(errMsg(e)); } }
  async function advise(interestId: string, opinion: "supportive" | "concerns") {
    try { await post(`wali/members/${m.memberUserId}/advise`, { interestId, opinion, note: "" }); setErr(null); } catch (e) { setErr(errMsg(e)); }
  }
  return (
    <Section title={`Supporting ${m.displayName}`} hint="You can view and advise. Decisions stay with them. Everything you open is recorded for them to see.">
      {err ? <Notice kind="error">{err}</Notice> : null}
      <div className="flex flex-wrap gap-2">
        {m.scopes.includes("view_approved_profiles") ? <button className={btnQuiet} onClick={loadP}>Approved profiles</button> : null}
        {m.scopes.includes("review_nikah_requests") ? <button className={btnQuiet} onClick={loadR}>Request responses</button> : null}
      </div>
      {profiles ? <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">{profiles.map((p) => <li key={p.userId}><MediaTile media={cover(p)} name={p.displayName} className="aspect-[3/4] rounded-xl" /><p className="mt-1 text-sm font-medium">{p.displayName}, {p.age}</p></li>)}{profiles.length === 0 ? <li className="text-sm text-[var(--trc-ink-muted)]">No approved profiles yet.</li> : null}</ul> : null}
      {reqs ? <ul className="mt-3 space-y-2">{reqs.map((r) => <li key={r.interestId} className="flex items-center gap-3 rounded-xl border border-[var(--trc-border)] p-2"><MediaTile media={cover(r.card)} name={r.card.displayName} className="h-14 w-14 rounded-lg" /><div className="flex-1"><p className="font-medium">{r.card.displayName}, {r.card.age}</p><p className="text-xs text-[var(--trc-ink-muted)]">{r.requestTitle} · {r.status}</p></div><button className={btnPrimary} onClick={() => advise(r.interestId, "supportive")}>Supportive</button><button className={btnQuiet} onClick={() => advise(r.interestId, "concerns")}>Concerns</button></li>)}{reqs.length === 0 ? <li className="text-sm text-[var(--trc-ink-muted)]">No responses to review.</li> : null}</ul> : null}
    </Section>
  );
}
