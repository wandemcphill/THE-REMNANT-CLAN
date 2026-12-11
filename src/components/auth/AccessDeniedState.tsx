"use client";

import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import {
  adminPrivilegeLabel,
  type AdminPagePrivilege,
} from "@/lib/auth/admin-page-gate";

export function AccessDeniedState({
  title = "Access denied",
  description = "This desk is limited to authorized clan staff.",
  required,
  actionLabel = "Back to home",
  actionHref = "/",
  className = "",
}: {
  title?: string;
  description?: string;
  required?: AdminPagePrivilege;
  actionLabel?: string;
  actionHref?: string;
  className?: string;
}) {
  const detail = required
    ? `${description} Required: ${adminPrivilegeLabel(required)}.`
    : description;

  return (
    <div className={`space-y-4 ${className}`} data-testid="access-denied">
      <StatusBanner
        tone="error"
        title={title}
        message={
          required
            ? `You need ${adminPrivilegeLabel(required)} privileges to open this desk.`
            : "You do not have permission to open this desk."
        }
      />
      <EmptyState
        eyebrow="Executive suite"
        title={title}
        description={detail}
        actionLabel={actionLabel}
        actionHref={actionHref}
      />
    </div>
  );
}
