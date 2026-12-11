import type { StatusTone } from "@/components/ui/StatePrimitives";

/** Infer StatusBanner tone from free-form admin desk feedback copy. */
export function feedbackTone(message: string): StatusTone {
  if (
    /fail|error|could not|required|blocked|invalid|refused|cannot|denied|unavailable/i.test(
      message
    )
  ) {
    return "error";
  }
  if (
    /✓|saved|updated|queued|approved|paid|settled|opened|created|cancelled|requeued|generated|funded|granted|recorded|expired|converted|cleared|reopened|synced|published|posted|marked/i.test(
      message
    )
  ) {
    return "success";
  }
  return "info";
}
