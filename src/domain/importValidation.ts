export const MAX_IMPORT_BYTES = 512 * 1024 * 1024;

export type ImportCandidate = {
  uri: string;
  name?: string | null;
  type?: string | null;
  size?: number | null;
};

export type ImportValidation =
  | { ok: true; kind: 'image' | 'video' }
  | { ok: false; reason: string };

export function validateImport(candidate: ImportCandidate): ImportValidation {
  if (
    !/^(?:(content|file|web-file):\/\/|blob:)/.test(candidate.uri) ||
    candidate.uri.includes('..')
  ) {
    return { ok: false, reason: 'Choose a file from this device' };
  }
  if (typeof candidate.size === 'number' && candidate.size > MAX_IMPORT_BYTES) {
    return { ok: false, reason: 'That file is larger than 512 MB' };
  }
  const name = candidate.name ?? '';
  const mime = candidate.type ?? '';
  const kind =
    mime.startsWith('image/') ||
    /\.(avif|gif|heic|jpeg|jpg|png|webp)$/i.test(name)
      ? 'image'
      : mime.startsWith('video/') ||
        /\.(3gp|avi|m4v|mkv|mov|mp4|webm)$/i.test(name)
      ? 'video'
      : null;
  if (!kind) {
    return { ok: false, reason: 'HushVault supports photos and videos only' };
  }
  return { ok: true, kind };
}
