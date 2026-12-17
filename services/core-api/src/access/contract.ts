import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Reads the operations of packages/contracts/openapi.yaml with their x-roles, without a YAML
// dependency. The contract keeps a fixed layout (2-space path keys, 4-space methods, 6-space
// operation keys), and contract:check lints it, so a line reader is enough. Used by the
// generated authorization matrix test (T032).

export interface ContractOperation {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string; // contract form, e.g. /claims/{id}
  route: string; // Fastify form, e.g. /claims/:id
  servers: string[]; // auth, core, rewards
  roles: string[] | null; // null when the operation has no x-roles
  operationId: string | null;
  scope: string | null; // x-scope of a service operation
}

const here = path.dirname(fileURLToPath(import.meta.url));
export const CONTRACT_PATH = path.resolve(here, '../../../../packages/contracts/openapi.yaml');

const PORT_SERVER: Record<string, string> = { '4001': 'auth', '4002': 'core', '4003': 'rewards' };

export function parseContract(text: string): ContractOperation[] {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l === 'paths:');
  if (start < 0) return [];
  const ops: ContractOperation[] = [];
  let curPath: string | null = null;
  let servers: string[] = [];
  let cur: ContractOperation | null = null;
  for (let i = start + 1; i < lines.length; i++) {
    const l = lines[i]!;
    if (/^\S/.test(l)) break; // next top-level key
    const p = /^ {2}(\/\S*):\s*$/.exec(l);
    if (p) {
      curPath = p[1]!;
      servers = [];
      cur = null;
      continue;
    }
    if (!curPath) continue;
    if (/^ {4}servers:/.test(l) || (/^ {6}- /.test(l) && !cur)) {
      for (const m of l.matchAll(/\*(auth|core|rewards)\b/g)) servers.push(m[1]!);
      for (const m of l.matchAll(/localhost:(\d{4})/g)) if (PORT_SERVER[m[1]!]) servers.push(PORT_SERVER[m[1]!]!);
      continue;
    }
    const m = /^ {4}(get|post|put|patch|delete):\s*$/.exec(l);
    if (m) {
      cur = {
        method: m[1]!.toUpperCase() as ContractOperation['method'],
        path: curPath,
        route: curPath.replace(/\{(\w+)\}/g, ':$1'),
        servers: [...new Set(servers)],
        roles: null,
        operationId: null,
        scope: null,
      };
      ops.push(cur);
      continue;
    }
    if (!cur) continue;
    const r = /^ {6}x-roles:\s*\[([^\]]*)\]/.exec(l);
    if (r) cur.roles = r[1]!.split(',').map((s) => s.trim()).filter(Boolean);
    const o = /^ {6}operationId:\s*(\S+)/.exec(l);
    if (o) cur.operationId = o[1]!;
    const sc = /^ {6}x-scope:\s*(\S+)/.exec(l);
    if (sc) cur.scope = sc[1]!;
  }
  return ops;
}

export function loadContract(file = CONTRACT_PATH): ContractOperation[] {
  return parseContract(readFileSync(file, 'utf8'));
}

// Registered routes that the contract does not describe with x-roles. Each one is a failure of
// the matrix test: a route without roles cannot be checked.
export function routesWithoutRoles(
  registered: { method: string; url: string }[],
  ops: ContractOperation[],
): string[] {
  const known = new Map(ops.map((o) => [`${o.method} ${o.route}`, o]));
  return registered
    .filter((r) => r.method !== 'HEAD' && r.method !== 'OPTIONS')
    .filter((r) => !known.get(`${r.method} ${r.url}`)?.roles?.length)
    .map((r) => `${r.method} ${r.url}`);
}
