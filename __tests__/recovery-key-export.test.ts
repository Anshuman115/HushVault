import { saveDocuments } from '@react-native-documents/picker';
import RNFS from 'react-native-fs';
import { saveRecoveryKeyToFile } from '../src/platform/recoveryKeyExport';

jest.mock('@react-native-documents/picker', () => ({
  saveDocuments: jest.fn(),
}));
jest.mock('react-native-fs', () => ({
  __esModule: true,
  default: {
    CachesDirectoryPath: '/cache',
    writeFile: jest.fn(),
    unlink: jest.fn(),
  },
}));

const mockedSaveDocuments = jest.mocked(saveDocuments);
const mockedWriteFile = jest.mocked(RNFS.writeFile);
const mockedUnlink = jest.mocked(RNFS.unlink);

beforeEach(() => {
  jest.clearAllMocks();
  mockedWriteFile.mockResolvedValue(undefined);
  mockedUnlink.mockResolvedValue(undefined);
});

test('native export saves the recovery key and removes its temporary source file', async () => {
  mockedSaveDocuments.mockResolvedValue([
    {
      uri: 'content://saved/recovery-key',
      name: 'Recovery Key.txt',
      error: null,
    },
  ]);

  await saveRecoveryKeyToFile('ABCD-1234');

  expect(mockedWriteFile).toHaveBeenCalledWith(
    '/cache/HushVault-Recovery-Key.txt',
    'ABCD-1234\n',
    'utf8',
  );
  expect(mockedSaveDocuments).toHaveBeenCalledWith({
    sourceUris: ['file:///cache/HushVault-Recovery-Key.txt'],
    mimeType: 'text/plain',
    fileName: 'HushVault-Recovery-Key.txt',
  });
  expect(mockedUnlink).toHaveBeenCalledWith(
    '/cache/HushVault-Recovery-Key.txt',
  );
});

test('native export removes its temporary source file when saving fails', async () => {
  mockedSaveDocuments.mockRejectedValue(new Error('cancelled'));

  await expect(saveRecoveryKeyToFile('ABCD-1234')).rejects.toThrow('cancelled');
  expect(mockedUnlink).toHaveBeenCalledWith(
    '/cache/HushVault-Recovery-Key.txt',
  );
});

test('native export removes its temporary source file when writing fails', async () => {
  mockedWriteFile.mockRejectedValue(new Error('disk full'));

  await expect(saveRecoveryKeyToFile('ABCD-1234')).rejects.toThrow('disk full');
  expect(mockedUnlink).toHaveBeenCalledWith(
    '/cache/HushVault-Recovery-Key.txt',
  );
});
