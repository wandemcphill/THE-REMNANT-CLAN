"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from "recharts";
import { Bookmark, Flag, Heart, Ban, X } from "lucide-react";
import { errMsg, get, post, qs, type Compatibility, type MediaView, type Pillar, type ProfileCard } from "./api";
import { btnPrimary, btnQuiet, Chip, cover, MediaTile, Modal, Notice, VerifiedBadge } from "./ui";

const RADAR_DIMS = ["values", "lifestyle", "faith", "goals"] as const;
interface Detail { card: ProfileCard; compatibility: Compatibility; state: { matchId: string | null; reaction: "like" | "pass" | null; saved: boolean } }

/** Radar of the four assessable dimensions. A dimension nobody answered shows as "No shared data", never as 0%. */
export function CompatibilityRadar({ compat }: { compat: Compatibility }) {
  const data = RADAR_DIMS.map((d) => {
    const x = compat.dimensions.find((y) => y.dimension === d);
    return { dimension: x?.label ?? d[0].toUpperCase() + d.slice(1), score: x?.scorePercent ?? 0, compared: x?.compared ?? 0, none: x?.scorePercent == null };
  });
  return (
    <div>
      <div className="h-64 w-full" role="img" aria-label={`Compatibility radar. ${data.map((d) => `${d.dimension}: ${d.none ? "no shared data" : `${d.score} percent`}`).join(". ")}`}>
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data} outerRadius="72%">
            <PolarGrid stroke="var(--trc-border-strong)" />
            <PolarAngleAxis dataKey="dimension" tick={{ fill: "var(--trc-ink-soft)", fontSize: 12 }} />
            <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
            <Radar name="Compatibility" dataKey="score" stroke="var(--trc-blue)" fill="var(--trc-blue)" fillOpacity={0.35} />
            <Tooltip formatter={(v) => `${v}%`} />
          </RadarChart>
        </ResponsiveContainer>
      </div>
      <ul className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-[var(--trc-ink-muted)]">
        {data.map((d) => <li key={d.dimension}>{d.dimension}: {d.none ? "No shared data" : `${d.score}% (${d.compared} compared)`}</li>)}
      </ul>
    </div>
  );
}

export function IntroVideo({ video, name }: { video: MediaView; name: string }) {
  if (video.playable && video.url) {
    return <video className="aspect-video w-full rounded-xl bg-black" controls playsInline preload="metadata" poster={video.posterUrl ?? undefined} src={video.url} aria-label={`${name}'s video introduction`} />;
  }
  return (
    <div className="relative">
      <MediaTile media={{ ...video, url: video.posterUrl }} name={name} className="aspect-video w-full rounded-xl" />
      <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">This member hides their face until they choose to reveal it, so the video is not available to play yet.</p>
    </div>
  );
}

