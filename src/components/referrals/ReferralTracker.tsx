"use client";

import { useEffect } from "react";

export const REFERRAL_STORAGE_KEY = "trc_ref_code";

export function ReferralTracker() {
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get("ref")?.trim().replace(/^@/, "");
      if (ref && /^[a-zA-Z0-9_.-]{3,32}$/.test(ref)) {
        localStorage.setItem(REFERRAL_STORAGE_KEY, ref);
      }
    } catch {
      // Ignore storage access errors in restricted webviews
    }
  }, []);

  return null;
}
