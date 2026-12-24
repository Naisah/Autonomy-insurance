// T033b storage drivers: the local driver's key rules, and the Supabase driver against a fake.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanName, sniff } from '../../src/modules/attachments/sniff.js';
import { LocalFileStore, SupabaseFileStore } from '../../src/modules/attachments/store.js';

const KEY = 'conv/00000000-0000-4000-8000-000000000001/00000000-0000-4000-8000-000000000002';

describe('LocalFileStore', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'autonomy-store-test-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const s = new LocalFileStore(root);

  it('puts, gets and deletes by key, and never overwrites', async () => {
    await s.put(KEY, Buffer.from('abc'));
    expect((await s.get(KEY))?.toString()).toBe('abc');
    await expect(s.put(KEY, Buffer.from('zzz'))).rejects.toThrow();
    await s.delete(KEY);
    expect(await s.get(KEY)).toBeNull();
  });

  it('refuses keys that are not conv/{uuid}/{uuid}', async () => {
    for (const bad of ['../etc/passwd', 'conv/../../x/y', 'conv/a/b', `${KEY}/../../x`]) {
      await expect(s.put(bad, Buffer.from('x'))).rejects.toThrow('bad storage key');
    }
  });
});

describe('SupabaseFileStore (contract against a fake)', () => {
  const calls: { url: string; method: string; headers: Record<string, string>; body?: Uint8Array }[] = [];
  const objects = new Map<string, Buffer>();
  const fake = async (url: string, init: RequestInit = {}) => {
    const headers = init.headers as Record<string, string>;
    calls.push({ url, method: init.method ?? 'GET', headers, body: init.body as Uint8Array | undefined });
    const k = url.split('/storage/v1/object/chat-attachments/')[1]!;
    if (init.method === 'POST') {
      if (objects.has(k)) return new Response('{}', { status: 409 });
      objects.set(k, Buffer.from(init.body as Uint8Array));
      return new Response('{}', { status: 200 });
    }
    if (init.method === 'DELETE') return new Response('{}', { status: objects.delete(k) ? 200 : 404 });
    const b = objects.get(k);
    return b ? new Response(new Uint8Array(b), { status: 200 }) : new Response('{}', { status: 404 });
  };
  const s = new SupabaseFileStore('https://proj.supabase.co/', 'service-key-test', 'chat-attachments', fake);

  it('uses the private bucket path, the service key and no upsert', async () => {
    await s.put(KEY, Buffer.from('pdf-bytes'), 'application/pdf');
    const put = calls[0]!;
    expect(put.url).toBe(`https://proj.supabase.co/storage/v1/object/chat-attachments/${KEY}`);
    expect(put.method).toBe('POST');
    expect(put.headers).toMatchObject({ authorization: 'Bearer service-key-test', 'content-type': 'application/pdf', 'x-upsert': 'false' });
    expect((await s.get(KEY))?.toString()).toBe('pdf-bytes');
    await expect(s.put(KEY, Buffer.from('again'), 'application/pdf')).rejects.toThrow('storage put failed (409)');
    await s.delete(KEY);
    expect(await s.get(KEY)).toBeNull();
    await expect(s.delete(KEY)).resolves.toBeUndefined();
  });
});

describe('sniff and names', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  it('bytes, declared type and extension must agree', () => {
    expect(sniff(png, 'image/png', 'a.PNG')).toEqual({ mime: 'image/png', db: 'ImagePng' });
    expect(sniff(png, 'image/png', 'a.pdf')).toBeNull();
    expect(sniff(png, 'application/pdf', 'a.png')).toBeNull();
    expect(sniff(png, 'image/png', 'png')).toBeNull();
    expect(sniff(Buffer.from('%PDF-1.7'), 'application/pdf', 'x.pdf')?.db).toBe('Pdf');
  });
  it('a file name is plain text, never a path', () => {
    expect(cleanName('..\\..\\evil/../report.pdf')).toBe('report.pdf');
    expect(cleanName('a\u0000b\nc.pdf')).toBe('abc.pdf');
    expect(cleanName('x'.repeat(300) + '.pdf')).toHaveLength(255);
  });
});
