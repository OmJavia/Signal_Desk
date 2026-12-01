/** Spec §11: below 20 items in the denominator, show "not enough data" instead of a rate. */
export const MIN_SAMPLE = 20;

export type Rate = { numerator: number; denominator: number; value: number | null };

export function rate(numerator: number, denominator: number): Rate {
  return { numerator, denominator, value: denominator >= MIN_SAMPLE ? numerator / denominator : null };
}

export function formatRate(r: Rate): string {
  return r.value === null ? "Not enough data" : `${(r.value * 100).toFixed(1)}%`;
}
