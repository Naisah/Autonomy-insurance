import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';

// Where chat files live (T033b, spec 03 section 7). Keys are `conv/{conversationId}/{attachmentId}`,
// built by the service from ids only, never from a file name.

export interface FileStore {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  /** The bytes, or null when the object is missing. */
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
}

const KEY = /^conv\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/i;
function checkKey(key: string): void {
  if (!KEY.test(key)) throw new Error('bad storage key');
}

/** A folder on disk, outside the repo tree (dev and the docker fallback). */
export class LocalFileStore implements FileStore {
  readonly root: string;
  constructor(root: string) {
    this.root = resolve(root);
  }

  private path(key: string): string {
    checkKey(key);
    const p = resolve(this.root, ...key.split('/'));
    if (!p.startsWith(this.root + sep)) throw new Error('bad storage key');
    return p;
  }

  async put(key: string, bytes: Buffer): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, bytes, { flag: 'wx' }); // never overwrite
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.path(key));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Supabase Storage, private bucket, service key from env. Hosted only. */
export class SupabaseFileStore implements FileStore {
  constructor(
    private readonly url: string,
    private readonly serviceKey: string,
    private readonly bucket = 'chat-attachments',
    private readonly fetchFn: Fetch = fetch,
  ) {}

  private objectUrl(key: string): string {
    checkKey(key);
    return `${this.url.replace(/\/+$/, '')}/storage/v1/object/${this.bucket}/${key}`;
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return { authorization: `Bearer ${this.serviceKey}`, apikey: this.serviceKey, ...extra };
  }

  async put(key: string, bytes: Buffer, contentType: string): Promise<void> {
    const res = await this.fetchFn(this.objectUrl(key), {
      method: 'POST',
      headers: this.headers({ 'content-type': contentType, 'x-upsert': 'false' }),
      body: new Uint8Array(bytes),
    });
    if (!res.ok) throw new Error(`storage put failed (${res.status})`);
  }

  async get(key: string): Promise<Buffer | null> {
    const res = await this.fetchFn(this.objectUrl(key), { method: 'GET', headers: this.headers() });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw new Error(`storage get failed (${res.status})`);
    return Buffer.from(await res.arrayBuffer());
  }

  async delete(key: string): Promise<void> {
    const res = await this.fetchFn(this.objectUrl(key), { method: 'DELETE', headers: this.headers() });
    if (!res.ok && res.status !== 404) throw new Error(`storage delete failed (${res.status})`);
  }
}

let override: FileStore | undefined;
let fromEnv: FileStore | undefined;

/** Tests swap in their own store. */
export function setFileStore(s: FileStore | undefined): void {
  override = s;
}

/** STORAGE_DRIVER=local (default; folder STORAGE_DIR or the OS temp folder) or supabase. */
export function fileStore(): FileStore {
  if (override) return override;
  if (!fromEnv) {
    if (process.env.STORAGE_DRIVER === 'supabase') {
      const url = process.env.SUPABASE_URL;
      const key = process.env.SUPABASE_SERVICE_KEY;
      if (!url || !key) throw new Error('STORAGE_DRIVER=supabase needs SUPABASE_URL and SUPABASE_SERVICE_KEY');
      fromEnv = new SupabaseFileStore(url, key);
    } else {
      fromEnv = new LocalFileStore(process.env.STORAGE_DIR || join(tmpdir(), 'autonomy-attachments'));
    }
  }
  return fromEnv;
}
