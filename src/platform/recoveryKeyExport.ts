import {
  errorCodes,
  isErrorWithCode,
  saveDocuments,
} from '@react-native-documents/picker';
import RNFS from 'react-native-fs';
import { withSystemDialog } from './systemDialog';

const fileName = 'HushVault-Recovery-Key.txt';

/** Resolves false when the user cancels the system save dialog. */
export async function saveRecoveryKeyToFile(key: string): Promise<boolean> {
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
    return true;
  } catch (error) {
    if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED)
      return false;
    throw error;
  } finally {
    await RNFS.unlink(path).catch(() => undefined);
  }
}
