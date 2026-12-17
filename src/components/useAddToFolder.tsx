import React, { useCallback, useState } from 'react';
import { ScrollView } from 'react-native';
import { FolderNameDialog } from './FolderNameDialog';
import { Icon } from './Icon';
import { ListRow } from './ListRow';
import { Sheet } from './Sheet';
import { SheetTitle } from './SheetTitle';
import { useToast } from './Toast';
import { useTheme } from './useTheme';
import { countText } from '../domain/itemActions';
import {
  addToFolder,
  createFolder,
  LibraryFolder,
  listLibrary,
} from '../platform/localLibrary';
import { size } from '../theme';

type Choice = { ids: string[]; folders: LibraryFolder[] };

/**
 * `chooseFolder(ids)` opens a sheet of the folders and a New folder row, adds `ids` to the one picked and calls
 * `onAdded`, when given, after it. Render `sheet` once.
 */
export function useAddToFolder(onAdded?: () => void) {
  const toast = useToast();
  const { colors } = useTheme();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [naming, setNaming] = useState<string[] | null>(null);

  const chooseFolder = useCallback(
    async (ids: string[]) => {
      try {
        setChoice({ ids, folders: (await listLibrary()).folders });
      } catch (error) {
        toast(error instanceof Error ? error.message : 'Try again.');
      }
    },
    [toast],
  );

  async function add(folder: LibraryFolder, ids: string[]) {
    await addToFolder(folder.id, ids);
    toast(`${countText(ids.length)} added to ${folder.name}`);
    onAdded?.();
  }

  async function pick(folder: LibraryFolder) {
    const { ids } = choice!;
    setChoice(null);
    try {
      await add(folder, ids);
    } catch (error) {
      toast(error instanceof Error ? error.message : 'Try again.');
    }
  }

  const sheet = (
    <>
      <Sheet visible={choice !== null} onClose={() => setChoice(null)}>
        <SheetTitle>Add to folder</SheetTitle>
        <ScrollView>
          <ListRow
            leading={
              <Icon name="folderPlus" size={size.icon} color={colors.accent} />
            }
            title="New folder"
            onPress={() => {
              setNaming(choice!.ids);
              setChoice(null);
            }}
          />
          {choice?.folders.map(folder => (
            <ListRow
              key={folder.id}
              leading={
                <Icon name="folder" size={size.icon} color={colors.textMuted} />
              }
              title={folder.name}
              secondary={countText(folder.itemIds.length)}
              onPress={() => pick(folder)}
            />
          ))}
        </ScrollView>
      </Sheet>
      <FolderNameDialog
        visible={naming !== null}
        title="New folder"
        confirmLabel="Create"
        onSubmit={async name => {
          const ids = naming!;
          await add(await createFolder(name), ids);
          setNaming(null);
        }}
        onClose={() => setNaming(null)}
      />
    </>
  );
  return { chooseFolder, sheet };
}
