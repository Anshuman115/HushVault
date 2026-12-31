import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  FlatList,
  Image,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Video from 'react-native-video';
import { CantPreviewPage } from '../components/CantPreviewPage';
import { CloudOnlyPage } from '../components/CloudOnlyPage';
import { DetailsSheet } from '../components/DetailsSheet';
import { Dialog } from '../components/Dialog';
import { FolderNameDialog } from '../components/FolderNameDialog';
import { IconButton } from '../components/IconButton';
import { ListRow } from '../components/ListRow';
import { PdfPage } from '../components/PdfPage';
import { PhotoPage } from '../components/PhotoPage';
import { Sheet } from '../components/Sheet';
import { MARKS } from '../components/StatusMark';
import { useToast } from '../components/Toast';
import { useAddToFolder } from '../components/useAddToFolder';
import { useLocked } from '../components/useLocked';
import { useRunItemAction } from '../components/useRunItemAction';
import { useUploadTarget } from '../components/useUploadTarget';
import { markActivity } from '../domain/activity';
import { availableActions, confirmation } from '../domain/itemActions';
import { viewerPage } from '../domain/viewerPage';
import type { RootStackParamList } from '../navigation/types';
import { uploadStatus } from '../platform/cloudVault';
import {
  setUploadStatus,
  useUploadStatus,
} from '../platform/uploadStatusStore';
import { useLibraryById } from '../platform/libraryStore';
import {
  renameItem,
  rotateItem,
  setFavourite,
  setFolderCover,
} from '../platform/localLibrary';
import { loadPreferences, savePreferences } from '../platform/preferences';
import type { RunnableAction } from '../platform/runItemAction';
import { media, size, space } from '../theme';
import { errorText } from '../domain/errorText';

// Insertion order is the order of the menu.
const ACTION_LABELS: Record<RunnableAction, string> = {
  cancelUpload: 'Cancel upload',
  upload: 'Upload',
  removeFromPhone: 'Remove from phone',
  removeFromCloud: 'Remove from cloud',
  exportToPhone: 'Export to phone',
  deleteFromBoth: 'Delete',
};
const actions = Object.keys(ACTION_LABELS) as RunnableAction[];

