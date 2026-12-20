"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Gamepad2, MessageCircle, Send, Smile } from "lucide-react";
import { TrcEmojiStickerPicker, type CatalogSticker } from "@/components/stickers/TrcEmojiStickerPicker";
import { errMsg, get, post, type Json } from "./api";
import { PlayLauncherModal, type LauncherActivity } from "./PlayLauncherModal";
import { btnPrimary, btnQuiet, Chip, Notice } from "./ui";

interface Msg { id: string; mine: boolean; kind: string; body: string; createdAt: number; sticker: { id: string; assetUrl: string | null } | null; card: { chatChallengeId: string; gameLabel: string; modeLabel: string } | null }
interface Sugg { openers: Array<{ id: string; text: string }>; replies: Array<{ id: string; text: string }>; questions: Array<{ id: string; text: string }> }
interface Wa { mine: { enabled: boolean; hasNumber: boolean; requestedByThem: boolean }; theirs: { enabled: boolean; requestedByMe: boolean; link: string | null } }
interface Ch { id: string; status: string; mine: boolean; message: string; gameLabel: string; modeLabel: string; token: string | null; redirectTo: string | null; canRespond: boolean; canCancel: boolean; canStart: boolean }

/** Chat for ONE active match. Text, emoji, stickers, and unified Play invitations. */
export function ChatPanel({
  matchId,
  otherName,
  playOpenExternal,
  onPlayOpenExternalChange,
}: {
  matchId: string;
  otherName: string;
  playOpenExternal?: boolean;
  onPlayOpenExternalChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [sugg, setSugg] = useState<Sugg | null>(null);
  const [wa, setWa] = useState<Wa | null>(null);
  const [challenges, setChallenges] = useState<Ch[]>([]);
  const [games, setGames] = useState<LauncherActivity[]>([]);
  const [picker, setPicker] = useState(false);
  const [panel, setPanel] = useState<null | "wa">(null);
  const [playOpenLocal, setPlayOpenLocal] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const playOpen = playOpenExternal ?? playOpenLocal;
  const setPlayOpen = useCallback(
    (open: boolean) => {
      setPlayOpenLocal(open);
      onPlayOpenExternalChange?.(open);
    },
    [onPlayOpenExternalChange],
  );

  const loadMsgs = useCallback(async () => {
    try { const r = await get<{ messages: Msg[] }>(`matches/${matchId}/messages`); setMsgs(r.messages); } catch (e) { setErr(errMsg(e)); }
  }, [matchId]);
  const loadAux = useCallback(async () => {
    const [w, c] = await Promise.allSettled([get<Wa>(`matches/${matchId}/whatsapp`), get<{ data?: Ch[]; items?: Ch[] }>(`matches/${matchId}/challenges`)]);
    if (w.status === "fulfilled") setWa(w.value);
    if (c.status === "fulfilled") setChallenges(c.value.data ?? c.value.items ?? []);
  }, [matchId]);

  useEffect(() => { void loadMsgs(); void loadAux(); get<Sugg>(`matches/${matchId}/suggestions`).then(setSugg).catch(() => undefined); get<{ games: LauncherActivity[] }>("challenge-games").then((r) => setGames(r.games)).catch(() => undefined); }, [matchId, loadMsgs, loadAux]);
  useEffect(() => { const t = setInterval(() => { void loadMsgs(); void loadAux(); }, 8000); return () => clearInterval(t); }, [loadMsgs, loadAux]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);

  async function send(payload: { body?: string; stickerId?: string }) {
    setBusy(true); setErr(null);
    try { await post(`matches/${matchId}/messages`, payload); setText(""); setPicker(false); await loadMsgs(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }
  async function act(fn: () => Promise<unknown>) {
    setBusy(true); setErr(null);
    try { await fn(); await loadAux(); await loadMsgs(); } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }
  async function respond(c: Ch, action: "accept" | "decline" | "cancel") {
    setBusy(true); setErr(null);
    try {
      const r = await post<Json & { acceptPath?: string | null; lobbyPath?: string | null }>(`matches/${matchId}/challenges/${c.id}/${action}`);
      if (action === "accept" && r.acceptPath) {
        // Hand off to the EXISTING platform accept endpoint, which starts the arena match for both players.
        const res = await fetch(r.acceptPath, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        const j = (await res.json().catch(() => ({}))) as { redirectTo?: string; error?: string };
        if (res.ok && j.redirectTo) { router.push(j.redirectTo); return; }
        if (r.lobbyPath) { router.push(r.lobbyPath); return; }
        throw new Error(j.error ?? "Could not start the game");
      }
      await loadAux(); await loadMsgs();
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  async function resumeAccepted(c: Ch) {
    if (!c.token) return;
    setBusy(true);
    setErr(null);
    try {
      const path = "/api/challenges/" + encodeURIComponent(c.token) + "/accept";
      const res = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      });
      const result = (await res.json().catch(() => ({}))) as { redirectTo?: string; error?: string };
      if (!res.ok) throw new Error(result.error ?? "Could not start the accepted game");
      if (result.redirectTo) {
        router.push(result.redirectTo);
        return;
      }
      throw new Error("The challenge is accepted but the room is not ready yet. Try again shortly.");
    } catch (e) {
      setErr(errMsg(e));
      await loadAux();
    } finally {
      setBusy(false);
    }
  }

  const chips = sugg ? [...sugg.replies, ...(msgs.length === 0 ? sugg.openers : []), ...sugg.questions].slice(0, 8) : [];
  const live = challenges.filter((c) => ["proposed", "accepted"].includes(c.status));

  return (
    <div className="trc-card flex h-[min(36rem,calc(100dvh-22rem))] min-h-[22rem] flex-col rounded-2xl lg:h-[calc(100dvh-18rem)]">
      <div className="flex-1 space-y-2 overflow-y-auto p-3 sm:p-4" aria-live="polite">
        {msgs.length === 0 ? <p className="py-8 text-center text-sm text-[var(--trc-ink-muted)]">You matched with {otherName}. Say hello, or tap a suggestion below.</p> : null}
        {msgs.map((m) => (
          <div key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
            {m.kind === "system" ? (
              <div className="mx-auto max-w-[85%] rounded-xl border border-[var(--trc-border-strong)] px-3 py-2 text-center text-sm text-[var(--trc-ink-soft)]">{m.body}{m.card ? <span className="mt-1 block text-xs text-[var(--trc-ink-muted)]">{m.card.gameLabel} · {m.card.modeLabel}</span> : null}</div>
            ) : m.sticker ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={m.sticker.assetUrl ?? ""} alt={m.body} className="h-28 w-28 object-contain" />
            ) : (
              <p className={`max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${m.mine ? "bg-[var(--trc-cta-bg)] text-[var(--trc-cta-ink)]" : "bg-[var(--trc-surface-2)] text-[var(--trc-ink)]"}`}>{m.body}</p>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {live.length > 0 ? (
        <div className="space-y-1 border-t border-[var(--trc-border)] px-3 py-2">
          {live.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span><Gamepad2 className="mr-1 inline h-4 w-4" aria-hidden />{c.gameLabel} · {c.modeLabel} <Chip>{c.status === "accepted" ? "accepted" : c.mine ? "waiting for reply" : "challenge for you"}</Chip></span>
              <span className="flex gap-1.5">
                {c.canRespond ? <><button className={btnPrimary} disabled={busy} onClick={() => respond(c, "accept")}>Accept and play</button><button className={btnQuiet} disabled={busy} onClick={() => respond(c, "decline")}>Decline</button></> : null}
                {c.canCancel ? <button className={btnQuiet} disabled={busy} onClick={() => respond(c, "cancel")}>Withdraw</button> : null}
                {c.status === "accepted" && c.redirectTo ? <button className={btnPrimary} onClick={() => router.push(c.redirectTo!)}>Join game</button> : null}
                {c.canStart && c.token ? <button className={btnPrimary} disabled={busy} onClick={() => void resumeAccepted(c)}>Start game</button> : null}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {chips.length > 0 ? (
        <div className="flex gap-1.5 overflow-x-auto border-t border-[var(--trc-border)] px-3 py-2" aria-label="Suggestions">
          {chips.map((c) => <Chip key={c.id} onClick={() => setText(c.text)}>{c.text}</Chip>)}
        </div>
      ) : null}

      {err ? <div className="px-3 pb-2"><Notice kind="error">{err}</Notice></div> : null}

      <PlayLauncherModal
        open={playOpen}
        otherName={otherName}
        activities={games}
        busy={busy}
        onClose={() => setPlayOpen(false)}
        onInvite={async (sel) => {
          await act(async () => {
            await post(`matches/${matchId}/challenges`, sel);
            setPlayOpen(false);
          });
        }}
      />

      {panel === "wa" && wa ? (
        <div className="space-y-2 border-t border-[var(--trc-border)] p-3 text-sm">
          <p className="font-medium">WhatsApp for this chat</p>
          <p className="text-[var(--trc-ink-muted)]">Off by default. A number is only ever shared by its owner, only to this match, and you can turn it off at any time.</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2"><input type="checkbox" checked={wa.mine.enabled} disabled={busy || (!wa.mine.hasNumber && !wa.mine.enabled)} onChange={(e) => act(() => post(`matches/${matchId}/whatsapp`, { enabled: e.target.checked }))} /> Share my WhatsApp with {otherName}</label>
            {!wa.mine.hasNumber ? <a className="text-xs underline" href="/connections/profile">Add your number first</a> : null}
            {wa.mine.requestedByThem && !wa.mine.enabled ? <Chip tone="info">{otherName} asked for your WhatsApp</Chip> : null}
          </div>
          {wa.theirs.link ? <a className={btnPrimary} href={wa.theirs.link} target="_blank" rel="noopener noreferrer">Open {otherName} on WhatsApp</a>
            : <button className={btnQuiet} disabled={busy || wa.theirs.requestedByMe} onClick={() => act(() => post(`matches/${matchId}/whatsapp/request`))}>{wa.theirs.requestedByMe ? "Request sent" : `Ask ${otherName} for WhatsApp`}</button>}
        </div>
      ) : null}

      {picker ? <div className="border-t border-[var(--trc-border)] p-2"><TrcEmojiStickerPicker compact onSelectEmoji={(e) => setText((t) => t + e)} onSelectSticker={(s: CatalogSticker) => void send({ stickerId: s.id })} /></div> : null}

      <form className="flex items-end gap-1.5 border-t border-[var(--trc-border)] p-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void send({ body: text.trim() }); }}>
        <button type="button" className={btnQuiet} aria-label="Emoji and stickers" aria-pressed={picker} onClick={() => setPicker((v) => !v)}><Smile className="h-5 w-5" /></button>
        <button type="button" className={`${btnQuiet} inline-flex items-center gap-1`} aria-label="Play games and quizzes" aria-pressed={playOpen} onClick={() => setPlayOpen(!playOpen)}><Gamepad2 className="h-4 w-4" /><span className="hidden sm:inline text-xs font-bold">Play</span></button>
        <button type="button" className={btnQuiet} aria-label="WhatsApp options" aria-pressed={panel === "wa"} onClick={() => setPanel(panel === "wa" ? null : "wa")}><MessageCircle className="h-5 w-5" /></button>
        <textarea className="trc-field min-h-10 flex-1 resize-none rounded-xl px-3 py-2 text-sm" rows={1} maxLength={2000} placeholder="Write a message" aria-label="Message" value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (text.trim()) void send({ body: text.trim() }); } }} />
        <button type="submit" className={btnPrimary} disabled={busy || !text.trim()} aria-label="Send"><Send className="h-4 w-4" /></button>
      </form>
      <p className="px-3 pb-2 text-[11px] text-[var(--trc-ink-muted)]">Text, emoji and stickers only. Photos and videos cannot be sent in Connections chats.</p>
    </div>
  );
}
