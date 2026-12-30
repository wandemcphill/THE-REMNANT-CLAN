"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { recordAuthFunnelEvent } from "@/lib/auth/auth-funnel";

/**
 * Counts pseudonymous browser sessions reaching the public application.
 * Only random session IDs are sent; no URL, query string, IP, user agent,
 * account identifier, or form data is collected.
 */
export function VisitorTracker() {
  const pathname = usePathname();

  useEffect(() => {
    void recordAuthFunnelEvent("page_view", "site");
  }, [pathname]);

  return null;
}
