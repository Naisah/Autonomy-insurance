// BUG-001: the lint-fixture runner must fail loudly when Spectral cannot run,
// instead of scoring every fixture as "no rule hits".
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script without type declarations
import { runSpectral } from '../scripts/check-lint-fixtures.mjs';

const thrower = (props: Record<string, unknown>) => () => {
  throw Object.assign(new Error('boom'), props);
};

describe('runSpectral', () => {
  it('returns [] when Spectral exits 0 with no output', () => {
    expect(runSpectral('cli.js', [], () => '')).toEqual([]);
  });

  it('returns the results when Spectral exits 1 with JSON (lint errors found)', () => {
    const results = [{ code: 'operation-x-roles', severity: 0 }];
    expect(runSpectral('cli.js', [], thrower({ status: 1, stdout: JSON.stringify(results) }))).toEqual(results);
  });

  it('throws on a spawn failure', () => {
    expect(() => runSpectral('cli.js', [], thrower({ code: 'ENOENT', status: null, stdout: '' }))).toThrow(
      /could not run Spectral/,
    );
  });

  it('throws when Spectral exits 1 but prints nothing', () => {
    expect(() => runSpectral('cli.js', [], thrower({ status: 1, stdout: '', stderr: 'crash' }))).toThrow(/printed no JSON/);
  });

  it('throws on another exit code', () => {
    expect(() => runSpectral('cli.js', [], thrower({ status: 2, stdout: '', stderr: 'bad ruleset' }))).toThrow(/code 2/);
  });

  it('throws when the output is not JSON', () => {
    expect(() => runSpectral('cli.js', [], () => 'not json')).toThrow(/not JSON/);
  });
});
