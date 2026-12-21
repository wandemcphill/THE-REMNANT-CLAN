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
  // Prefer the names consumed by the live adapters; retain legacy aliases during migration.
  const vapidPublicServer = (env.WEB_PUSH_VAPID_PUBLIC_KEY || env.TRC_VAPID_PUBLIC_KEY || "").trim();
  const vapidPublicClient = (env.NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY || env.NEXT_PUBLIC_TRC_VAPID_PUBLIC_KEY || "").trim();
  const vapidPrivate = (env.WEB_PUSH_VAPID_PRIVATE_KEY || env.TRC_VAPID_PRIVATE_KEY || "").trim();
  const vapidSubject = (env.WEB_PUSH_VAPID_SUBJECT || env.TRC_VAPID_SUBJECT || "").trim();

  const smsProvider = (env.TRC_SMS_PROVIDER || "termii").trim().toLowerCase();
  const smsApiKey = env.TRC_SMS_API_KEY || env.TRC_TERMII_API_KEY || env.TRC_AT_API_KEY;
  const smsSenderId = env.TRC_SMS_SENDER_ID || env.TRC_TERMII_SENDER_ID;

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
    otpPepperConfigured: present(env.TRC_OTP_PEPPER) || present(env.TRC_COMM_OTP_PEPPER),
    whatsappConfigured:
      present(env.META_WHATSAPP_TOKEN || env.TRC_WHATSAPP_ACCESS_TOKEN) &&
      present(env.META_WHATSAPP_PHONE_NUMBER_ID || env.TRC_WHATSAPP_PHONE_NUMBER_ID),
    smsTermiiConfigured:
      smsProvider === "termii" && present(smsApiKey) && present(smsSenderId),
    smsAfricasTalkingConfigured:
      smsProvider === "africastalking" &&
      present(smsApiKey) &&
      present(smsSenderId) &&
      present(env.TRC_AT_USERNAME),
    emailResendConfigured:
      present(env.RESEND_API_KEY || env.TRC_RESEND_API_KEY) &&
      present(env.TRC_FROM_EMAIL || env.TRC_RESEND_FROM_EMAIL),
    webPushServerConfigured,
    webPushClientKeyMatches,
  };
}
