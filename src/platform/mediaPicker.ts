import { keepLocalCopy, pick, types } from '@react-native-documents/picker';
import RNFS from 'react-native-fs';
import { ImportCandidate } from '../domain/importValidation';
import { readPickedBytes } from './privateFileSystem';

export async function pickMedia(): Promise<ImportCandidate[]> {
  const picked = await pick({
    type: [types.images, types.video],
    allowMultiSelection: true,
    mode: 'import',
  });
  return picked.map(file => ({
    uri: file.uri,
    name: file.name,
    type: file.type,
    size: file.size,
  }));
}

export async function pickFileBytes(
  candidate: ImportCandidate,
): Promise<Uint8Array> {
  if (candidate.uri.startsWith('file://'))
    return readPickedBytes(candidate.uri);
  const fileName = candidate.name || `hushvault-${Date.now()}`;
  const results = await keepLocalCopy({
    files: [{ uri: candidate.uri, fileName }],
    destination: 'cachesDirectory',
  });
  const result = results[0];
  if (result.status !== 'success')
    throw new Error('Android could not read that file');
  try {
    return await readPickedBytes(result.localUri);
  } finally {
    await RNFS.unlink(result.localUri.replace(/^file:\/\//, '')).catch(
      () => undefined,
    );
  }
}