export function ProfileDetailModal({ userId, pillar, onClose, onChanged }: { userId: string; pillar: Pillar; onClose: () => void; onChanged?: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    try { setD(await get<Detail>(`profiles/${userId}${qs({ pillar })}`)); setErr(null); } catch (e) { setErr(errMsg(e)); }
  }, [userId, pillar]);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<void>) {
    setBusy(true); setMsg(null);
    try { await fn(); onChanged?.(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }
  const react = (kind: "like" | "pass") => run(async () => {
    const r = await post<{ matched?: boolean }>("react", { targetId: userId, pillar, kind });
    setMsg(kind === "like" ? (r.matched ? "It's a match! You can chat now." : "Liked. They will only know if they like you back.") : "Passed.");
    await load();
  });
  const save = () => run(async () => { await post("save", { targetId: userId, pillar, on: !d?.state.saved }); await load(); });
  const block = () => {
    if (!window.confirm("Block this member? You will no longer see each other.")) return;
    void run(async () => { await post("blocks", { targetId: userId }); onClose(); });
  };
  const report = () => run(async () => { await post("reports", { targetType: "profile", targetId: userId, targetUserId: userId, reason: reason.trim() || "Inappropriate", details: "" }); setReporting(false); setMsg("Report sent. Our team will review it."); });

  const c = d?.card;
  const photos = c?.media.filter((m) => m.kind === "photo") ?? [];
  return (
    <Modal title={c ? `${c.displayName}, ${c.age}` : "Profile"} onClose={onClose} wide>
      {err ? <Notice kind="error">{err}</Notice> : null}
      {!d && !err ? <p role="status" className="text-sm text-[var(--trc-ink-muted)]">Loading…</p> : null}
      {c && d ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,260px)_1fr]">
            <MediaTile media={cover(c)} name={c.displayName} className="aspect-[3/4] w-full rounded-xl" />
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--trc-ink-soft)]">
                {c.verified ? <VerifiedBadge /> : null}
                {c.ajoTrust?.greenAjoStars ? <Chip tone="ok">★ {c.ajoTrust.greenAjoStars} Green Ajo Star{c.ajoTrust.greenAjoStars === 1 ? "" : "s"}</Chip> : null}
                {c.ajoTrust?.activeRedDefaults ? <Chip tone="warn">Active Ajo Red Marker</Chip> : null}
                <span>{c.location}</span>{c.distance ? <span>· {c.distance}</span> : null}
              </div>
              {c.headline ? <p className="font-medium text-[var(--trc-ink)]">{c.headline}</p> : null}
              {c.bio ? <p className="whitespace-pre-line text-sm text-[var(--trc-ink-soft)]">{c.bio}</p> : null}
              <div className="flex flex-wrap gap-1.5">
                {c.intentions.map((i) => <Chip key={i} tone="info">{i.replace(/_/g, " ")}</Chip>)}
                {c.religion ? <Chip>{c.religion}{c.denomination ? ` · ${c.denomination}` : ""}</Chip> : null}
                {c.ethnicity ? <Chip>{c.ethnicity}</Chip> : null}
                {c.interests.map((i) => <Chip key={i}>{i}</Chip>)}
              </div>
              {Object.keys(c.attributes).length > 0 ? (
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  {Object.entries(c.attributes).map(([k, v]) => <div key={k}><dt className="text-[var(--trc-ink-muted)]">{k.replace(/([A-Z])/g, " $1").toLowerCase()}</dt><dd className="font-medium">{String(v)}</dd></div>)}
                </dl>
              ) : null}
            </div>
          </div>
          {photos.length > 1 ? (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">{photos.slice(0, 10).map((m) => <MediaTile key={m.id} media={m} name={c.displayName} className="aspect-square rounded-lg" />)}</div>
          ) : null}
          {c.introVideo ? <div><h3 className="mb-1 text-sm font-semibold">Video introduction</h3><IntroVideo video={c.introVideo} name={c.displayName} /></div> : null}
          <div>
            <h3 className="mb-1 text-sm font-semibold">Compatibility {d.compatibility.scorePercent != null ? `· ${d.compatibility.scorePercent}%` : ""}</h3>
            {d.compatibility.comparedQuestions === 0 ? <p className="text-sm text-[var(--trc-ink-muted)]">Not enough shared answers yet. Answer more questions on your profile to see how you line up.</p> : <CompatibilityRadar compat={d.compatibility} />}
            {d.compatibility.highlights.length > 0 ? <ul className="mt-2 list-disc pl-5 text-sm">{d.compatibility.highlights.map((h) => <li key={h}>{h}</li>)}</ul> : null}
            {d.compatibility.watchouts.length > 0 ? <ul className="mt-1 list-disc pl-5 text-sm text-[var(--trc-ink-soft)]">{d.compatibility.watchouts.map((h) => <li key={h}>{h}</li>)}</ul> : null}
            <p className="mt-2 text-xs text-[var(--trc-ink-muted)]">{d.compatibility.disclaimer}</p>
          </div>
          {msg ? <Notice kind="success">{msg}</Notice> : null}
          <div className="sticky bottom-0 z-10 -mx-4 border-t border-[var(--trc-border)] bg-[var(--trc-surface)] px-4 py-3 sm:-mx-6 sm:px-6">
          {reporting ? (
            <div className="space-y-2"><input className="trc-field min-h-10 w-full rounded-xl px-3" placeholder="What is wrong?" value={reason} maxLength={80} onChange={(e) => setReason(e.target.value)} />
              <div className="flex gap-2"><button className={btnPrimary} disabled={busy || reason.trim().length < 3} onClick={report}>Send report</button><button className={btnQuiet} onClick={() => setReporting(false)}>Cancel</button></div></div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {d.state.matchId ? <Link href={`/connections/matches/${d.state.matchId}`} className={btnPrimary}>Open chat</Link> : (
                <>
                  <button className={btnPrimary} disabled={busy || d.state.reaction === "like"} onClick={() => react("like")}><Heart className="h-4 w-4" aria-hidden /> {d.state.reaction === "like" ? "Liked" : "Like"}</button>
                  <button className={btnQuiet} disabled={busy} onClick={() => react("pass")}><X className="h-4 w-4" aria-hidden /> Pass</button>
                </>
              )}
              <button className={btnQuiet} disabled={busy} onClick={save}><Bookmark className="h-4 w-4" aria-hidden /> {d.state.saved ? "Saved" : "Save"}</button>
              <button className={btnQuiet} disabled={busy} onClick={() => setReporting(true)}><Flag className="h-4 w-4" aria-hidden /> Report</button>
              <button className={btnQuiet} disabled={busy} onClick={block}><Ban className="h-4 w-4" aria-hidden /> Block</button>
            </div>
          )}
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
