// Proves the custom lint rules fail when they should (T001).
// Each fixture in test/lint-fixtures must produce exactly the expected error rule codes;
// good.yaml must produce none.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const expected = {
  'good.yaml': [],
  'missing-x-roles.yaml': ['operation-x-roles'],
  'bad-x-roles.yaml': ['operation-x-roles'],
  'missing-x-stories.yaml': ['operation-x-stories'],
  'missing-x-priority.yaml': ['operation-x-priority-defined'],
  'bad-x-priority.yaml': ['operation-x-priority'],
  'staff-reward-field.yaml': ['staff-schema-no-reward-fields'],
  'staff-reward-field-nested.yaml': ['staff-schema-no-reward-fields'],
  'staff-reward-field-via-ref.yaml': ['staff-schema-no-reward-fields'],
};

// Run the Spectral CLI through Node, not the extensionless `.bin/spectral` shim: that shim is a
// POSIX script and does not run on Windows without a shell (BUG-001). npm workspaces may hoist
// the package to the repo root, so look in both places.
function findSpectralCli() {
  for (const base of [path.join(root, 'node_modules'), path.join(root, '..', '..', 'node_modules')]) {
    const pkgFile = path.join(base, '@stoplight', 'spectral-cli', 'package.json');
    if (!existsSync(pkgFile)) continue;
    const pkg = JSON.parse(readFileSync(pkgFile, 'utf8'));
    const rel = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.spectral;
    if (rel) return path.join(path.dirname(pkgFile), rel);
  }
  return null;
}

function fail(message) {
  console.error(`lint:fixtures: ${message}`);
  process.exit(1);
}

// Spectral exits 0 with no errors and 1 when it finds errors. Anything else (a spawn error,
// a crash, another exit code, output that is not a JSON array) must fail loudly, never count as "no hits".
export function runSpectral(cli, args, run = execFileSync) {
  let out;
  try {
    out = run(process.execPath, [cli, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    if (e.error || e.code === 'ENOENT' || typeof e.status !== 'number') {
      throw new Error(`could not run Spectral (${cli}): ${e.error?.message ?? e.message}`);
    }
    if (e.status !== 1) {
      throw new Error(`Spectral exited with code ${e.status}: ${String(e.stderr || e.stdout || '').trim()}`);
    }
    if (!e.stdout || !String(e.stdout).trim()) {
      throw new Error(`Spectral exited with code 1 but printed no JSON: ${String(e.stderr || '').trim()}`);
    }
    out = e.stdout;
  }
  const text = String(out ?? '').trim();
  if (!text) return [];
  let results;
  try {
    results = JSON.parse(text);
  } catch {
    throw new Error(`Spectral output is not JSON: ${text.slice(0, 200)}`);
  }
  if (!Array.isArray(results)) throw new Error('Spectral output is not a JSON array');
  return results;
}

function main() {
  const cli = findSpectralCli();
  if (!cli || !existsSync(cli)) fail('@stoplight/spectral-cli is not installed. Run npm ci at the repo root.');

  let failed = 0;
  for (const [file, want] of Object.entries(expected)) {
    const target = path.join(root, 'test', 'lint-fixtures', file);
    let results;
    try {
      results = runSpectral(cli, ['lint', target, '--ruleset', path.join(root, '.spectral.yaml'), '-f', 'json', '--quiet']);
    } catch (e) {
      fail(`${file}: ${e.message}`);
    }
    const got = [...new Set(results.filter((r) => r.severity === 0).map((r) => r.code))].sort();
    const ok = JSON.stringify(got) === JSON.stringify([...want].sort());
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${file}: expected [${want.join(', ')}], got [${got.join(', ')}]`);
    if (!ok) failed++;
  }
  if (failed) {
    console.error(`${failed} lint fixture(s) did not behave as expected.`);
    process.exit(1);
  }
  console.log('All lint fixtures behave as expected.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
