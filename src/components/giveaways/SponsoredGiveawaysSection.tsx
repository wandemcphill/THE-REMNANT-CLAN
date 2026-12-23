"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { isClanAdmin } from "@/lib/clan-config";
import { InlineAdultDeclaration } from "@/components/age/InlineAdultDeclaration";
import type { Profile } from "@/types/database";

type SponsoredGiveaway = {
  id: string; slug: string; title: string; description: string; sponsor_name: string;
  sponsor_user_id: string | null; sponsor_image_url: string | null; sponsor_url?: string | null; sponsor_message?: string; is_anonymous?: boolean; follow_required?: boolean; prize_pool: number;
  winner_count: number; prize_per_winner: number; status: string; funding_source: string;
  created_at: string; entries_count: number; draw_at: string | null;
  draw_started_at?: string | null; draw_completed_at?: string | null;
  draw_refunded_amount?: number | null; draw_result_note?: string | null;
};
type Entry = { giveaway_id: string; user_id: string };
type Winner = { id: string; giveaway_id: string; winner_trc_id: string; winner_number: number; prize_amount: number; selected_at: string; payout_status?: string; winner_username?: string | null; winner_display_name?: string | null; giveaway_slug?: string | null; giveaway_title?: string | null; sponsor_display_name?: string | null };
type Gifter = { sponsor_name: string; total_trc_coin: number; total_naira_value: number; gifts_count: number };

