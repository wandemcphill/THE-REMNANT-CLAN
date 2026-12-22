/**
 * Fixed-point helpers for TRC Coin / NGN. Avoid IEEE float for rates and fiat.
 * Amounts are manipulated as integer minor units where possible, or via string Decimal-like ops.
 */

const COIN_SCALE = 4; // numeric(24,4)
const NGN_KOBO_SCALE = 2;

function assertFiniteNumberString(value: string | number, label: string): string {
  const raw = typeof value === "number" ? value.toFixed(12) : String(value).trim();
  if (!/^-?\d+(\.\d+)?$/.test(raw)) {
    throw new Error(`Invalid ${label}`);
  }
  return raw;
}

/** Scale a decimal string to integer minor units. */
export function toMinorUnits(value: string | number, scale: number): bigint {
  const raw = assertFiniteNumberString(value, "amount");
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [whole, frac = ""] = unsigned.split(".");
  const padded = (frac + "0".repeat(scale)).slice(0, scale);
  const asInt = BigInt(whole || "0") * 10n ** BigInt(scale) + BigInt(padded || "0");
  return negative ? -asInt : asInt;
}

export function fromMinorUnits(minor: bigint, scale: number): string {
  const negative = minor < 0n;
  const abs = negative ? -minor : minor;
  const base = 10n ** BigInt(scale);
  const whole = abs / base;
  const frac = (abs % base).toString().padStart(scale, "0");
  const trimmed = frac.replace(/0+$/, "");
  const body = trimmed.length ? `${whole.toString()}.${trimmed}` : whole.toString();
  return negative ? `-${body}` : body;
}

export function normalizeCoinAmount(value: string | number): string {
  return fromMinorUnits(toMinorUnits(value, COIN_SCALE), COIN_SCALE);
}

export function normalizeNgnAmount(value: string | number): string {
  return fromMinorUnits(toMinorUnits(value, NGN_KOBO_SCALE), NGN_KOBO_SCALE);
}

export function multiplyRate(qty: string | number, rateNgnPerCoin: string | number): string {
  const q = toMinorUnits(qty, COIN_SCALE);
  const r = toMinorUnits(rateNgnPerCoin, COIN_SCALE);
  // qty * rate with scale 4*4 = 8 → bring to NGN scale 2
  const product = q * r; // scale 8
  const ngnMinor = product / 10n ** BigInt(COIN_SCALE + COIN_SCALE - NGN_KOBO_SCALE);
  return fromMinorUnits(ngnMinor, NGN_KOBO_SCALE);
}

/** Paystack expects integer kobo. */
export function ngnToKobo(ngn: string | number): number {
  const minor = toMinorUnits(ngn, NGN_KOBO_SCALE);
  if (minor < 0n || minor > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("NGN amount out of range for Paystack kobo");
  }
  return Number(minor);
}

export function koboToNgn(kobo: number): string {
  if (!Number.isInteger(kobo)) throw new Error("kobo must be an integer");
  return fromMinorUnits(BigInt(kobo), NGN_KOBO_SCALE);
}

/**
 * Korapay NGN checkout requires a whole-naira integer.
 * At ₦0.80 / coin, qty must be divisible by 5 so fiat is a whole number.
 * Returns false for zero or negative products.
 */
export function korapayWholeNairaQty(
  qty: string | number,
  rateNgnPerCoin: string | number = "0.80"
): boolean {
  const quantityUnits = toMinorUnits(qty, COIN_SCALE);
  const rateUnits = toMinorUnits(rateNgnPerCoin, COIN_SCALE);
  if (quantityUnits <= 0n || rateUnits <= 0n) return false;

  // SQL settlement snapshots round qty × rate to two NGN decimals.
  // Match PostgreSQL round(numeric, 2) exactly instead of truncating the product.
  const product = quantityUnits * rateUnits; // scale 8
  const divisor = 10n ** BigInt(COIN_SCALE + COIN_SCALE - NGN_KOBO_SCALE);
  const roundedKobo = (product + divisor / 2n) / divisor;
  return roundedKobo > 0n && roundedKobo % 100n === 0n;
}

export function isKorapayCompatibleQty(
  qty: string | number,
  rateNgnPerCoin: string | number = "0.80"
): boolean {
  return korapayWholeNairaQty(qty, rateNgnPerCoin);
}

export function ngnToKorapayMajorUnits(ngn: string | number): number {
  const minor = toMinorUnits(ngn, NGN_KOBO_SCALE);
  if (minor % 100n !== 0n) {
    throw new Error("Korapay amount must be a whole number of NGN");
  }
  const major = minor / 100n;
  if (major > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("NGN amount out of range for Korapay");
  }
  return Number(major);
}

export function compareAmount(a: string | number, b: string | number, scale = COIN_SCALE): number {
  const left = toMinorUnits(a, scale);
  const right = toMinorUnits(b, scale);
  if (left === right) return 0;
  return left > right ? 1 : -1;
}

export function addAmounts(a: string | number, b: string | number, scale = COIN_SCALE): string {
  return fromMinorUnits(toMinorUnits(a, scale) + toMinorUnits(b, scale), scale);
}

export function subAmounts(a: string | number, b: string | number, scale = COIN_SCALE): string {
  return fromMinorUnits(toMinorUnits(a, scale) - toMinorUnits(b, scale), scale);
}

export function formatTrcCoin(value: string | number): string {
  return normalizeCoinAmount(value);
}

export function formatNgn(value: string | number): string {
  return `₦${normalizeNgnAmount(value)}`;
}
