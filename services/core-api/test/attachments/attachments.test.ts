// T033b chat attachments against Postgres, on the local driver in a temp folder. Skips without Postgres.
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { bearer, fetchJwks, migrate, people, reachable, resetChat, testDbUrl, type Person } from '../chat/helpers.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DB = testDbUrl('autonomy_core_attach_test');
const up = await reachable(DB);
if (!up) console.warn('attachments suite skipped: Postgres not reachable. Run `docker compose up -d postgres`.');

type Prisma = import('@prisma/client').PrismaClient;
let prisma: Prisma;
let app: FastifyInstance;
let root: string;
let svc: typeof import('../../src/modules/attachments/service.js');
let store: typeof import('../../src/modules/attachments/store.js');

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(3000, 3)]);
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(4000, 0x20)]);

function form(parts: { name: string; value?: string; file?: { name: string; type: string; bytes: Buffer } }[]) {
  const boundary = '----autonomy' + Math.random().toString(16).slice(2);
  const chunks: Buffer[] = [];
  for (const p of parts) {
    chunks.push(Buffer.from(`--${boundary}\r\n`));
    if (p.file) {
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${p.name}"; filename="${p.file.name}"\r\nContent-Type: ${p.file.type}\r\n\r\n`));
      chunks.push(p.file.bytes, Buffer.from('\r\n'));
    } else {
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${p.name}"\r\n\r\n${p.value}\r\n`));
    }
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` };
}

let n = 0;
async function upload(who: Person, conv: string, file: { name: string; type: string; bytes: Buffer }, extra: { clientMessageId?: string; body?: string } = {}) {
  const f = form([
    { name: 'clientMessageId', value: extra.clientMessageId ?? `a-${++n}` },
    ...(extra.body !== undefined ? [{ name: 'body', value: extra.body }] : []),
    { name: 'file', file },
  ]);
  return app.inject({ method: 'POST', url: `/conversations/${conv}/attachments`, headers: { ...bearer(who), 'content-type': f.contentType }, payload: f.payload });
}
const content = (who: Person, id: string) => app.inject({ method: 'GET', url: `/attachments/${id}/content`, headers: bearer(who) });
async function convOf(client: Person): Promise<string> {
  const res = await app.inject({ method: 'GET', url: '/conversations', headers: bearer(client) });
  return res.json().items[0].id;
}
function filesOnDisk(): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d)) {
      const p = path.join(d, e);
      if (statSync(p).isDirectory()) walk(p);
      else out.push(p);
    }
  };
  walk(root);
  return out;
}

describe.skipIf(!up)('chat attachments (Postgres, local driver)', () => {
  beforeAll(async () => {
    migrate(DB);
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient();
    const { buildApp } = await import('../../src/app.js');
    const { chatRoutes } = await import('../../src/modules/chat/routes.js');
    const { attachmentRoutes } = await import('../../src/modules/attachments/routes.js');
    svc = await import('../../src/modules/attachments/service.js');
    store = await import('../../src/modules/attachments/store.js');
    app = await buildApp({ modulesDir: path.join(here, 'no-modules') });
    await app.register(chatRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.register(attachmentRoutes({ fetch: fetchJwks, rateLimitMax: 100_000 }));
    await app.ready();
  }, 120_000);

  afterAll(async () => {
    store?.setFileStore(undefined);
    await app?.close();
    await prisma?.$disconnect();
    if (root) rmSync(root, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await resetChat(prisma);
    svc.resetUploadCounts();
    if (root) rmSync(root, { recursive: true, force: true });
    root = mkdtempSync(path.join(tmpdir(), 'autonomy-attach-test-'));
    store.setFileStore(new store.LocalFileStore(root));
  });

  it('JPEG, PNG and PDF upload and come back byte-identical, with the safe headers', async () => {
    const conv = await convOf(people.elena);
    for (const [file, disp] of [
      [{ name: 'receipt.jpg', type: 'image/jpeg', bytes: JPEG }, 'inline'],
      [{ name: 'scan.png', type: 'image/png', bytes: PNG }, 'inline'],
      [{ name: 'Medical report é.pdf', type: 'application/pdf', bytes: PDF }, 'attachment'],
    ] as const) {
      const res = await upload(people.elena, conv, file, { body: 'For my claim' });
      expect(res.statusCode).toBe(201);
      const msg = res.json();
      expect(msg).toMatchObject({ kind: 'Attachment', body: 'For my claim', attachment: { fileName: file.name, mimeType: file.type, sizeBytes: file.bytes.length } });
      for (const who of [people.elena, people.agentA]) {
        const got = await content(who, msg.attachment.id);
        expect(got.statusCode).toBe(200);
        expect(createHash('sha256').update(got.rawPayload).digest('hex')).toBe(createHash('sha256').update(file.bytes).digest('hex'));
        expect(got.headers['content-type']).toBe(file.type);
        expect(got.headers['x-content-type-options']).toBe('nosniff');
        expect(got.headers['cache-control']).toBe('private, no-store');
        expect(String(got.headers['content-disposition'])).toMatch(new RegExp(`^${disp};`));
      }
    }
    const hist = await app.inject({ method: 'GET', url: `/conversations/${conv}/messages`, headers: bearer(people.agentA) });
    expect(hist.json().items).toHaveLength(3);
  });

  it('a text file, a PNG named .pdf, a wrong declared type and a 5,242,881-byte file are refused and nothing is stored', async () => {
    const conv = await convOf(people.elena);
    const cases = [
      [{ name: 'notes.txt', type: 'text/plain', bytes: Buffer.from('hello') }, 'FILE_TYPE_NOT_ALLOWED'],
      [{ name: 'scan.pdf', type: 'application/pdf', bytes: PNG }, 'FILE_TYPE_NOT_ALLOWED'],
      [{ name: 'scan.png', type: 'image/jpeg', bytes: PNG }, 'FILE_TYPE_NOT_ALLOWED'],
      [{ name: 'big.pdf', type: 'application/pdf', bytes: Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(5_242_876)]) }, 'FILE_TOO_LARGE'],
    ] as const;
    for (const [file, reason] of cases) {
      const res = await upload(people.elena, conv, file);
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toMatchObject({ code: 'VALIDATION', fields: { file: reason } });
    }
    expect(filesOnDisk()).toEqual([]);
    expect(await prisma.messageAttachment.count()).toBe(0);
    expect(await prisma.message.count()).toBe(0);
  });

  it('exactly 5 MB is accepted', async () => {
    const conv = await convOf(people.elena);
    const bytes = Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(5_242_875)]);
    expect(bytes.length).toBe(5_242_880);
    const res = await upload(people.elena, conv, { name: 'max.pdf', type: 'application/pdf', bytes });
    expect(res.statusCode).toBe(201);
  });

  it('a resend with the same clientMessageId returns the same message and stores one file', async () => {
    const conv = await convOf(people.elena);
    const a = await upload(people.elena, conv, { name: 'r.jpg', type: 'image/jpeg', bytes: JPEG }, { clientMessageId: 'same-1' });
    const b = await upload(people.elena, conv, { name: 'r.jpg', type: 'image/jpeg', bytes: JPEG }, { clientMessageId: 'same-1' });
    expect(b.statusCode).toBe(201);
    expect(b.json().id).toBe(a.json().id);
    expect(filesOnDisk()).toHaveLength(1);
  });

  it('who may open a file: a reassigned-away agent gets 404, Admin 403 for any id; a manager only while an escalation is Open', async () => {
    const conv = await convOf(people.elena);
    const att = (await upload(people.elena, conv, { name: 'r.png', type: 'image/png', bytes: PNG })).json().attachment.id;
    expect((await content(people.admin, att)).statusCode).toBe(403);
    expect((await content(people.admin, '00000000-0000-4000-8000-000000000999')).statusCode).toBe(403);
    expect((await content(people.paolo, att)).statusCode).toBe(404);
    expect((await content(people.manager, att)).statusCode).toBe(404);
    const esc = await prisma.escalation.create({
      data: { conversationId: conv, escalatedByUserId: people.agentA.userId, managerUserId: people.manager.userId, reason: 'Check file', status: 'Open' },
    });
    expect((await content(people.manager, att)).statusCode).toBe(200);
    expect((await content(people.otherManager, att)).statusCode).toBe(404);
    await prisma.escalation.update({ where: { id: esc.id }, data: { status: 'Resolved', resolvedAt: new Date(), resolvedByUserId: people.manager.userId } });
    expect((await content(people.manager, att)).statusCode).toBe(404);
    await prisma.directoryUser.update({ where: { userId: people.elena.userId }, data: { reportsTo: people.agentB.userId } });
    expect((await content(people.agentA, att)).statusCode).toBe(404);
    expect((await content(people.agentB, att)).statusCode).toBe(200);
    expect((await content(people.elena, '00000000-0000-4000-8000-000000000999')).statusCode).toBe(404);
  });

  it('a waiting client gets NO_AGENT_ASSIGNED and nothing is stored', async () => {
    const conv = await convOf(people.waiting);
    const res = await upload(people.waiting, conv, { name: 'r.jpg', type: 'image/jpeg', bytes: JPEG });
    expect(res.statusCode).toBe(409);
    expect(res.json().error.code).toBe('NO_AGENT_ASSIGNED');
    expect(filesOnDisk()).toEqual([]);
  });

  it('a failed transaction leaves no object in the store', async () => {
    const conv = await convOf(people.elena);
    // Fail the rows' transaction after the object is stored.
    const chat = await import('../../src/modules/chat/service.js');
    const p = await chat.prisma();
    const original = p.$transaction.bind(p);
    (p as unknown as { $transaction: unknown }).$transaction = async () => {
      throw new Error('forced failure');
    };
    try {
      const res = await upload(people.elena, conv, { name: 'r.jpg', type: 'image/jpeg', bytes: JPEG });
      expect(res.statusCode).toBe(500);
    } finally {
      (p as unknown as { $transaction: unknown }).$transaction = original;
    }
    expect(filesOnDisk()).toEqual([]);
    expect(await prisma.message.count()).toBe(0);
  });

  it('the 21st upload in an hour is RATE_LIMITED', async () => {
    const conv = await convOf(people.elena);
    for (let i = 0; i < 20; i++) {
      expect((await upload(people.elena, conv, { name: 'r.jpg', type: 'image/jpeg', bytes: JPEG })).statusCode).toBe(201);
    }
    const res = await upload(people.elena, conv, { name: 'r.jpg', type: 'image/jpeg', bytes: JPEG });
    expect(res.statusCode).toBe(429);
    expect(res.json().error.code).toBe('RATE_LIMITED');
  }, 60_000);

  it('Admin and the AI cannot send files: Admin is refused', async () => {
    const conv = await convOf(people.elena);
    const res = await upload(people.admin, conv, { name: 'r.jpg', type: 'image/jpeg', bytes: JPEG });
    expect([403, 404]).toContain(res.statusCode);
  });
});
