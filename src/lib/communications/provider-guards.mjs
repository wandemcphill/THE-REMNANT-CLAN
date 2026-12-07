import { createHmac, timingSafeEqual } from "node:crypto";

function safeEqual(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function metaSignatureValid(rawBody, header, appSecret) {
  if (!header || !appSecret) return false;
  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;
  return safeEqual(expected, header);
}

export function termiiSignatureValid(rawBody, header, secret) {
  if (!header || !secret) return false;
  const expected = createHmac("sha512", secret).update(rawBody).digest("hex");
  return safeEqual(expected, header);
}

export function sharedSecretValid(presented, expected) {
  if (!presented || !expected) return false;
  return safeEqual(presented, expected);
}

export function resendSignatureValid(rawBody, headers, secret) {
  if (!secret || !headers) return false;
  const id = headers.id || headers["svix-id"];
  const timestamp = headers.timestamp || headers["svix-timestamp"];
  const signature = headers.signature || headers["svix-signature"];
  if (!id || !timestamp || !signature) return false;
  const keyMaterial = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret;
  let key;
  try {
    key = Buffer.from(keyMaterial, "base64");
  } catch {
    return false;
  }
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${rawBody}`).digest("base64");
  const parts = String(signature).split(" ");
  return parts.some((part) => {
    const value = part.startsWith("v1,") ? part.slice(3) : part;
    return safeEqual(value, expected);
  });
}

export function stopKeyword(text) {
  return /^\s*(stop|stopall|unsubscribe)\b/i.test(String(text || ""));
}
