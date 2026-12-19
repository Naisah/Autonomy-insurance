// Premium formula v1 (spec 02 section 6, spec 03 section 8): the server is the authority.
// Same rule as packages/contracts/src/premium.ts; the test checks every shared vector.
// Integer centavos on exact rationals, round half up once at the end. No discount (D1).

export const FORMULA_VERSION = 'v1';

export const LIMITS = { ageMin: 18, ageMax: 65, coverageMin: 500_000, coverageMax: 20_000_000, terms: [10, 20, 30] as const };

export interface PremiumInput {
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

const ageScaled = (age: number) => 1000n + BigInt(Math.max(0, age - 25)) * 32n;
const termScaled = (term: number) => 1000n + BigInt(term - 10) * 12n;

/** n / d rounded half up, for non-negative n and positive d. */
const roundHalfUp = (n: bigint, d: bigint) => (2n * n + d) / (2n * d);

export function premiumCentavos(i: PremiumInput): bigint {
  return roundHalfUp(BigInt(i.coverageAmount) * 7n * ageScaled(i.age) * termScaled(i.termYears), 100_000_000n);
}

export function money(centavos: bigint): string {
  const neg = centavos < 0n;
  const a = neg ? -centavos : centavos;
  return `${neg ? '-' : ''}${a / 100n}.${(a % 100n).toString().padStart(2, '0')}`;
}

/** base = coverage / 1000 x 0.70; the two adjustments add up to the total exactly. */
export function breakdown(i: PremiumInput): Breakdown {
  const base = roundHalfUp(BigInt(i.coverageAmount) * 7n, 100n);
  const afterAge = roundHalfUp(BigInt(i.coverageAmount) * 7n * ageScaled(i.age), 100_000n);
  const total = premiumCentavos(i);
  return {
    base: money(base),
    ageAdjustment: money(afterAge - base),
    termAdjustment: money(total - afterAge),
    monthlyPremium: money(total),
    formulaVersion: FORMULA_VERSION,
  };
}
