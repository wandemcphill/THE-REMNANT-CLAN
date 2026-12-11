export type TemplateSpec = {
  event: string;
  params: readonly string[];
  text: string;
};

export const TEMPLATES = {
  trc_competition_published: {
    event: "competition_published",
    params: ["title", "url"],
    text: "{title} is published. {url}",
  },
  trc_voting_open: {
    event: "voting_open",
    params: ["title", "url"],
    text: "Voting is open for {title}. {url}",
  },
  trc_voting_closing: {
    event: "voting_closing",
    params: ["title", "url"],
    text: "Voting closes soon for {title}. {url}",
  },
  trc_voting_closed: {
    event: "voting_closed",
    params: ["title", "url"],
    text: "Voting is closed for {title}. {url}",
  },
  trc_round_results: {
    event: "results_published",
    params: ["title", "url"],
    text: "Results are published for {title}. {url}",
  },
  trc_next_round: {
    event: "next_round",
    params: ["title", "url"],
    text: "The next round is available: {title}. {url}",
  },
  trc_raffle_open: {
    event: "raffle_open",
    params: ["title", "url"],
    text: "{title}. {url}",
  },
  trc_raffle_closing: {
    event: "raffle_closing",
    params: ["title", "url"],
    text: "Raffle sales close soon. {title}. {url}",
  },
  trc_raffle_closed: {
    event: "raffle_closed",
    params: ["title", "url"],
    text: "Raffle sales are closed. {title}. {url}",
  },
  trc_raffle_winner: {
    event: "raffle_winner",
    params: ["title", "rank", "payout", "url"],
    text: "{title}. You won rank {rank}. Prize {payout} is in your withdrawable balance. {url}",
  },
  trc_raffle_result: {
    event: "raffle_personal",
    params: ["title", "outcome", "url"],
    text: "{title}. {outcome}. {url}",
  },
  trc_arena_winner: {
    event: "arena_winner",
    params: ["title", "payout", "url"],
    text: "{title}. Prize {payout} TRC is in your withdrawable balance. {url}",
  },
  trc_host_live: {
    event: "host_live",
    params: ["title", "url"],
    text: "{title} is live. {url}",
  },
  trc_affiliate_live: {
    event: "affiliate_live",
    params: ["title", "url"],
    text: "{title} is live. {url}",
  },
  trc_session_reminder: {
    event: "session_reminder",
    params: ["title", "url"],
    text: "Upcoming session: {title}. {url}",
  },
  trc_sponsor_offer: {
    event: "sponsor_campaign_active",
    params: ["title", "url"],
    text: "Sponsor offer: {title}. {url}",
  },
} as const satisfies Record<string, TemplateSpec>;

export type TemplateKey = keyof typeof TEMPLATES;

const EVENT_TEMPLATE_ALIASES: Record<string, TemplateKey> = {
  platform_live: "trc_host_live",
  sponsor_offer: "trc_sponsor_offer",
};

export function templateForEvent(eventType: string): TemplateKey | null {
  if (Object.prototype.hasOwnProperty.call(EVENT_TEMPLATE_ALIASES, eventType)) {
    return EVENT_TEMPLATE_ALIASES[eventType];
  }
  const found = (Object.entries(TEMPLATES) as [TemplateKey, TemplateSpec][]).find(
    ([, spec]) => spec.event === eventType
  );
  return found ? found[0] : null;
}

export function orderedTemplateParams(
  templateKey: string,
  variables: Record<string, string | null | undefined>
): string[] {
  const spec = TEMPLATES[templateKey as TemplateKey];
  if (!spec) {
    throw new Error("unknown template");
  }
  return spec.params.map((name) => {
    const value = variables[name];
    if (!value) throw new Error(`missing template variable ${name}`);
    return value;
  });
}

export function renderTemplate(
  templateKey: string,
  variables: Record<string, string | null | undefined>
): string {
  const spec = TEMPLATES[templateKey as TemplateKey];
  if (!spec) throw new Error("unknown template");
  const ordered = orderedTemplateParams(templateKey, variables);
  let text: string = spec.text;
  spec.params.forEach((name, index) => {
    text = text.replaceAll(`{${name}}`, ordered[index]);
  });
  return text;
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    switch (char) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

export function safeMessageUrl(url: string | null | undefined, allowedHosts: string[]): string | null {
  const value = String(url || "").trim();
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return null;
    if (!allowedHosts.map((host) => host.toLowerCase()).includes(parsed.hostname.toLowerCase())) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
