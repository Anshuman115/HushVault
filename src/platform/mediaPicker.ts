import {
  errorCodes,
  isErrorWithCode,
  pick,
  types,
} from '@react-native-documents/picker';
import { withSystemDialog } from './systemDialog';

/** Returns the content URIs of the chosen photos and videos, or none if the picker was cancelled. */
export async function pickMedia(): Promise<string[]> {
  try {
    const picked = await withSystemDialog(() =>
      pick({
        type: [types.images, types.video],
        allowMultiSelection: true,
        mode: 'import',
      }),
    );
    return picked.map(file => file.uri);
  } catch (error) {
    if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED)
      return [];
    throw error;
  }
}
