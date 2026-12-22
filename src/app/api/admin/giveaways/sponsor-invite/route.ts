import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { isClanAdmin, usernameToInternalAuthEmail } from "@/lib/clan-config";

export const runtime = "nodejs";

const SPONSOR_NAME = "OBA NIMLAN";
const INTERNAL_USER_SCAN_PAGE_SIZE = 1000;
const INTERNAL_USER_SCAN_MAX_PAGES = 50;

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

function appOrigin(): string {
  const configured =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.TRC_APP_URL ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://remnantclan.co";

  const url = new URL(configured);
  if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
    throw new Error("TRC site URL must use HTTPS in production.");
  }
  return url.origin;
}

async function findAccountByContactEmail(
  service: NonNullable<ReturnType<typeof createServiceRoleClient>>,
  email: string,
): Promise<{ user: User | null; allUsers: User[]; error?: string }> {
  const allUsers: User[] = [];
  let matchedUser: User | null = null;

  for (let page = 1; page <= INTERNAL_USER_SCAN_MAX_PAGES; page += 1) {
    const { data, error } = await service.auth.admin.listUsers({
      page,
      perPage: INTERNAL_USER_SCAN_PAGE_SIZE,
    });

    if (error) {
      return { user: null, allUsers, error: "Could not look up the sponsor's TRC account." };
    }

    const pageUsers = data.users ?? [];
    allUsers.push(...pageUsers);

    const matches = pageUsers.filter((candidate) =>
      candidate.email?.toLowerCase() === email ||
      (typeof candidate.app_metadata?.contact_email === "string" &&
        candidate.app_metadata.contact_email.toLowerCase() === email),
    );

    if (matches.length > 1 || (matches.length === 1 && matchedUser)) {
      return {
        user: null,
        allUsers,
        error: "More than one TRC account is linked to this email. An administrator must reconcile those accounts first.",
      };
    }

    if (matches.length === 1) matchedUser = matches[0];

    if (pageUsers.length < INTERNAL_USER_SCAN_PAGE_SIZE) {
      return { user: matchedUser, allUsers };
    }
  }

  return {
    user: null,
    allUsers,
    error: "The account directory is too large to search safely. Please contact TRC technical support.",
  };
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user: adminUser } } = await supabase.auth.getUser();
  if (!adminUser) return jsonError("Sign in required", 401);

  const { data: adminProfile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", adminUser.id)
    .maybeSingle();

  if (!adminProfile || !isClanAdmin(adminProfile.role)) {
    return jsonError("Admin access required", 403);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return jsonError("Invalid request body", 400);
  }

  const email = typeof (payload as { email?: unknown })?.email === "string"
    ? (payload as { email: string }).email.trim().toLowerCase()
    : "";

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonError("Enter a valid email address for the sponsor", 400);
  }

  const service = createServiceRoleClient();
  if (!service) return jsonError("Secure account setup is unavailable", 503);

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.TRC_FROM_EMAIL?.trim();
  if (!resendApiKey || !from) {
    return jsonError("TRC's Resend email settings are incomplete. Check RESEND_API_KEY and TRC_FROM_EMAIL.", 503);
  }

  let siteOrigin: string;
  try {
    siteOrigin = appOrigin();
  } catch {
    return jsonError("TRC's public site URL is not configured correctly.", 503);
  }

  const lookup = await findAccountByContactEmail(service, email);
  if (lookup.error) return jsonError(lookup.error, 409);

  let username = "";
  let account = lookup.user;

  if (account) {
    const { data: profile, error: profileError } = await service
      .from("profiles")
      .select("username,display_name")
      .eq("id", account.id)
      .maybeSingle();

    if (profileError || !profile) {
      return jsonError("The existing TRC account has no matching profile. Please contact TRC technical support.", 409);
    }

    username = String(profile.username || account.user_metadata?.username || "").trim();
    if (!username) {
      return jsonError("The existing TRC account has no username. Please contact TRC technical support.", 409);
    }
  } else {
    do {
      username = `clan_${randomUUID().replace(/-/g, "").slice(0, 8)}`;
    } while (
      lookup.allUsers.some((candidate) =>
        candidate.email?.toLowerCase() === usernameToInternalAuthEmail(username),
      )
    );
  }

  const internalEmail = usernameToInternalAuthEmail(username);
  const aliasOwner = lookup.allUsers.find(
    (candidate) =>
      candidate.email?.toLowerCase() === internalEmail &&
      candidate.id !== account?.id,
  );
  if (aliasOwner) {
    return jsonError("The sponsor's TRC username is already assigned to another account. Please contact TRC technical support.", 409);
  }

  const displayName = account?.user_metadata?.display_name ||
    account?.user_metadata?.full_name ||
    SPONSOR_NAME;

  const userMetadata = {
    ...(account?.user_metadata ?? {}),
    username,
    name: SPONSOR_NAME,
    full_name: SPONSOR_NAME,
    display_name: displayName,
    account_origin: "sponsored_giveaway_sponsor",
  };
  const appMetadata = {
    ...(account?.app_metadata ?? {}),
    contact_email: email,
    account_origin: "sponsored_giveaway_sponsor",
  };

  if (account) {
    const { data, error } = await service.auth.admin.updateUserById(account.id, {
      email: internalEmail,
      email_confirm: true,
      user_metadata: userMetadata,
      app_metadata: appMetadata,
    });

    if (error || !data.user) {
      return jsonError("Could not prepare the existing TRC account for username-based sign-in.", 500);
    }
    account = data.user;
  } else {
    const { data, error } = await service.auth.admin.createUser({
      email: internalEmail,
      email_confirm: true,
      user_metadata: userMetadata,
      app_metadata: appMetadata,
    });

    if (error || !data.user) {
      return jsonError("Could not create the sponsor's TRC account.", 500);
    }
    account = data.user;
  }

  if (!account) return jsonError("The sponsor account could not be prepared.", 500);
  const accountId = account.id;

  const { data: linkData, error: linkError } = await service.auth.admin.generateLink({
    type: "recovery",
    email: internalEmail,
  });

  const tokenHash = linkData?.properties?.hashed_token;
  if (linkError || !tokenHash) {
    return jsonError("The TRC account is ready, but its password setup link could not be generated. Please retry.", 502);
  }

  const setupUrl = new URL("/auth/set-password", siteOrigin);
  setupUrl.searchParams.set("token_hash", tokenHash);
  setupUrl.searchParams.set("type", "recovery");

  const safeName = escapeHtml(SPONSOR_NAME);
  const safeUsername = escapeHtml(username);
  const safeUrl = escapeHtml(setupUrl.toString());
  const html = `
    <div style="margin:0;padding:32px 16px;background:#0b1020;color:#f8fafc;font-family:Arial,Helvetica,sans-serif">
      <div style="max-width:560px;margin:0 auto;padding:28px;border:1px solid #273449;border-radius:16px;background:#111a2e">
        <p style="margin:0 0 12px;color:#e8bd63;font-size:12px;font-weight:700;letter-spacing:1px">THE REMNANT CLAN</p>
        <h1 style="margin:0 0 16px;font-size:24px;line-height:1.3">Set your TRC password</h1>
        <p style="font-size:15px;line-height:1.6">Hello ${safeName}, your TRC account is ready. Use the secure button below to choose your own password.</p>
        <p style="margin:20px 0;padding:14px;border-radius:10px;background:#0b1020;font-size:14px;line-height:1.6">Your TRC username: <strong>${safeUsername}</strong></p>
        <p style="margin:24px 0"><a href="${safeUrl}" style="display:inline-block;padding:14px 22px;border-radius:10px;background:#e8bd63;color:#111827;text-decoration:none;font-weight:700">Set my password</a></p>
        <p style="font-size:13px;line-height:1.6;color:#cbd5e1">After setting your password, sign in to TRC with the username above and your new password. This link is personal to your account; do not forward it.</p>
        <p style="font-size:12px;line-height:1.6;color:#94a3b8">If you did not expect this message, you can ignore it.</p>
      </div>
    </div>`;

  const text = [
    `Hello ${SPONSOR_NAME},`,
    "",
    "Your TRC account is ready. Use this secure link to choose your password:",
    setupUrl.toString(),
    "",
    `Your TRC username is: ${username}`,
    "After setting your password, sign in to TRC with this username and the password you chose.",
    "",
    "If you did not expect this message, you can ignore it.",
  ].join("\n");

  let resendResponse: Response;
  try {
    resendResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `trc-sponsor-password-${accountId}-${tokenHash}`,
      },
      body: JSON.stringify({
        from,
        to: [email],
        subject: "Set your password for The Remnant Clan",
        html,
        text,
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return jsonError("The TRC account is ready, but Resend could not be reached. Please retry the password email.", 502);
  }

  const resendPayload = await resendResponse.json().catch(() => ({})) as {
    id?: string;
    message?: string;
    name?: string;
  };

  if (!resendResponse.ok) {
    const detail = typeof resendPayload.message === "string"
      ? resendPayload.message
      : "Resend rejected the message.";
    return jsonError(`The TRC account is ready, but the password email was not accepted: ${detail}`, 502);
  }

  return NextResponse.json({
    invited: true,
    user_id: accountId,
    username,
    email,
    email_id: resendPayload.id ?? null,
    provider: "resend",
  });
}
