import { describe, expect, it } from 'vitest';
import { checkProductionConfig, noPlaceholder, origin } from '../../src/config-check.js';

const rules = [
  { name: 'AUTH_JWT_PRIVATE_KEY', why: 'signing key' },
  { name: 'CORS_ORIGIN', why: 'web app', check: origin },
  { name: 'SECRET', why: 'service secret', check: noPlaceholder },
];

describe('production start-up check', () => {
  it('asks nothing outside production', () => {
    expect(checkProductionConfig(rules, { NODE_ENV: 'development' })).toEqual([]);
  });

  it('names each missing or wrong setting in production', () => {
    const problems = checkProductionConfig(rules, {
      NODE_ENV: 'production',
      CORS_ORIGIN: 'https://autonomy.onrender.com/',
      SECRET: 'change-me',
    });
    expect(problems).toHaveLength(3);
    expect(problems[0]).toMatch(/^AUTH_JWT_PRIVATE_KEY is not set/);
    expect(problems[1]).toMatch(/^CORS_ORIGIN must be an origin/);
    expect(problems[2]).toMatch(/^SECRET is still the example placeholder/);
  });

  it('passes good values', () => {
    expect(
      checkProductionConfig(rules, { NODE_ENV: 'production', AUTH_JWT_PRIVATE_KEY: 'pem', CORS_ORIGIN: 'https://autonomy.onrender.com', SECRET: 'a1b2c3' }),
    ).toEqual([]);
  });
});

describe('TRUST_PROXY', () => {
  it('is a hop count; true or junk trusts no proxy', async () => {
    const { trustedHops } = await import('../../src/app.js');
    const one = trustedHops('1') as (a: string, hop: number) => boolean;
    expect([one('10.0.0.1', 0), one('10.0.0.2', 1)]).toEqual([true, false]);
    const two = trustedHops(' 2 ') as (a: string, hop: number) => boolean;
    expect([two('a', 0), two('b', 1), two('c', 2)]).toEqual([true, true, false]);
    expect(trustedHops('true')).toBe(false);
    expect(trustedHops(undefined)).toBe(false);
    expect(trustedHops('0')).toBe(false);
  });
});
