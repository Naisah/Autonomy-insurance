// Premium formula (spec 02 section 6, spec 03 section 8): the server is the authority.
// Same rule as packages/contracts/src/premium.ts; the test checks every shared vector.
// Integer centavos on exact rationals, round half up once per running total. No discount (D1).
// The four rate inputs come from the Admin setting estimate.rate; v1 is the default.

export const FORMULA_VERSION = 'v1';

export const LIMITS = { ageMin: 18, ageMax: 65, coverageMin: 500_000, coverageMax: 20_000_000, terms: [10, 20, 30] as const };

export interface PremiumInput {
  age: number;
  coverageAmount: number;
  termYears: number;
}

/** Contract EstimateRate without updatedAt. */
export interface Rate {
  baseRate: number;
  ageFactorPerYear: number;
  ageFreeUntil: number;
  termFactorPerYear: number;
  formulaVersion: string;
}

export const DEFAULT_RATE: Rate = { baseRate: 0.7, ageFactorPerYear: 0.032, ageFreeUntil: 25, termFactorPerYear: 0.012, formulaVersion: FORMULA_VERSION };

export interface Breakdown {
  base: string;
  ageAdjustment: string;
  termAdjustment: string;
  monthlyPremium: string;
  formulaVersion: string;
}

/** n / d rounded half up, for non-negative n and positive d. */
const roundHalfUp = (n: bigint, d: bigint) => (2n * n + d) / (2n * d);

/** A decimal rate value as an exact fraction, read from its decimal digits. */
function exact(x: number): [bigint, bigint] {
  if (!Number.isFinite(x) || x < 0) throw new RangeError(`rate value must be a finite number, 0 or more: ${x}`);
  let s = x.toString();
  if (s.includes('e')) s = x.toFixed(20).replace(/0+$/, '');
  const [whole, frac = ''] = s.split('.');
  return [BigInt(whole! + frac), 10n ** BigInt(frac.length)];
}

/** Centavos after the base, after the age factor and after the term factor (the premium). */
function steps(i: PremiumInput, rate: Rate) {
  const [bn, bd] = exact(rate.baseRate);
  const [an, ad] = exact(rate.ageFactorPerYear);
  const [tn, td] = exact(rate.termFactorPerYear);
  // units x baseRate x 100 centavos = coverage x baseRate / 10
  const baseN = BigInt(i.coverageAmount) * bn;
  const baseD = 10n * bd;
  const ageN = ad + BigInt(Math.max(0, i.age - rate.ageFreeUntil)) * an;
  const termN = td + BigInt(i.termYears - 10) * tn;
  return {
    base: roundHalfUp(baseN, baseD),
    afterAge: roundHalfUp(baseN * ageN, baseD * ad),
    total: roundHalfUp(baseN * ageN * termN, baseD * ad * td),
  };
}

export function premiumCentavos(i: PremiumInput, rate: Rate = DEFAULT_RATE): bigint {
  return steps(i, rate).total;
}

export function money(centavos: bigint): string {
  const neg = centavos < 0n;
  const a = neg ? -centavos : centavos;
  return `${neg ? '-' : ''}${a / 100n}.${(a % 100n).toString().padStart(2, '0')}`;
}

/** base = coverage / 1000 x baseRate; the two adjustments add up to the total exactly. */
export function breakdown(i: PremiumInput, rate: Rate = DEFAULT_RATE): Breakdown {
  const { base, afterAge, total } = steps(i, rate);
  return {
    base: money(base),
    ageAdjustment: money(afterAge - base),
    termAdjustment: money(total - afterAge),
    monthlyPremium: money(total),
    formulaVersion: rate.formulaVersion,
  };
}
