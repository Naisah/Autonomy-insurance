// File type by signature (spec 02 B5): the bytes decide, and the declared type and the
// extension must agree with them. Anything else is FILE_TYPE_NOT_ALLOWED.

export type AllowedMime = 'image/jpeg' | 'image/png' | 'application/pdf';
export type DbMime = 'ImageJpeg' | 'ImagePng' | 'Pdf';

const KINDS: { mime: AllowedMime; db: DbMime; ext: string[]; magic: number[] }[] = [
  { mime: 'image/jpeg', db: 'ImageJpeg', ext: ['jpg', 'jpeg'], magic: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', db: 'ImagePng', ext: ['png'], magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: 'application/pdf', db: 'Pdf', ext: ['pdf'], magic: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // %PDF-
];

export function sniff(bytes: Buffer, declaredMime: string, fileName: string): { mime: AllowedMime; db: DbMime } | null {
  const kind = KINDS.find((k) => bytes.length > k.magic.length && k.magic.every((b, i) => bytes[i] === b));
  if (!kind) return null;
  if (declaredMime.toLowerCase().split(';')[0]!.trim() !== kind.mime) return null;
  const ext = fileName.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (!ext || !kind.ext.includes(ext)) return null;
  return { mime: kind.mime, db: kind.db };
}

export function mimeOfDb(db: DbMime): AllowedMime {
  return KINDS.find((k) => k.db === db)!.mime;
}

/** The name as plain text: no folders, no control characters, at most 255 characters. */
export function cleanName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const text = base.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return (text || 'file').slice(0, 255);
}