export function SponsoredGiveawaysSection({ currentUser, giveaways, entries, winners, leaderboard = [] }: {
  currentUser: Profile | null; giveaways: SponsoredGiveaway[]; entries: Entry[]; winners: Winner[]; leaderboard?: Gifter[];
}) {
  const router = useRouter();
  const admin = isClanAdmin(currentUser?.role);
  const [title,setTitle] = useState("");
  const [sponsor,setSponsor] = useState("");
  const [description,setDescription] = useState("");
  const [sponsorUrl,setSponsorUrl] = useState("");
  const [sponsorMessage,setSponsorMessage] = useState("");
  const [anonymous,setAnonymous] = useState(false);
  const [followRequired,setFollowRequired] = useState(false);
  const [coinAmount,setCoinAmount] = useState("1000");
  const [p2pRates,setP2pRates] = useState<number[]>([]);
  const [siteOrigin,setSiteOrigin] = useState("");
  const [externalSponsor,setExternalSponsor] = useState("");
  const [externalValue,setExternalValue] = useState("5000");
  const [externalType,setExternalType] = useState("recharge_card");
  const [externalAnonymous,setExternalAnonymous] = useState(false);
  const [obaEmail,setObaEmail] = useState("Obasuri628@gmail.com");
  const [pool,setPool] = useState("20000");
  const [winnerCount,setWinnerCount] = useState("1");
  const [imageUrl,setImageUrl] = useState("");
  const [imageFile,setImageFile] = useState<File | null>(null);
  const [cashBacked,setCashBacked] = useState(false);
  const [receipt,setReceipt] = useState("");
  const [editNames,setEditNames] = useState<Record<string,string>>({});
  const [editFiles,setEditFiles] = useState<Record<string,File>>({});
  const [drawTimes,setDrawTimes] = useState<Record<string,string>>({});
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const [copiedSlug,setCopiedSlug] = useState<string | null>(null);
  const [ageConfirmed,setAgeConfirmed] = useState(false);
  const markAgeConfirmed = useCallback(() => setAgeConfirmed(true), []);

  useEffect(() => {
    let active=true;
    const client=createClient() as any;
    if (typeof client?.from !== "function") return ()=>{active=false;};
    client.from("trc_trader_offers").select("rate_ngn").eq("side","buy").eq("asset_unit","trc_coin").eq("status","active").then(({data}:any)=>{
      if(active) setP2pRates((data||[]).map((row:any)=>Number(row.rate_ngn)).filter((rate:number)=>Number.isFinite(rate)&&rate>0));
    });
    return ()=>{active=false;};
  }, []);

  useEffect(() => {
    const activeGiveaways = giveaways.some((g) => g.status === "open" || g.status === "drawing");
    if (!activeGiveaways) return;
    const intervalMs = giveaways.some((g) => g.status === "drawing") ? 2500 : 10000;
    const timer = window.setInterval(() => router.refresh(), intervalMs);
    return () => window.clearInterval(timer);
  }, [giveaways, router]);

  const entered = useMemo(() => new Set(entries.filter(e=>e.user_id===currentUser?.id).map(e=>e.giveaway_id)),[entries,currentUser?.id]);

  const preview = Number(pool) > 0 && Number(winnerCount) > 0 ? Number(pool)/Number(winnerCount) : 0;
  const sortedRates = [...p2pRates].sort((a,b)=>a-b);
  const minRate = sortedRates[0] ?? null;
  const maxRate = sortedRates[sortedRates.length-1] ?? null;
  const estimatedLow = minRate == null ? null : Number(coinAmount||0)*minRate;
  const estimatedHigh = maxRate == null ? null : Number(coinAmount||0)*maxRate;
  const format = (n:number|string) => new Intl.NumberFormat("en-NG",{maximumFractionDigits:0}).format(Number(n)||0);

  async function copyGiveawayLink(slug:string) {
    const url = `${window.location.origin}/giveaways/${slug}`;
    try { await navigator.clipboard.writeText(url); setCopiedSlug(slug); }
    catch { setError("Could not copy the link. Copy the URL from your browser address bar."); }
  }

  async function uploadSponsorImage(): Promise<string | null> {
    if (!imageFile) return imageUrl.trim() || null;
    const form = new FormData(); form.append("file",imageFile);
    const response = await fetch("/api/giveaways/sponsor-image",{method:"POST",body:form});
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Sponsor image upload failed");
    return payload.url as string;
  }

  async function createSponsoredGiveaway(e: React.FormEvent) {
    e.preventDefault(); setError(""); setMessage("");
    if (!currentUser) { setError("Sign in to sponsor a giveaway."); return; }
    if (Number(pool)<20000 || !Number.isInteger(Number(winnerCount)) || Number(winnerCount)<1 || !Number.isInteger(preview)) {
      setError("Minimum sponsorship is 20,000 TRC Coin. The prize pool must divide evenly by the winner count."); return;
    }
    if (cashBacked && !admin) { setError("Only platform administrators can record externally funded giveaways."); return; }
    if (cashBacked && !receipt.trim()) { setError("Enter the platform cash receipt reference."); return; }
    setBusy(true);
    try {
      const uploadedImage = anonymous ? null : await uploadSponsorImage();
      const supabase = createClient() as any;
      const rpc = cashBacked ? "trc_sponsored_giveaway_create_cash_backed" : "trc_sponsored_giveaway_create";
      const {data,error:rpcError} = await supabase.rpc(rpc,{p_payload:{
        title:title.trim(), sponsor_name:sponsor.trim(), description:description.trim(),
        prize_pool:Number(pool), winner_count:Number(winnerCount), sponsor_image_url:uploadedImage,
        sponsor_url:sponsorUrl.trim() || undefined, sponsor_message:sponsorMessage.trim(),
        is_anonymous:anonymous, follow_required:followRequired,
        funding_reference:cashBacked ? receipt.trim() : undefined
      }});
      if (rpcError) throw rpcError;
      setMessage(cashBacked ? `Giveaway published. Prize pool: ${format(data.prize_pool)} TRC Coin; ${data.winner_count} winner(s) at ${format(data.prize_per_winner)} TRC Coin each.` : `Sponsorship submitted for admin review. ${format(data.prize_pool)} TRC Coin is reserved; it will be refunded if the campaign is rejected.`);
      setTitle(""); setSponsor(""); setDescription(""); setImageUrl(""); setImageFile(null); setReceipt(""); setCashBacked(false); setSponsorUrl(""); setSponsorMessage(""); setAnonymous(false); setFollowRequired(false);
      router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Could not create sponsored giveaway."); }
    finally { setBusy(false); }
  }

  async function enter(id:string) {
    if (!currentUser) {
      router.push(`/auth?mode=register&next=${encodeURIComponent(window.location.pathname)}`);
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");

    try {
      const response = await fetch("/api/giveaways/enter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ giveawayId: id }),
      });
      const payload = (await response.json().catch(() => null)) as
        | { ok?: boolean; entry?: { already_entered?: boolean }; error?: string }
        | null;

      if (!response.ok || !payload?.ok) {
        throw new Error(
          payload?.error ||
            "TRC could not confirm your entry. Check your connection and retry.",
        );
      }

      setMessage(
        payload.entry?.already_entered
          ? "This TRC ID is already entered. One entry per account."
          : "Entry confirmed. Your TRC ID has one entry in this giveaway.",
      );
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "TRC could not confirm your entry. Check your connection and retry.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function cancelGiveaway(id:string) {
    if (!admin) return;
    const reason=window.prompt("Why is this sponsored giveaway being cancelled?");
    if (!reason?.trim()) return;
    setBusy(true); setError(""); setMessage("");
    const {data,error:rpcError}=await (createClient() as any).rpc("trc_sponsored_giveaway_admin_cancel",{p_giveaway_id:id,p_reason:reason.trim()});
    setBusy(false);
    if (rpcError) { setError(rpcError.message); return; }
    setMessage(`Giveaway cancelled. ${format(data.refunded_amount)} unused TRC Coin returned to the funding source.`);
    router.refresh();
  }

  async function review(id:string,approve:boolean) {
    if (!admin) return;
    setBusy(true); setError(""); setMessage("");
    const {error:rpcError} = await (createClient() as any).rpc("trc_sponsored_giveaway_admin_review",{p_giveaway_id:id,p_approve:approve});
    setBusy(false);
    if (rpcError) { setError(rpcError.message); return; }
    setMessage(approve ? "Sponsored giveaway approved and opened." : "Sponsored giveaway rejected; member funding has been refunded.");
    router.refresh();
  }

  async function saveDrawTime(id:string) {
    if (!admin) return;
    const value=drawTimes[id];
    if (!value) { setError("Choose a winner generation date and time."); return; }
    const date=new Date(value);
    if (Number.isNaN(date.getTime()) || date.getTime()<=Date.now()) { setError("Choose a future date and time."); return; }
    setBusy(true); setError(""); setMessage("");
    const {error:rpcError}=await (createClient() as any).rpc("trc_sponsored_giveaway_set_draw_at",{p_giveaway_id:id,p_draw_at:date.toISOString()});
    setBusy(false);
    if (rpcError) { setError(rpcError.message); return; }
    setMessage("Schedule saved. At the scheduled time, the TRC system automatically draws and announces winners. No admin can select a winner.");
    router.refresh();
  }

  async function transferOBA() {
    if (!admin || !obaEmail.trim()) return;
    const campaign=giveaways.find(g=>g.slug==="oba-nimlan-50000-trc-sponsored-giveaway");
    if (!campaign) { setError("The OBA NIMLAN campaign is not available to prepare yet."); return; }
    if (!window.confirm("Transfer 50,000 TRC Coin from your admin wallet to OBA NIMLAN, then prepare her giveaway for funding from her own wallet?")) return;
    setBusy(true); setError(""); setMessage("");
    const {data,error:rpcError}=await (createClient() as any).rpc("trc_sponsored_giveaway_transfer_admin_to_sponsor",{p_giveaway_id:campaign.id,p_sponsor_email:obaEmail.trim()});
    setBusy(false);
    if (rpcError) { setError(rpcError.message); return; }
    setMessage("50,000 TRC Coin transferred from the admin wallet to OBA NIMLAN. Her giveaway is now waiting for her to fund it from her own TRC wallet.");
    router.refresh();
  }

  async function fundExisting(id:string) {
    if (!currentUser) return;
    setBusy(true); setError(""); setMessage("");
    const {data,error:rpcError}=await (createClient() as any).rpc("trc_sponsored_giveaway_fund_existing",{p_giveaway_id:id});
    setBusy(false);
    if (rpcError) { setError(rpcError.message); return; }
    setMessage("Your 50,000 TRC Coin sponsorship has been transferred into the giveaway reserve. The giveaway is now live.");
    router.refresh();
  }

  async function inviteOba(e:React.FormEvent) {
    e.preventDefault(); if (!admin) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response=await fetch("/api/admin/giveaways/sponsor-invite",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:obaEmail.trim()})});
      const data=await response.json();
      if (!response.ok) throw new Error(data.error||"Could not invite sponsor.");
      setMessage(`Password setup email submitted to Resend for ${data.email || obaEmail.trim()}. OBA's TRC username is ${data.username}. She should use that username with the password she chooses when signing in.`);
    } catch(err) { setError(err instanceof Error?err.message:"Could not invite sponsor."); }
    finally { setBusy(false); }
  }

  async function recordExternalGift(e:React.FormEvent) {
    e.preventDefault(); if (!admin) return;
    setBusy(true); setError(""); setMessage("");
    const {data,error:rpcError}=await (createClient() as any).rpc("trc_giveaway_gifter_record_external",{p_sponsor_name:externalSponsor.trim(),p_amount_ngn:Number(externalValue),p_prize_type:externalType,p_reference:null,p_is_anonymous:externalAnonymous});
    setBusy(false);
    if (rpcError) { setError(rpcError.message); return; }
    setMessage(`External giveaway recorded: ${format(data.trc_coin_equivalent)} TRC Coin equivalent (₦${format(data.trc_coin_equivalent)}).`);
    setExternalSponsor(""); setExternalValue("5000"); setExternalAnonymous(false); router.refresh();
  }

  return <section className="trc-sheet space-y-5 rounded-2xl p-5 sm:p-6" data-sponsored-giveaways>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="trc-eyebrow">Community-funded prize draws</div>
        <h2 className="mt-1 font-display text-xl font-bold text-white">Sponsored TRC Coin Giveaways</h2>
        <p className="mt-1 max-w-3xl text-xs text-zinc-400">Free entry for members aged 18+. Your TRC account must have a valid age declaration. At least two distinct TRC IDs must enter before the draw can select winners. If fewer than two enter by the scheduled cutoff, the giveaway is cancelled and the remaining prize pool is returned to its funding source. One entry per TRC ID. Winners receive withdrawable TRC Coin. 1 TRC Coin = ₦1 before trader-specific P2P rates.</p>
      </div>
      <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-bold text-amber-200">Minimum sponsor pool: 20,000 TRC</span>
    </div>
    {error ? <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">{error}</div> : null}
    {message ? <div role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">{message}</div> : null}
    {currentUser && giveaways.some(g => g.status === "open" && !entered.has(g.id)) ? (
      <InlineAdultDeclaration source="giveaway" onConfirmed={markAgeConfirmed} />
    ) : null}

    <form onSubmit={createSponsoredGiveaway} className="grid gap-3 rounded-xl border border-white/10 bg-black/20 p-4">
      <div className="text-sm font-bold text-white">{admin ? "Create a sponsored giveaway" : "Sponsor a giveaway"}</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <input required value={title} onChange={e=>setTitle(e.target.value)} placeholder="Giveaway title" className="trc-field"/>
        <input required={!anonymous} value={sponsor} onChange={e=>setSponsor(e.target.value)} disabled={anonymous} placeholder={anonymous ? "Anonymous sponsor" : "Sponsor name"} className="trc-field"/>
        <input required type="number" min="20000" step="1" value={pool} onChange={e=>setPool(e.target.value)} placeholder="Total prize pool (TRC Coin)" className="trc-field"/>
        <input required type="number" min="1" max="100" step="1" value={winnerCount} onChange={e=>setWinnerCount(e.target.value)} placeholder="Number of winners" className="trc-field"/>
      </div>
      <div className="text-xs text-amber-200">Each winner receives {format(preview)} TRC Coin (₦{format(preview)}). Total pool: {format(pool)} TRC Coin (₦{format(pool)}).</div>
      <textarea value={description} onChange={e=>setDescription(e.target.value)} rows={2} placeholder="Giveaway details (optional)" className="trc-field"/>
      <div className="grid gap-2 sm:grid-cols-2">
        <input type="url" value={sponsorUrl} onChange={e=>setSponsorUrl(e.target.value)} placeholder="Sponsor action URL (TikTok, livestream, etc.)" className="trc-field"/>
        <input value={sponsorMessage} onChange={e=>setSponsorMessage(e.target.value)} placeholder="What entrants must do (e.g. follow my TikTok)" className="trc-field"/>
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
        <label className="flex items-center gap-2"><input type="checkbox" checked={anonymous} onChange={e=>setAnonymous(e.target.checked)}/> Display me as an anonymous sponsor</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={followRequired} onChange={e=>setFollowRequired(e.target.checked)}/> Ask entrants to follow the sponsor account (optional)</label>
      </div>
      {!anonymous ? <div className="grid gap-2 sm:grid-cols-2">
        <input value={imageUrl} onChange={e=>setImageUrl(e.target.value)} placeholder="Sponsor image URL (optional)" className="trc-field"/>
        <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e=>setImageFile(e.target.files?.[0]||null)} className="trc-field"/>
      </div> : <p className="text-[11px] text-zinc-500">Your name and picture will be hidden from the public giveaway.</p> }
      {admin ? <div className="space-y-2 rounded-lg border border-amber-400/20 p-3">
        <label className="flex items-center gap-2 text-xs text-zinc-200"><input type="checkbox" checked={cashBacked} onChange={e=>setCashBacked(e.target.checked)}/> Record externally received cash backing (admin only)</label>
        {cashBacked ? <input required value={receipt} onChange={e=>setReceipt(e.target.value)} placeholder="Cash receipt / reconciliation reference" className="trc-field"/> : null}
        <p className="text-[11px] text-zinc-400">Use this only when the platform has already received the equivalent cash. No sponsor wallet will be debited.</p>
      </div> : null}
      <button disabled={busy || !currentUser} className="trc-gold-btn min-h-11 rounded-xl px-4 text-xs disabled:opacity-50">{busy ? "Please wait…" : cashBacked ? "Publish cash-backed giveaway" : "Fund and publish giveaway"}</button>
      {!currentUser ? <p className="text-[11px] text-zinc-500">Sign in to sponsor a giveaway. Members fund sponsorship from their ordinary TRC Coin balance.</p> : null}
    </form>

    {winners.length>0 ? <section className="space-y-3 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4">
      <div><h3 className="font-display text-base font-bold text-white">Recent Giveaway Winners</h3><p className="mt-1 text-[11px] text-zinc-400">Public winner announcements. Prizes are credited immediately when selected.</p></div>
      {winners.slice(0,10).map(w=><div key={w.id} className="rounded-lg border border-white/10 bg-black/15 p-3 text-xs text-zinc-200">
        {w.winner_username ? <><Link href={`/profile/${w.winner_username}`} className="font-bold text-emerald-200 underline underline-offset-2">{w.winner_display_name || w.winner_username}</Link><span className="ml-1 text-zinc-300">(@{w.winner_username})</span></> : <strong>{w.winner_display_name || `TRC ID ${w.winner_trc_id}`}</strong>}
        <span className="ml-1 text-[10px] text-zinc-400">TRC ID: {w.winner_trc_id}</span>
        {" "}won <strong>{format(w.prize_amount)} TRC Coin (₦{format(w.prize_amount)})</strong> in{" "}
        <Link href={w.giveaway_slug ? `/giveaways/${w.giveaway_slug}` : "/giveaways"} className="font-bold text-amber-200 underline underline-offset-2">{w.giveaway_title || "a sponsored giveaway"}</Link>
        {" "}from {w.sponsor_display_name || "Anonymous Sponsor"}.
        {currentUser?.username && w.winner_username === currentUser.username ? (
          <Link href="/marketplace/sell?asset=trc_coin" className="ml-2 inline-flex min-h-8 items-center rounded-lg bg-emerald-300 px-3 text-[11px] font-black text-[#07111F]">Sell your prize via P2P</Link>
        ) : null}
      </div>)}
    </section> : null}
    <div className="space-y-3">
      {giveaways.length===0 ? <p className="text-sm text-zinc-400">No sponsored giveaways are open yet.</p> : giveaways.map(g=>{
        const won = winners.filter(w=>w.giveaway_id===g.id).sort((a,b)=>a.winner_number-b.winner_number);
        const count = Number(g.entries_count)||0;
        // The public and owner views expose remaining balances; reconstruct
        // the original target only for the live draw progress indicator.
        const totalWinnerTarget = won.length + Math.max(0,Number(g.winner_count)||0);
        return <article key={g.id} className="grid gap-4 rounded-xl border border-white/10 bg-black/20 p-4 sm:grid-cols-[112px_1fr]">
          <div className="flex min-h-24 items-center justify-center overflow-hidden rounded-lg bg-white/5">
            {g.sponsor_image_url ? <img src={g.sponsor_image_url} alt={g.sponsor_name} className="h-full max-h-36 w-full object-cover"/> : <span className="text-3xl text-amber-300">✦</span>}
          </div>
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">Sponsored by {g.is_anonymous ? "Anonymous Sponsor" : g.sponsor_name}</span><span className="text-[10px] uppercase text-zinc-400">{g.status}</span></div>
            <h3 className="font-display text-base font-bold text-white">{g.title}</h3>
            {g.description ? <p className="text-xs text-zinc-400">{g.description}</p> : null}
            {g.sponsor_message ? <div className="rounded-lg border border-amber-400/25 bg-amber-400/5 p-3 text-xs text-amber-100"><strong>Sponsor request (optional):</strong> {g.sponsor_message}</div> : null}
            {g.sponsor_url ? <a href={g.sponsor_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center rounded-lg border border-amber-400/40 px-3 text-xs font-bold text-amber-200 underline underline-offset-2">Open sponsor link / livestream</a> : null}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div className="trc-row p-2"><div className="text-[10px] text-zinc-400">Remaining prize pool</div><div className="text-sm font-black text-amber-200">{format(g.prize_pool)} TRC</div><div className="text-[10px] text-zinc-500">₦{format(g.prize_pool)} left</div></div>
              <div className="trc-row p-2"><div className="text-[10px] text-zinc-400">Winners remaining</div><div className="text-sm font-black text-white">{g.winner_count}</div><div className="text-[10px] text-zinc-500">{format(g.prize_per_winner)} TRC each</div></div>
              <div className="trc-row p-2"><div className="text-[10px] text-zinc-400">Unique TRC IDs entered</div><div className="text-sm font-black text-white">{count}</div><div className="text-[10px] text-zinc-500">Live count · one entry each</div></div>
            </div>
            {g.status==="open" && g.draw_at ? <div className="rounded-xl border border-blue-400/25 bg-blue-400/5 p-3 text-xs text-blue-100"><div className="font-black uppercase tracking-wider">System draw scheduled</div><p className="mt-1">Entries close at {new Date(g.draw_at).toLocaleString("en-NG",{timeZone:"Africa/Lagos"})} Lagos time. The server will randomly select and announce each winner. No admin or sponsor can choose a winner.</p></div> : null}
            {g.status==="drawing" ? <div role="status" aria-live="polite" className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3"><div className="flex items-center gap-3"><div className="relative grid h-16 w-16 shrink-0 place-items-center" aria-hidden="true"><div className="absolute inset-0 rounded-full border-4 border-dashed border-emerald-300/80 animate-spin motion-reduce:animate-none"/><span className="font-display text-sm font-black text-emerald-100">TRC</span></div><div><div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-200"><span className="inline-block h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-300"/> Live system draw</div><p className="mt-1 text-xs text-zinc-200">The TRC server is randomly selecting winner {Math.min(won.length+1,totalWinnerTarget)} of {totalWinnerTarget}. Watch the draw here; each result appears automatically as soon as the system announces it.</p></div></div></div> : null}
            {g.status==="completed" && g.draw_result_note ? <div className="rounded-xl border border-white/10 bg-black/20 p-3 text-xs text-zinc-200">{g.draw_result_note}{Number(g.draw_refunded_amount||0)>0 ? <span className="mt-1 block text-zinc-400">Returned to funding source: {format(g.draw_refunded_amount||0)} TRC Coin.</span> : null}</div> : null}
            {admin && g.status==="pending_review" ? <div className="flex flex-wrap gap-2"><button disabled={busy} onClick={()=>review(g.id,true)} className="trc-gold-btn min-h-10 rounded-lg px-4 text-xs">Approve and open</button><button disabled={busy} onClick={()=>review(g.id,false)} className="trc-btn-quiet min-h-10 rounded-lg px-4 text-xs">Reject and refund</button></div> : null}
            {g.status==="draft" && currentUser && g.sponsor_user_id===currentUser.id ? <button type="button" disabled={busy} onClick={()=>fundExisting(g.id)} className="trc-gold-btn min-h-11 w-full rounded-lg text-xs sm:w-auto sm:px-6">Fund {format(g.prize_pool)} TRC Coin & publish giveaway</button> : null}
            {g.status==="pending_review" && !admin ? <div className="text-xs text-amber-200">Awaiting TRC admin review. Your sponsorship is reserved.</div> : null}
            {g.status==="open" && !entered.has(g.id) ? <div className="space-y-2">
              <button disabled={busy || (Boolean(currentUser) && !ageConfirmed)} onClick={()=>enter(g.id)} className="trc-gold-btn min-h-10 w-full rounded-lg text-xs sm:w-auto sm:px-6 disabled:cursor-not-allowed disabled:opacity-50">{!currentUser ? "Sign up to enter" : ageConfirmed ? "Enter free — one entry per TRC ID" : "Confirm 18+ above to enter"}</button>
            </div> : g.status==="open" ? <div className="text-xs font-bold text-emerald-300">✓ Your TRC ID is entered</div> : null}
            {admin ? <div className="grid gap-2 rounded-lg border border-white/10 p-3 sm:grid-cols-[1fr_1fr_auto]">
              <input value={editNames[g.id] ?? g.sponsor_name} onChange={e=>setEditNames(v=>({...v,[g.id]:e.target.value}))} aria-label="Sponsor display name" className="trc-field" placeholder="Sponsor name"/>
              <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={e=>{const file=e.target.files?.[0];if(file)setEditFiles(v=>({...v,[g.id]:file}));}} className="trc-field"/>
              <button type="button" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{let url=g.sponsor_image_url;const file=editFiles[g.id];if(file){const form=new FormData();form.append("file",file);const res=await fetch("/api/giveaways/sponsor-image",{method:"POST",body:form});const body=await res.json();if(!res.ok)throw new Error(body.error||"Image upload failed");url=body.url;}const {error:e}=await (createClient() as any).rpc("trc_sponsored_giveaway_admin_update",{p_giveaway_id:g.id,p_sponsor_name:editNames[g.id]??g.sponsor_name,p_sponsor_image_url:url});if(e)throw e;setMessage("Sponsor details updated.");router.refresh();}catch(err){setError(err instanceof Error?err.message:"Could not update sponsor details.");}finally{setBusy(false);}}} className="trc-btn-quiet min-h-10 rounded-lg px-3 text-xs">Save sponsor details</button>
            </div> : null}
            {admin && ["open","paused"].includes(g.status) ? <button type="button" disabled={busy} onClick={()=>cancelGiveaway(g.id)} className="trc-btn-quiet min-h-9 rounded-lg px-3 text-[11px] text-rose-200">Cancel & return unused pool</button> : null}
            {admin && g.status==="open" ? <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 p-3">
              <label className="text-[11px] text-zinc-400" htmlFor={`draw-time-${g.id}`}>Winner generation time</label>
              <input id={`draw-time-${g.id}`} type="datetime-local" value={drawTimes[g.id] ?? (g.draw_at ? new Date(new Date(g.draw_at).getTime() + 60 * 60 * 1000).toISOString().slice(0,16) : "")} onChange={e=>setDrawTimes(v=>({...v,[g.id]:e.target.value}))} className="trc-field min-w-0 flex-1"/>
              <button type="button" disabled={busy} onClick={()=>saveDrawTime(g.id)} className="trc-btn-quiet min-h-10 rounded-lg px-3 text-xs">Save time</button>
              {g.draw_at ? <span className="w-full text-[10px] text-zinc-500">Scheduled: {new Date(g.draw_at).toLocaleString("en-NG",{timeZone:"Africa/Lagos"})} (Lagos time)</span> : null}
            </div> : null}

            {won.length>0 ? <div className="space-y-2 border-t border-white/10 pt-2"><div className="text-[10px] font-bold uppercase text-zinc-400">Winners announced — prizes credited immediately</div>{won.map(w=><div key={w.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200"><span>Winner {w.winner_number}: {w.winner_username ? <><Link href={`/profile/${w.winner_username}`} className="font-bold underline underline-offset-2 hover:text-white">{w.winner_display_name || w.winner_username}</Link><span className="ml-1 text-emerald-100">(@{w.winner_username})</span></> : `TRC ID ${w.winner_trc_id}`} · TRC ID {w.winner_trc_id} · {format(w.prize_amount)} TRC Coin (₦{format(w.prize_amount)})</span>{currentUser?.username && w.winner_username === currentUser.username ? <Link href="/marketplace/sell?asset=trc_coin" className="font-bold text-amber-200 underline underline-offset-2">Sell via P2P</Link> : <span className="text-[10px] uppercase text-emerald-300">Credited</span>}</div>)}<p className="text-[11px] text-zinc-400">Each winner receives their prize immediately in the Withdrawable Prize wallet and a notification. They can sell it through the <a href="/marketplace/sell?asset=trc_coin" className="text-amber-200 underline">P2P marketplace</a>.</p></div> : null}
            <div className="flex flex-wrap items-center gap-3"><a href={`/giveaways/${g.slug}`} className="break-all text-[11px] text-zinc-400 underline">{siteOrigin ? `${siteOrigin}/giveaways/${g.slug}` : `/giveaways/${g.slug}`}</a><button type="button" onClick={()=>copyGiveawayLink(g.slug)} className="text-[11px] font-bold text-amber-200 underline underline-offset-2">{copiedSlug===g.slug ? "Giveaway link copied" : "Copy direct giveaway link"}</button></div>
          </div>
        </article>;
      })}
    </div>
    <div className="grid gap-3 rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-4 sm:grid-cols-2">
      <div>
        <div className="text-sm font-black text-white">Need to add or cash out TRC Coin?</div>
        <p className="mt-1 text-xs text-zinc-300">Use the P2P marketplace. Traders set their own rates, so the Naira amount depends on the offer you choose.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="/marketplace/buy?asset=trc_coin" className="trc-gold-btn inline-flex min-h-11 items-center rounded-lg px-4 text-xs font-black">DEPOSIT / BUY TRC COIN</a>
          <a href="/marketplace/sell?asset=trc_coin" className="trc-btn-quiet inline-flex min-h-11 items-center rounded-lg px-4 text-xs font-black">WITHDRAW / SELL TRC COIN</a>
        </div>
      </div>
      <div>
        <label className="text-xs font-bold text-white" htmlFor="giveaway-coin-estimate">Estimate Naira from your TRC Coin</label>
        <input id="giveaway-coin-estimate" type="number" min="0" step="1" value={coinAmount} onChange={e=>setCoinAmount(e.target.value)} className="trc-field mt-2 w-full" placeholder="Enter TRC Coin amount"/>
        {minRate==null ? <p className="mt-2 text-xs text-zinc-400">No active trader buy offers are available right now. Open the sell marketplace to see current rates.</p> : <p className="mt-2 text-xs text-emerald-200">Current active trader offers estimate: ₦{format(estimatedLow||0)} – ₦{format(estimatedHigh||0)} for {format(coinAmount)} TRC Coin. Rates vary by trader; this is indicative, not a guaranteed payout.</p>}
      </div>
    </div>
    {leaderboard.length>0 ? <div className="space-y-3 border-t border-white/10 pt-4">
      <h3 className="font-display text-base font-bold text-white">TRC Giveaway Gifters Leaderboard</h3>
      <p className="text-[11px] text-zinc-400">Recognises TRC Coin prizes and the Naira-equivalent value of recharge-card and other recorded giveaways.</p>
      {leaderboard.slice(0,10).map((g,i)=><div key={`${g.sponsor_name}-${i}`} className="flex items-center justify-between gap-3 rounded-lg border border-white/10 p-3 text-xs"><span className="font-bold text-white">#{i+1} {g.sponsor_name} <span className="font-normal text-zinc-500">· {g.gifts_count} gifts</span></span><span className="text-right font-bold text-amber-200">{format(g.total_trc_coin)} TRC <span className="block text-[10px] text-zinc-400">₦{format(g.total_naira_value)}</span></span></div>)}
    </div> : null}
    {admin ? <form onSubmit={inviteOba} className="grid gap-2 rounded-xl border border-amber-400/20 p-4 sm:grid-cols-[1fr_auto]">
      <div className="text-xs font-bold text-white sm:col-span-2">Create OBA NIMLAN's normal TRC account</div>
      <input required type="email" value={obaEmail} onChange={e=>setObaEmail(e.target.value)} placeholder="OBA NIMLAN's email address" className="trc-field"/>
      <button disabled={busy||!obaEmail.trim()} className="trc-gold-btn min-h-10 rounded-lg px-4 text-xs">Send secure account invitation</button>
      <p className="text-[11px] text-zinc-400 sm:col-span-2">No password is needed here. TRC emails a secure password setup link. OBA then signs in with the TRC username shown in the success message and the password she chooses.</p>
    </form> : null}
    {admin && giveaways.some(g=>g.slug==="oba-nimlan-50000-trc-sponsored-giveaway" && g.funding_source==="platform_cash" && g.status==="draft") ? <div className="rounded-xl border border-amber-400/20 p-4">
      <div className="text-xs font-bold text-white">Transfer OBA's first sponsorship from the admin wallet</div>
      <p className="mt-1 text-[11px] text-zinc-400">After OBA accepts her invitation and her TRC account is created, enter the same email and transfer 50,000 TRC Coin to her ordinary wallet. She then funds and publishes the giveaway herself.</p>
      <button type="button" disabled={busy||!obaEmail.trim()} onClick={transferOBA} className="trc-gold-btn mt-3 min-h-10 rounded-lg px-4 text-xs">Transfer 50,000 TRC Coin to OBA</button>
    </div> : null}
    {admin ? <form onSubmit={recordExternalGift} className="grid gap-2 rounded-xl border border-white/10 p-4 sm:grid-cols-4">
      <div className="text-xs font-bold text-white sm:col-span-4">Record a non-coin giveaway for the gifter leaderboard</div>
      <input required value={externalSponsor} onChange={e=>setExternalSponsor(e.target.value)} placeholder="Sponsor name" className="trc-field"/>
      <input required type="number" min="1" value={externalValue} onChange={e=>setExternalValue(e.target.value)} placeholder="Naira prize value" className="trc-field"/>
      <select value={externalType} onChange={e=>setExternalType(e.target.value)} className="trc-field"><option value="recharge_card">Recharge card</option><option value="other">Other prize</option></select>
      <button disabled={busy} className="trc-btn-quiet min-h-10 rounded-lg text-xs">Record giveaway</button>
      <label className="flex items-center gap-2 text-[11px] text-zinc-300 sm:col-span-4"><input type="checkbox" checked={externalAnonymous} onChange={e=>setExternalAnonymous(e.target.checked)}/> Record this sponsor anonymously</label>
    </form> : null}
  </section>;
}
