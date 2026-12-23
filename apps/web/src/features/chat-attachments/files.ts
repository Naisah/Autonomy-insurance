import { BASE_URL, getAccessToken, refreshSession } from '../../shared/api/client';
import type { Message } from '../chat-core/useChat';

// Chat files on the web (T063b, story B5). The token lives in memory, so files are fetched
// with it and shown from an object URL; uploads use XMLHttpRequest to report progress.

export const MAX_BYTES = 5_242_880;
export const ACCEPT = 'image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf';
export const NOTE = 'Do not upload real personal documents.';

const TYPES: Record<string, string[]> = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'application/pdf': ['pdf'],
};

export const TYPE_MESSAGE = 'Only JPEG, PNG or PDF files can be sent.';
export const SIZE_MESSAGE = 'Files can be at most 5 MB.';

/** The reason a file cannot be sent, checked before upload; null when it may go. */
export function checkFile(file: { name: string; type: string; size: number }): string | null {
  const ext = file.name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? '';
  const exts = TYPES[file.type];
  if (!exts || !exts.includes(ext)) return TYPE_MESSAGE;
  if (file.size > MAX_BYTES) return SIZE_MESSAGE;
  if (file.size === 0) return TYPE_MESSAGE;
  return null;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The server's reason for a refused upload, in words. */
export function uploadReason(status: number, body: { error?: { code?: string; message?: string; fields?: Record<string, string> } } | null): string {
  const e = body?.error;
  if (e?.fields?.file === 'FILE_TOO_LARGE') return SIZE_MESSAGE;
  if (e?.fields?.file === 'FILE_TYPE_NOT_ALLOWED') return TYPE_MESSAGE;
  if (e?.code === 'NO_AGENT_ASSIGNED') return "You're waiting for an agent";
  if (e?.code === 'RATE_LIMITED') return 'Too many files sent. Try again later.';
  if (status === 0) return "We couldn't reach the server. Check your connection and try again.";
  return 'The file was not sent. Try again.';
}

export interface UploadRequest {
  conversationId: string;
  file: File;
  clientMessageId: string;
  caption?: string;
  onProgress?: (fraction: number) => void;
}

function post(req: UploadRequest, token: string | null): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE_URL.core}/conversations/${req.conversationId}/attachments`);
    xhr.withCredentials = true;
    if (token) xhr.setRequestHeader('authorization', `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && req.onProgress) req.onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // no JSON body
      }
      resolve({ status: xhr.status, body });
    };
    xhr.onerror = () => resolve({ status: 0, body: null });
    const form = new FormData();
    form.append('clientMessageId', req.clientMessageId);
    if (req.caption) form.append('body', req.caption);
    form.append('file', req.file, req.file.name);
    xhr.send(form);
  });
}

export class UploadError extends Error {}

/** Sends one file; resolves with the stored message or throws UploadError with the reason. */
export async function uploadFile(req: UploadRequest): Promise<Message> {
  let res = await post(req, getAccessToken());
  if (res.status === 401 && (await refreshSession())) res = await post(req, getAccessToken());
  if (res.status === 201) return res.body as Message;
  throw new UploadError(uploadReason(res.status, res.body as Parameters<typeof uploadReason>[1]));
}

/** The file's bytes as a Blob, fetched with the session token. */
export async function fetchFile(attachmentId: string): Promise<Blob> {
  const get = () =>
    fetch(`${BASE_URL.core}/attachments/${attachmentId}/content`, {
      credentials: 'include',
      headers: getAccessToken() ? { authorization: `Bearer ${getAccessToken()}` } : {},
    });
  let res = await get();
  if (res.status === 401 && (await refreshSession())) res = await get();
  if (!res.ok) throw new Error(res.status === 404 || res.status === 403 ? 'This file is not available to you.' : 'Could not open the file. Try again.');
  return res.blob();
}
