import {
  errorCodes,
  isErrorWithCode,
  pick,
  types,
} from '@react-native-documents/picker';
import { withSystemDialog } from './systemDialog';

/**
 * Returns the content URIs of the chosen photos, videos and PDFs, or none if the picker was cancelled.
 * Opens the system Files picker (ACTION_OPEN_DOCUMENT): its document URIs keep the real file name and
 * map to the media store, unlike the Photo Picker URIs that ACTION_GET_CONTENT hands out.
 */
export async function pickMedia(): Promise<string[]> {
  try {
    const picked = await withSystemDialog(() =>
      pick({
        type: [types.images, types.video, types.pdf],
        allowMultiSelection: true,
        mode: 'open',
      }),
    );
    return picked.map(file => file.uri);
  } catch (error) {
    if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED)
      return [];
    throw error;
  }
}
