/**
 * Deterministically allocates an exact total across weighted buckets.
 *
 * scale is the number of integer subunits per displayed unit:
 * 1 for whole TRC coins and 10,000 for TRC amounts with four decimal places.
 * Largest remainders are assigned by stable input order, so results are
 * repeatable and the returned amounts always add back to the original total.
 */
export function allocateProportionally(total: number, weights: number[], scale = 1): number[] {
  if (!Number.isSafeInteger(scale) || scale < 1) {
    throw new Error("Allocation scale must be a positive safe integer.");
  }
  if (!Number.isFinite(total) || total < 0) {
    throw new Error("Allocation total must be a finite non-negative amount.");
  }
  if (weights.some((weight) => !Number.isFinite(weight) || weight < 0)) {
    throw new Error("Allocation weights must be finite and non-negative.");
  }

  const toUnits = (value: number, label: string): bigint => {
    const units = Math.round(value * scale);
    if (!Number.isSafeInteger(units)) throw new Error(`${label} exceeds the safe allocation range.`);
    return BigInt(units);
  };

  const totalUnits = toUnits(total, "Allocation total");
  const weightUnits = weights.map((weight) => toUnits(weight, "Allocation weight"));
  if (totalUnits === 0n) return weights.map(() => 0);
  const weightTotal = weightUnits.reduce((sum, weight) => sum + weight, 0n);
  if (weightTotal === 0n) {
    throw new Error("A positive allocation total requires at least one positive weight.");
  }

  const rows = weightUnits.map((weight, index) => {
    const numerator = totalUnits * weight;
    return { index, units: numerator / weightTotal, remainder: numerator % weightTotal };
  });
  let remaining = totalUnits - rows.reduce((sum, row) => sum + row.units, 0n);
  const order = rows.slice().sort((a, b) => {
    if (a.remainder === b.remainder) return a.index - b.index;
    return a.remainder > b.remainder ? -1 : 1;
  });
  for (let i = 0; remaining > 0n; i = (i + 1) % order.length) {
    rows[order[i].index].units += 1n;
    remaining -= 1n;
  }

  const result = new Array<number>(weights.length).fill(0);
  for (const row of rows) result[row.index] = Number(row.units) / scale;
  return result;
}
