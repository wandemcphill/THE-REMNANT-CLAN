"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Circle, Square, Upload } from "lucide-react";
import { errMsg, upload } from "./api";
import { btnPrimary, btnQuiet, Notice } from "./ui";

const MAX_SECONDS = 30;

/** Records (or picks) a short video introduction (“Hi, I’m …, I do …”), captures a poster frame, and uploads both. */
export function VideoRecorder({ onUploaded }: { onUploaded: () => void }) {
  const liveRef = useRef<HTMLVideoElement>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const started = useRef(0);
  const [state, setState] = useState<"idle" | "recording" | "review" | "uploading">("idle");
  const [secs, setSecs] = useState(0);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const supported = typeof window !== "undefined" && "MediaRecorder" in window && Boolean(navigator.mediaDevices?.getUserMedia);

  const stopStream = () => { streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; };
  useEffect(() => () => { stopStream(); if (timer.current) clearInterval(timer.current); }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const finish = useCallback((type: string) => {
    const b = new Blob(chunks.current, { type });
    setDuration(Math.min(MAX_SECONDS, (Date.now() - started.current) / 1000));
    setBlob(b); setUrl(URL.createObjectURL(b)); setState("review"); stopStream();
  }, []);

  async function start() {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 720 } }, audio: true });
      streamRef.current = stream;
      if (liveRef.current) { liveRef.current.srcObject = stream; await liveRef.current.play().catch(() => undefined); }
      const mime = ["video/webm;codecs=vp9,opus", "video/webm", "video/mp4"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.current.push(e.data); };
      rec.onstop = () => finish(rec.mimeType || "video/webm");
      recRef.current = rec; started.current = Date.now(); setSecs(0); rec.start(1000); setState("recording");
      timer.current = setInterval(() => {
        const s = Math.floor((Date.now() - started.current) / 1000);
        setSecs(s);
        if (s >= MAX_SECONDS) stop();
      }, 250);
    } catch {
      setErr("We could not open your camera. Check permissions, or choose a video file instead.");
    }
  }
  function stop() { if (timer.current) { clearInterval(timer.current); timer.current = null; } if (recRef.current && recRef.current.state !== "inactive") recRef.current.stop(); }

  function pick(file: File | null) {
    if (!file) return;
    setErr(null);
    const v = document.createElement("video");
    const u = URL.createObjectURL(file);
    v.preload = "metadata"; v.src = u;
    v.onloadedmetadata = () => {
      if (v.duration > MAX_SECONDS + 0.5) { setErr(`Keep it under ${MAX_SECONDS} seconds.`); URL.revokeObjectURL(u); return; }
      setDuration(v.duration); setBlob(file); setUrl(u); setState("review");
    };
    v.onerror = () => { setErr("That video could not be read."); URL.revokeObjectURL(u); };
  }

  async function poster(videoUrl: string): Promise<Blob> {
    return new Promise((resolve, reject) => {
      const v = document.createElement("video");
      v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = videoUrl;
      v.onloadeddata = () => { v.currentTime = Math.min(0.5, (v.duration || 1) / 2); };
      v.onseeked = () => {
        const c = document.createElement("canvas");
        const scale = Math.min(1, 640 / (v.videoWidth || 640));
        c.width = Math.round((v.videoWidth || 640) * scale); c.height = Math.round((v.videoHeight || 360) * scale);
        c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
        c.toBlob((b) => (b ? resolve(b) : reject(new Error("no frame"))), "image/jpeg", 0.85);
      };
      v.onerror = () => reject(new Error("no frame"));
    });
  }

  async function send() {
    if (!blob || !url) return;
    setState("uploading"); setErr(null);
    try {
      const ext = blob.type.includes("mp4") ? "mp4" : blob.type.includes("quicktime") ? "mov" : "webm";
      const form = new FormData();
      form.set("file", new File([blob], `intro.${ext}`, { type: blob.type || "video/webm" }));
      form.set("poster", new File([await poster(url)], "poster.jpg", { type: "image/jpeg" }));
      form.set("durationSeconds", String(Math.max(1, Math.round(duration * 10) / 10)));
      form.set("isIntro", "1");
      await upload("media/video", form);
      setBlob(null); setUrl(null); setState("idle"); onUploaded();
    } catch (e) { setErr(errMsg(e)); setState("review"); }
  }
  function discard() { setBlob(null); setUrl(null); setState("idle"); }

  return (
    <div className="space-y-3">
      <p className="text-sm text-[var(--trc-ink-muted)]">Say hello in up to {MAX_SECONDS} seconds: your name and what you do. People who can’t see your face yet will only see a blurred still.</p>
      {err ? <Notice kind="error">{err}</Notice> : null}
      {state === "idle" ? (
        <div className="flex flex-wrap gap-2">
          {supported ? <button type="button" className={btnPrimary} onClick={start}><Circle className="h-4 w-4 fill-current" aria-hidden /> Record</button> : null}
          <label className={`${btnQuiet} cursor-pointer`}><Upload className="h-4 w-4" aria-hidden /> Choose a video<input type="file" accept="video/mp4,video/webm,video/quicktime" className="sr-only" onChange={(e) => pick(e.target.files?.[0] ?? null)} /></label>
        </div>
      ) : null}
      {state === "recording" ? (
        <div className="space-y-2">
          <video ref={liveRef} muted playsInline className="aspect-video w-full max-w-md rounded-xl bg-black" aria-label="Camera preview" />
          <div className="flex items-center gap-3"><button type="button" className={btnPrimary} onClick={stop}><Square className="h-4 w-4 fill-current" aria-hidden /> Stop</button><span role="timer" className="text-sm tabular-nums">{secs}s / {MAX_SECONDS}s</span></div>
        </div>
      ) : null}
      {(state === "review" || state === "uploading") && url ? (
        <div className="space-y-2">
          <video src={url} controls playsInline className="aspect-video w-full max-w-md rounded-xl bg-black" aria-label="Review your video" />
          <div className="flex gap-2"><button type="button" className={btnPrimary} disabled={state === "uploading"} onClick={send}>{state === "uploading" ? "Uploading…" : "Use this video"}</button><button type="button" className={btnQuiet} disabled={state === "uploading"} onClick={discard}>Retake</button></div>
        </div>
      ) : null}
    </div>
  );
}
