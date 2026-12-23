export const FORMULA_VERSION = 'v1';

export interface PremiumInputs {
  age: number;
  coverageAmount: number;
  termYears: number;
}

/** The formula's inputs (contract EstimateRate, settings key estimate.rate). The Admin can change them. */
export interface EstimateRate {
  baseRate: number;
  ageFactorPerYear: number;
  ageFreeUntil: number;
  termFactorPerYear: number;
  formulaVersion: string;
}

/** Formula v1 (spec 02 section 6): the rate until an Admin saves another one. */
export const DEFAULT_RATE: EstimateRate = {
  baseRate: 0.7,
  ageFactorPerYear: 0.032,
  ageFreeUntil: 25,
  termFactorPerYear: 0.012,
  formulaVersion: FORMULA_VERSION,
};

export interface PremiumResult {
  monthlyPremiumCentavos: number;
  monthlyPremium: string;
  formulaVersion: string;
}

const TERM_BASE_YEARS = 10;

/** A decimal number as an exact fraction [numerator, denominator], read from its decimal digits. */
export function exact(x: number): [bigint, bigint] {
  if (!Number.isFinite(x) || x < 0) throw new RangeError(`rate value must be a finite number, 0 or more: ${x}`);
  let s = x.toString();
  if (s.includes('e')) s = x.toFixed(20).replace(/0+$/, '');
  const [whole, frac = ''] = s.split('.');
  return [BigInt(whole! + frac), 10n ** BigInt(frac.length)];
}

const roundHalfUp = (n: bigint, d: bigint) => (2n * n + d) / (2n * d);

/**
 * Centavos for the three running totals the breakdown shows: the base (units x baseRate), after
 * the age factor, and after the term factor (the premium). Exact fractions, each rounded half up
 * once, so no floating-point money.
 */
export function premiumSteps(inputs: PremiumInputs, rate: EstimateRate = DEFAULT_RATE): { base: number; afterAge: number; total: number } {
  const [bn, bd] = exact(rate.baseRate);
  const [an, ad] = exact(rate.ageFactorPerYear);
  const [tn, td] = exact(rate.termFactorPerYear);
  const yearsOver = BigInt(Math.max(0, inputs.age - rate.ageFreeUntil));
  const termYears = BigInt(inputs.termYears - TERM_BASE_YEARS);
  // units x baseRate x 100 centavos = coverage x baseRate / 10
  const baseN = BigInt(inputs.coverageAmount) * bn;
  const baseD = 10n * bd;
  const ageN = ad + yearsOver * an; // ageFactor = ageN / ad
  const termN = td + termYears * tn; // termFactor = termN / td
  return {
    base: Number(roundHalfUp(baseN, baseD)),
    afterAge: Number(roundHalfUp(baseN * ageN, baseD * ad)),
    total: Number(roundHalfUp(baseN * ageN * termN, baseD * ad * td)),
  };
}

/** Kept for callers of formula v1: the age factor x 1000. */
export function ageFactorScaled(age: number): bigint {
  return 1000n + BigInt(Math.max(0, age - DEFAULT_RATE.ageFreeUntil)) * 32n;
}

/** Kept for callers of formula v1: the term factor x 1000. */
export function termFactorScaled(termYears: number): bigint {
  return 1000n + BigInt(termYears - TERM_BASE_YEARS) * 12n;
}

export function monthlyPremiumCentavos(inputs: PremiumInputs, rate: EstimateRate = DEFAULT_RATE): number {
  return premiumSteps(inputs, rate).total;
}

export function formatMoney(centavos: number): string {
  const sign = centavos < 0 ? '-' : '';
  const absolute = Math.abs(centavos);
  const whole = Math.floor(absolute / 100);
  const fraction = (absolute % 100).toString().padStart(2, '0');
  return `${sign}${whole}.${fraction}`;
}

export function computePremium(inputs: PremiumInputs, rate: EstimateRate = DEFAULT_RATE): PremiumResult {
  const centavos = monthlyPremiumCentavos(inputs, rate);
  return {
    monthlyPremiumCentavos: centavos,
    monthlyPremium: formatMoney(centavos),
    formulaVersion: rate.formulaVersion,
  };
}
