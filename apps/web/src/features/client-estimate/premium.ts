import { ageFactorScaled, formatMoney, monthlyPremiumCentavos, FORMULA_VERSION } from '../../../../../packages/contracts/src/premium';

// Live premium on the page (story C1): the shared formula, no request, so it updates as the
// client types. The server recomputes on save and send and its number is the one stored.

export const LIMITS = { ageMin: 18, ageMax: 65, coverageMin: 500_000, coverageMax: 20_000_000, terms: [10, 20, 30] as const };

export interface Inputs {
  age: number;
  coverageAmount: number;
  termYears: number;
}

export interface Breakdown {
  base: string;
  ageAdjustment: string;
  termAdjustment: string;
  monthlyPremium: string;
  formulaVersion: string;
}

const roundHalfUp = (n: bigint, d: bigint) => (2n * n + d) / (2n * d);

/** Same split as the server: base, age adjustment, term adjustment, adding up to the total. */
export function breakdown(i: Inputs): Breakdown {
  const base = Number(roundHalfUp(BigInt(i.coverageAmount) * 7n, 100n));
  const afterAge = Number(roundHalfUp(BigInt(i.coverageAmount) * 7n * ageFactorScaled(i.age), 100_000n));
  const total = monthlyPremiumCentavos(i);
  return {
    base: formatMoney(base),
    ageAdjustment: formatMoney(afterAge - base),
    termAdjustment: formatMoney(total - afterAge),
    monthlyPremium: formatMoney(total),
    formulaVersion: FORMULA_VERSION,
  };
}

export type FieldErrors = Partial<Record<keyof Inputs, string>>;

/** Range messages, the same words the server sends back in `fields`. */
export function validate(raw: { age: string; coverageAmount: string; termYears: string }): { inputs: Inputs | null; errors: FieldErrors } {
  const errors: FieldErrors = {};
  const age = Number(raw.age);
  const coverage = Number(raw.coverageAmount.replace(/[,\s₱]/g, ''));
  const term = Number(raw.termYears);
  if (raw.age.trim() === '' || !Number.isInteger(age) || age < LIMITS.ageMin || age > LIMITS.ageMax) errors.age = 'Age must be 18 to 65';
  if (raw.coverageAmount.trim() === '' || !Number.isInteger(coverage) || coverage < LIMITS.coverageMin || coverage > LIMITS.coverageMax)
    errors.coverageAmount = 'Coverage must be ₱500,000 to ₱20,000,000';
  if (!(LIMITS.terms as readonly number[]).includes(term)) errors.termYears = 'Term must be 10, 20 or 30 years';
  return { inputs: Object.keys(errors).length ? null : { age, coverageAmount: coverage, termYears: term }, errors };
}
