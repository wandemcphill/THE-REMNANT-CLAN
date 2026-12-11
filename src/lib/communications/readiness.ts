/**
 * Safe boolean-only readiness inspector for TRC communications providers and worker env.
 * NEVER returns secret values, keys, tokens, or private contact addresses.
 */
export interface CommsProviderReadiness {
  serviceRoleConfigured: boolean;
  workerSecretConfigured: boolean;
  otpPepperConfigured: boolean;
  whatsappConfigured: boolean;
  smsTermiiConfigured: boolean;
  smsAfricasTalkingConfigured: boolean;
  emailResendConfigured: boolean;
  webPushServerConfigured: boolean;
  webPushClientKeyMatches: boolean;
}

function present(value: string | undefined): boolean {
  return Boolean(value && value.trim().length > 0);
}

export function readCommsProviderReadiness(
  env: Record<string, string | undefined> = process.env
): CommsProviderReadiness {
  const vapidPublicServer = (env.TRC_VAPID_PUBLIC_KEY || "").trim();
  const vapidPublicClient = (env.NEXT_PUBLIC_TRC_VAPID_PUBLIC_KEY || "").trim();
  const vapidPrivate = (env.TRC_VAPID_PRIVATE_KEY || "").trim();
  const vapidSubject = (env.TRC_VAPID_SUBJECT || "").trim();

  const webPushServerConfigured = Boolean(
    vapidPublicServer && vapidPrivate && vapidSubject
  );
  const webPushClientKeyMatches = Boolean(
    vapidPublicServer && vapidPublicClient && vapidPublicServer === vapidPublicClient
  );

  return {
    serviceRoleConfigured:
      present(env.NEXT_PUBLIC_SUPABASE_URL) && present(env.SUPABASE_SERVICE_ROLE_KEY),
    workerSecretConfigured:
      present(env.TRC_COMM_WORKER_SECRET) || present(env.TRC_COMM_DISPATCH_SECRET),
    otpPepperConfigured: present(env.TRC_COMM_OTP_PEPPER),
    whatsappConfigured:
      present(env.TRC_WHATSAPP_ACCESS_TOKEN) && present(env.TRC_WHATSAPP_PHONE_NUMBER_ID),
    smsTermiiConfigured:
      present(env.TRC_TERMII_API_KEY) && present(env.TRC_TERMII_SENDER_ID),
    smsAfricasTalkingConfigured:
      present(env.TRC_AT_API_KEY) && present(env.TRC_AT_USERNAME),
    emailResendConfigured:
      present(env.TRC_RESEND_API_KEY) && present(env.TRC_RESEND_FROM_EMAIL),
    webPushServerConfigured,
    webPushClientKeyMatches,
  };
}
