"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

interface RegistrationPromptModalProps {
  open: boolean;
  onClose: () => void;
  reason?: string;
}

/** One door: send the member to the main auth card instead of a second form. */
export function RegistrationPromptModal({
  open,
  onClose,
}: RegistrationPromptModalProps) {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!open) return;
    const next =
      pathname && pathname.startsWith("/") && !pathname.startsWith("//")
        ? pathname
        : "/";
    onClose();
    router.push(`/auth?next=${encodeURIComponent(next)}&mode=login`);
  }, [open, onClose, pathname, router]);

  return null;
}
