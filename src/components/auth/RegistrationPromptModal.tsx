"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

interface RegistrationPromptModalProps {
  open: boolean;
  onClose: () => void;
  reason?: string;
}

/**
 * Stay on the page. Public profiles remain underneath.
 * The auth card is still the only place a username is created.
 */
export function RegistrationPromptModal({
  open,
  onClose,
  reason = "use this part of the clan",
}: RegistrationPromptModalProps) {
  const pathname = usePathname();
  const next =
    pathname && pathname.startsWith("/") && !pathname.startsWith("//")
      ? pathname
      : "/";
  const registerHref = `/auth?next=${encodeURIComponent(next)}&mode=register`;
  const loginHref = `/auth?next=${encodeURIComponent(next)}&mode=login`;

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-4">
      <button
        type="button"
        aria-label="Keep browsing"
        className="absolute inset-0 bg-black/70"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="trc-register-title"
        className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto trc-card-glow rounded-3xl p-6"
      >
        <p className="text-sm font-semibold text-[var(--trc-blue)]">Clan account</p>
        <h2 id="trc-register-title" className="mt-1 text-xl font-black text-[var(--trc-ink)]">
          Register to {reason}
        </h2>
        <p className="mt-2 text-sm text-[var(--trc-ink-soft)]">
          You can keep browsing. Host, moderators, and gifter profiles stay on this page.
        </p>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Link href={registerHref} className="trc-gold-btn rounded-xl px-4 py-2.5 text-sm">
            Register
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="trc-btn-quiet rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer"
          >
            Keep browsing
          </button>
        </div>
        <Link href={loginHref} className="mt-4 inline-block text-sm font-semibold text-[var(--trc-blue)] hover:underline">
          Already have a username? Sign in
        </Link>
      </div>
    </div>
  );
}
