import React, { useCallback, useState } from 'react';
import { ScrollView } from 'react-native';
import { FolderNameDialog } from './FolderNameDialog';
import { Icon } from './Icon';
import { ListRow } from './ListRow';
import { Sheet } from './Sheet';
import { SheetTitle } from './SheetTitle';
import { useFolderEdit } from './useFolderEdit';
import { useToast } from './Toast';
import { useTheme } from './useTheme';
import { countText } from '../domain/itemActions';
import {
  createFolder,
  LibraryFolder,
  listLibrary,
} from '../platform/localLibrary';
import { size } from '../theme';
import { errorText } from '../domain/errorText';

/** `from` is the folder the items leave; null when they are added without leaving one. */
type Choice = { ids: string[]; from: string | null };

/**
 * `chooseFolder(ids)` opens a sheet of the folders and a New folder row, adds `ids` to the one picked and calls
 * `onChanged`, when given, after it. `chooseMoveTarget(ids, from)` does the same but moves `ids` out of the folder
 * `from`, which the sheet leaves out. Each result toast has an Undo; `onUndone`, when given, runs after it.
 * Render `sheet` once.
 */
export function useAddToFolder(onChanged?: () => void, onUndone?: () => void) {
  const toast = useToast();
  const editFolders = useFolderEdit(onUndone);
  const { colors } = useTheme();
  const [choice, setChoice] = useState<
    (Choice & { folders: LibraryFolder[] }) | null
  >(null);
  const [naming, setNaming] = useState<Choice | null>(null);

  const choose = useCallback(
    async (ids: string[], from: string | null) => {
      try {
        const folders = (await listLibrary()).folders;
        setChoice({
          ids,
          from,
          folders: folders.filter(folder => folder.id !== from),
        });
      } catch (error) {
        toast(errorText(error, 'Try again.'));
      }
    },
    [toast],
  );
  const chooseFolder = useCallback(
    (ids: string[]) => choose(ids, null),
    [choose],
  );
  const chooseMoveTarget = useCallback(
    (ids: string[], from: string) => choose(ids, from),
    [choose],
  );

  async function apply(folder: LibraryFolder, { ids, from }: Choice) {
    const count = countText(ids.length);
    await (from === null
      ? editFolders(
          { kind: 'add', target: folder.id, ids },
          `${count} added to ${folder.name}`,
        )
      : editFolders(
          { kind: 'move', source: from, target: folder.id, ids },
          `${count} moved to ${folder.name}`,
        ));
    onChanged?.();
  }

  async function pick(folder: LibraryFolder) {
    const picked = choice!;
    setChoice(null);
    try {
      await apply(folder, picked);
    } catch (error) {
      toast(errorText(error, 'Try again.'));
    }
  }

  const sheet = (
    <>
      <Sheet visible={choice !== null} onClose={() => setChoice(null)}>
        <SheetTitle>
          {choice?.from ? 'Move to folder' : 'Add to folder'}
        </SheetTitle>
        <ScrollView>
          <ListRow
            leading={
              <Icon name="folderPlus" size={size.icon} color={colors.accent} />
            }
            title="New folder"
            onPress={() => {
              setNaming(choice);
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
          await apply(await createFolder(name), naming!);
          setNaming(null);
        }}
        onClose={() => setNaming(null)}
      />
    </>
  );
  return { chooseFolder, chooseMoveTarget, sheet };
}
