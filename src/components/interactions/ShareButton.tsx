"use client";

import { useState } from "react";
import { Share2, Check } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { TrcPageContext } from "@/lib/interactions/types";

export function ShareButton({
  url,
  title,
  context,
  signedIn,
}: {
  url: string;
  title?: string;
  context?: TrcPageContext;
  signedIn?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  async function share() {
    const absolute =
      url.startsWith("http")
        ? url
        : `${window.location.origin}${url.startsWith("/") ? url : `/${url}`}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: title || "The Remnant Clan", url: absolute });
      } else {
        await navigator.clipboard.writeText(absolute);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      await navigator.clipboard.writeText(absolute).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }

    if (signedIn && context?.contentType && context.contentId) {
      const supabase = createClient();
      await supabase.from("trc_share_events").insert({
        content_type: context.contentType,
        content_id: context.contentId,
        page_context: context.pageType,
        page_id: context.pageId,
      });
    }
  }

  return (
    <button
      type="button"
      onClick={share}
      className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-300 hover:border-amber-400/40 hover:text-amber-200"
    >
      {copied ? <Check className="h-3.5 w-3.5" /> : <Share2 className="h-3.5 w-3.5" />}
      {copied ? "Copied" : "Share"}
    </button>
  );
}
