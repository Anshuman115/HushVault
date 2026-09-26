import { ImportCandidate } from '../domain/importValidation';
import {
  clearPickedFile,
  readPickedBytes,
  rememberPickedFile,
} from './privateFileSystem';

export function pickMedia(): Promise<ImportCandidate[]> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*,video/*';
    input.multiple = true;
    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      resolve(
        files.map(file => ({
          uri: rememberPickedFile(file),
          name: file.name,
          type: file.type,
          size: file.size,
        })),
      );
    };
    input.oncancel = () => reject(new Error('OPERATION_CANCELED'));
    input.click();
  });
}

export async function pickFileBytes(
  candidate: ImportCandidate,
): Promise<Uint8Array> {
  try {
    return await readPickedBytes(candidate.uri);
  } finally {
    clearPickedFile(candidate.uri);
  }
}
