import { describe, expect, it } from 'vitest';
import premiumVectors from '../test-vectors/premium.json';
import {
  computePremium,
  DEFAULT_RATE,
  FORMULA_VERSION,
  formatMoney,
  monthlyPremiumCentavos,
  premiumSteps,
} from '../src/premium';

describe('premium formula vectors', () => {
  it('uses the shared formula version', () => {
    expect(FORMULA_VERSION).toBe(premiumVectors.formulaVersion);
  });

  it('has at least 20 vectors', () => {
    expect(premiumVectors.vectors.length).toBeGreaterThanOrEqual(20);
  });

  it('includes the documented example vector', () => {
    const example = premiumVectors.vectors.find(
      (vector) =>
        vector.age === 30 &&
        vector.coverageAmount === 2000000 &&
        vector.termYears === 20,
    );
    expect(example).toBeDefined();
    expect(example?.expectedMonthlyPremium).toBe('1818.88');
    expect(example?.expectedCentavos).toBe(181888);
  });

  for (const vector of premiumVectors.vectors) {
    const inputs = {
      age: vector.age,
      coverageAmount: vector.coverageAmount,
      termYears: vector.termYears,
    };
    const label = `age ${vector.age}, coverage ${vector.coverageAmount}, term ${vector.termYears}`;

    it(`rounds ${label} to ${vector.expectedCentavos} centavos`, () => {
      expect(monthlyPremiumCentavos(inputs)).toBe(vector.expectedCentavos);
    });

    it(`formats ${label} as ${vector.expectedMonthlyPremium}`, () => {
      expect(formatMoney(vector.expectedCentavos)).toBe(
        vector.expectedMonthlyPremium,
      );
    });

    it(`returns the full result for ${label}`, () => {
      expect(computePremium(inputs)).toEqual({
        monthlyPremiumCentavos: vector.expectedCentavos,
        monthlyPremium: vector.expectedMonthlyPremium,
        formulaVersion: premiumVectors.formulaVersion,
      });
    });
  }
});

describe('premium with an Admin-saved rate', () => {
  const { rate, vectors } = premiumVectors.customRate;

  it('has the custom-rate vectors', () => {
    expect(vectors.length).toBeGreaterThanOrEqual(5);
  });

  it('defaults to formula v1', () => {
    expect(DEFAULT_RATE).toEqual({
      baseRate: premiumVectors.formula.baseRate,
      ageFactorPerYear: 0.032,
      ageFreeUntil: 25,
      termFactorPerYear: 0.012,
      formulaVersion: premiumVectors.formulaVersion,
    });
  });

  for (const vector of vectors) {
    const inputs = { age: vector.age, coverageAmount: vector.coverageAmount, termYears: vector.termYears };
    const label = `age ${vector.age}, coverage ${vector.coverageAmount}, term ${vector.termYears}`;

    it(`prices ${label} at the custom rate`, () => {
      expect(computePremium(inputs, rate)).toEqual({
        monthlyPremiumCentavos: vector.expectedCentavos,
        monthlyPremium: vector.expectedMonthlyPremium,
        formulaVersion: rate.formulaVersion,
      });
      const { base, afterAge, total } = premiumSteps(inputs, rate);
      expect({
        base: formatMoney(base),
        ageAdjustment: formatMoney(afterAge - base),
        termAdjustment: formatMoney(total - afterAge),
        monthlyPremium: formatMoney(total),
      }).toEqual(vector.expectedBreakdown);
    });
  }
});