export function MediaDetailScreen({
  route,
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'MediaDetail'>) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const runItemAction = useRunItemAction();
  const { chooseTarget, sheet: uploadTargetSheet } = useUploadTarget(() =>
    navigation.navigate('StorageSpaces'),
  );
  const list = useRef<FlatList<string>>(null);
  const first = useRef(route.params.ids.indexOf(route.params.id));
  const [ids, setIds] = useState(route.params.ids);
  const [index, setIndex] = useState(first.current);
  const byId = useLibraryById();
  const uploadActive = useUploadStatus(
    ({ status }) => status?.running ?? false,
  );
  const [viewport, setViewport] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [zoomedId, setZoomedId] = useState<string | null>(null);
  // Items that failed to load show the "can't preview" page instead.
  const [failedIds, setFailedIds] = useState<string[]>([]);
  const [barVisible, setBarVisible] = useState(true);
  const [sheet, setSheet] = useState<'actions' | 'details' | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);

  const refreshUpload = useCallback(
    () => uploadStatus().then(setUploadStatus),
    [],
  );

  useEffect(() => {
    refreshUpload();
    loadPreferences().then(preferences => setMuted(preferences.muted));
  }, [refreshUpload]);

  const {
    chooseFolder,
    chooseMoveTarget,
    sheet: addToFolderSheet,
  } = useAddToFolder();

  const currentId = ids[index];
  const current = byId.get(currentId);
  const inRun = useUploadStatus(state => state.runIds.has(currentId));
  const runState = { active: uploadActive, inRun };
  const available = current ? availableActions(current, runState) : null;

  // The sheets open at once on the library as it is; the running upload's status follows.
  function openSheet(next: 'actions' | 'details') {
    setSheet(next);
    refreshUpload();
  }

  function leave(id: string) {
    const rest = ids.filter(value => value !== id);
    if (!rest.length) {
      navigation.goBack();
      return;
    }
    const next = Math.min(index, rest.length - 1);
    setIds(rest);
    setIndex(next);
    list.current?.scrollToIndex({ index: next, animated: false });
  }

  async function run(action: RunnableAction, spaceKey: string | null = null) {
    setBusy(true);
    try {
      const { message, done } = await runItemAction(
        action,
        [currentId],
        spaceKey,
      );
      toast(message);
      if (action === 'deleteFromBoth' && done.length) leave(currentId);
    } catch (error) {
      toast(errorText(error, 'Try again.'));
    }
    await refreshUpload();
    setBusy(false);
  }

  async function toggleFavourite() {
    try {
      await setFavourite(currentId, !current!.favourite);
    } catch (error) {
      toast(errorText(error, 'Try again.'));
    }
  }

  async function rotate() {
    try {
      await rotateItem(currentId);
    } catch (error) {
      toast(errorText(error, 'Try again.'));
    }
  }

  const markFailed = useCallback(
    (id: string) =>
      setFailedIds(failed => (failed.includes(id) ? failed : [...failed, id])),
    [],
  );

  function toggleMuted() {
    setMuted(!muted);
    savePreferences({ muted: !muted }).catch(() => undefined);
  }

  async function setCover() {
    setSheet(null);
    try {
      await setFolderCover(route.params.folderId!, currentId);
      toast('Folder cover set');
    } catch (error) {
      toast(errorText(error, 'Try again.'));
    }
  }

  function choose(action: RunnableAction) {
    setSheet(null);
    if (action === 'deleteFromBoth') setConfirmingDelete(true);
    else if (action === 'upload') chooseTarget(key => run(action, key));
    else run(action);
  }

  const renderPage = ({
    item: id,
    index: position,
  }: {
    item: string;
    index: number;
  }) => {
    const item = byId.get(id);
    const { width, height } = viewport!;
    const active = position === index;
    const page = item && viewerPage(item);
    return (
      <View style={{ width, height }}>
        {!item ? null : item.state === 'cloudOnly' ? (
          <CloudOnlyPage
            item={item}
            active={active}
            width={width}
            height={height}
          />
        ) : page === 'cantPreview' || failedIds.includes(id) ? (
          <CantPreviewPage
            name={item.name}
            onDetails={() => openSheet('details')}
            onExport={() => run('exportToPhone')}
          />
        ) : page === 'photo' ? (
          <PhotoPage
            item={item}
            width={width}
            height={height}
            onTap={() => setBarVisible(visible => !visible)}
            onZoomChange={zoomed => setZoomedId(zoomed ? id : null)}
            onFail={markFailed}
          />
        ) : active && page === 'document' ? (
          <PdfPage
            item={item}
            width={width}
            height={height}
            onTap={() => setBarVisible(visible => !visible)}
            onZoomChange={zoomed => setZoomedId(zoomed ? id : null)}
            onFail={markFailed}
          />
        ) : active ? (
          <VideoPage
            uri={item.fileUri}
            muted={muted}
            onError={() => markFailed(id)}
          />
        ) : item.thumbUri ? (
          <Image
            source={{ uri: item.thumbUri }}
            resizeMode="contain"
            style={StyleSheet.absoluteFill}
          />
        ) : null}
      </View>
    );
  };

  return (
    <View
      style={styles.root}
      onLayout={event => setViewport(event.nativeEvent.layout)}
    >
      <StatusBar barStyle="light-content" />
      {viewport ? (
        <FlatList
          ref={list}
          horizontal
          pagingEnabled
          data={ids}
          extraData={[byId, index, failedIds]}
          keyExtractor={id => id}
          renderItem={renderPage}
          getItemLayout={(_data, position) => ({
            length: viewport.width,
            offset: viewport.width * position,
            index: position,
          })}
          initialScrollIndex={Math.min(first.current, ids.length - 1)}
          initialNumToRender={1}
          maxToRenderPerBatch={1}
          windowSize={3}
          scrollEnabled={zoomedId !== currentId}
          showsHorizontalScrollIndicator={false}
          // Turning the phone changes the page width but not the scroll offset, which then points at another item.
          onContentSizeChange={() =>
            list.current?.scrollToIndex({ index, animated: false })
          }
          onMomentumScrollEnd={event =>
            setIndex(
              Math.round(event.nativeEvent.contentOffset.x / viewport.width),
            )
          }
        />
      ) : null}
      {barVisible ? (
        <View
          style={[
            styles.bar,
            { height: size.appBar + insets.top, paddingTop: insets.top },
          ]}
        >
          <IconButton
            icon="back"
            label="Back"
            color={media.foreground}
            onPress={navigation.goBack}
          />
          <View style={styles.spacer} />
          {current ? (
            <IconButton
              icon={MARKS[current.state].icon}
              label={MARKS[current.state].label}
              color={media.foreground}
              onPress={() => toast(MARKS[current.state].label)}
            />
          ) : null}
          {current?.kind === 'video' ? (
            <IconButton
              icon={muted ? 'volumeOff' : 'volume'}
              label={muted ? 'Unmute' : 'Mute'}
              color={media.foreground}
              onPress={toggleMuted}
            />
          ) : null}
          <IconButton
            icon={current?.favourite ? 'heartFilled' : 'heart'}
            label={
              current?.favourite
                ? 'Remove from favourites'
                : 'Add to favourites'
            }
            color={media.foreground}
            disabled={!current}
            onPress={toggleFavourite}
          />
          <IconButton
            icon="info"
            label="Details"
            color={media.foreground}
            disabled={!current}
            onPress={() => openSheet('details')}
          />
          <IconButton
            icon="more"
            label="More"
            color={media.foreground}
            disabled={!current || busy}
            onPress={() => openSheet('actions')}
          />
        </View>
      ) : null}
      {current ? (
        <>
          <DetailsSheet
            visible={sheet === 'details'}
            item={current}
            uploading={runState.inRun}
            onClose={() => setSheet(null)}
          />
          <Sheet visible={sheet === 'actions'} onClose={() => setSheet(null)}>
            <View style={styles.actions}>
              <ListRow
                title="Add to folder"
                onPress={() => {
                  setSheet(null);
                  chooseFolder([currentId]);
                }}
              />
              <ListRow
                title="Rename"
                onPress={() => {
                  setSheet(null);
                  setRenaming(true);
                }}
              />
              {current.kind === 'photo' ? (
                <ListRow
                  title="Rotate"
                  onPress={() => {
                    setSheet(null);
                    rotate();
                  }}
                />
              ) : null}
              {route.params.folderId ? (
                <>
                  <ListRow
                    title="Move to folder"
                    onPress={() => {
                      setSheet(null);
                      chooseMoveTarget([currentId], route.params.folderId!);
                    }}
                  />
                  <ListRow title="Set as folder cover" onPress={setCover} />
                </>
              ) : null}
              {actions
                .filter(action => available![action])
                .map(action => (
                  <ListRow
                    key={action}
                    title={ACTION_LABELS[action]}
                    destructive={action === 'deleteFromBoth'}
                    onPress={() => choose(action)}
                  />
                ))}
            </View>
          </Sheet>
          <FolderNameDialog
            visible={renaming}
            title="Rename"
            confirmLabel="Save"
            label="Name"
            initialName={current.name}
            onSubmit={async name => {
              await renameItem(currentId, name);
              setRenaming(false);
            }}
            onClose={() => setRenaming(false)}
          />
          {uploadTargetSheet}
          {addToFolderSheet}
          <Dialog
            visible={confirmingDelete}
            {...confirmation('deleteFromBoth', 1, '', [current.state])}
            cancelLabel="Cancel"
            destructive
            onConfirm={() => {
              setConfirmingDelete(false);
              run('deleteFromBoth');
            }}
            onClose={() => setConfirmingDelete(false)}
          />
        </>
      ) : null}
    </View>
  );
}

function VideoPage({
  uri,
  muted,
  onError,
}: {
  uri: string;
  muted: boolean;
  onError: () => void;
}) {
  const locked = useLocked();
  // The player's own pause button does not reach the `paused` prop, so it is mirrored here: the video
  // then stays paused after the app is left or the vault is locked, and plays on only if it was playing.
  const [paused, setPaused] = useState(false);
  return (
    <Video
      source={{ uri }}
      style={StyleSheet.absoluteFill}
      controls
      muted={muted}
      paused={paused || locked}
      resizeMode="contain"
      onPlaybackStateChanged={({ isPlaying, isSeeking }) => {
        // Leaving the app or locking pauses the player too; that is not the user's choice.
        if (!locked && !isSeeking && AppState.currentState === 'active')
          setPaused(!isPlaying);
      }}
      onProgress={markActivity}
      onError={onError}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: media.background },
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.xs,
    backgroundColor: media.shade,
  },
  spacer: { flex: 1 },
  actions: { paddingTop: space.lg },
});
