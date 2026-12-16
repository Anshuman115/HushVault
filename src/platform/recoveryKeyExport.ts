import { saveDocuments } from '@react-native-documents/picker';
import RNFS from 'react-native-fs';
import { withSystemDialog } from './systemDialog';

const fileName = 'HushVault-Recovery-Key.txt';

export async function saveRecoveryKeyToFile(key: string): Promise<void> {
  const path = `${RNFS.CachesDirectoryPath}/${fileName}`;
  try {
    await RNFS.writeFile(path, `${key}\n`, 'utf8');
    const [result] = await withSystemDialog(() =>
      saveDocuments({
        sourceUris: [`file://${path}`],
        mimeType: 'text/plain',
        fileName,
      }),
    );
    if (result.error) throw new Error(result.error);
  } finally {
    await RNFS.unlink(path).catch(() => undefined);
  }
}
