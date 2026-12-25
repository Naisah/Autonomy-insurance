// Settings a hosted (NODE_ENV=production) start cannot do without. Locally every one of them has
// a default that points at localhost or makes a throwaway value, which on a host would start a
// service that looks healthy but signs people out on every restart or talks to nothing.
export interface Rule {
  name: string;
  why: string;
  /** Returns a problem with the value, or null when it is fine. */
  check?: (value: string) => string | null;
}

export const noPlaceholder = (value: string): string | null =>
  /^(change-me|changeme|secret|password)$/i.test(value) ? 'is still the example placeholder' : null;

export const origin = (value: string): string | null =>
  /^https?:\/\/[^/\s]+$/.test(value) ? null : 'must be an origin like https://example.com, with no path and no trailing slash';

export function checkProductionConfig(rules: Rule[], env: NodeJS.ProcessEnv = process.env): string[] {
  if (env.NODE_ENV !== 'production') return [];
  const problems: string[] = [];
  for (const r of rules) {
    const v = env[r.name]?.trim();
    if (!v) {
      problems.push(`${r.name} is not set (${r.why})`);
      continue;
    }
    const p = r.check?.(v);
    if (p) problems.push(`${r.name} ${p} (${r.why})`);
  }
  return problems;
}

/** Stops the process with one line per problem, before it listens. */
export function exitOnBadConfig(service: string, rules: Rule[]): void {
  const problems = checkProductionConfig(rules);
  if (problems.length === 0) return;
  console.error(`${service} will not start in production:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
