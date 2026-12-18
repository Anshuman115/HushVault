import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  FlatList,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import Video from 'react-native-video';
import { CloudOnlyPage } from '../components/CloudOnlyPage';
import { DetailsSheet } from '../components/DetailsSheet';
import { Dialog } from '../components/Dialog';
import { FolderNameDialog } from '../components/FolderNameDialog';
import { Icon } from '../components/Icon';
import { IconButton } from '../components/IconButton';
import { ListRow } from '../components/ListRow';
import { Sheet } from '../components/Sheet';
import { MARKS } from '../components/StatusMark';
import { useToast } from '../components/Toast';
import { useAddToFolder } from '../components/useAddToFolder';
import { useLocked } from '../components/useLocked';
import { useRunItemAction } from '../components/useRunItemAction';
import { useUploadTarget } from '../components/useUploadTarget';
import { ZoomableImage } from '../components/ZoomableImage';
import { markActivity } from '../domain/activity';
import { availableActions, confirmation } from '../domain/itemActions';
import type { RootStackParamList } from '../navigation/types';
import { UploadStatus, uploadStatus } from '../platform/cloudVault';
import {
  LibraryItem,
  listLibrary,
  renameItem,
  rotateItem,
  setFavourite,
  setFolderCover,
} from '../platform/localLibrary';
import { loadPreferences, savePreferences } from '../platform/preferences';
import type { RunnableAction } from '../platform/runItemAction';
import { media, size, space, typography } from '../theme';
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
  const { chooseTarget, sheet: uploadTargetSheet } = useUploadTarget();
  const list = useRef<FlatList<string>>(null);
  const first = useRef(route.params.ids.indexOf(route.params.id));
  const [ids, setIds] = useState(route.params.ids);
  const [index, setIndex] = useState(first.current);
  const [loaded, setLoaded] = useState<{
    items: Map<string, LibraryItem>;
    upload: UploadStatus;
  } | null>(null);
  const [viewport, setViewport] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [zoomedId, setZoomedId] = useState<string | null>(null);
  const [barVisible, setBarVisible] = useState(true);
  const [sheet, setSheet] = useState<'actions' | 'details' | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);

  const refresh = useCallback(async () => {
    const [library, status] = await Promise.all([
      listLibrary(),
      uploadStatus(),
    ]);
    setLoaded({
      items: new Map(library.items.map(item => [item.id, item])),
      upload: status,
    });
  }, []);

  useEffect(() => {
    refresh();
    loadPreferences().then(preferences => setMuted(preferences.muted));
  }, [refresh]);

  const {
    chooseFolder,
    chooseMoveTarget,
    sheet: addToFolderSheet,
  } = useAddToFolder(undefined, refresh);

  const currentId = ids[index];
  const current = loaded?.items.get(currentId);
  const runState = {
    active: Boolean(loaded?.upload.running),
    inRun: Boolean(
      loaded?.upload.running && loaded.upload.runIds.includes(currentId),
    ),
  };
  const available = current ? availableActions(current, runState) : null;

  // The sheets show what the library and the running upload say now.
  async function openSheet(next: 'actions' | 'details') {
    await refresh();
    setSheet(next);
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
    await refresh();
    setBusy(false);
  }

  async function toggleFavourite() {
    try {
      await setFavourite(currentId, !current!.favourite);
    } catch (error) {
      toast(errorText(error, 'Try again.'));
    }
    await refresh();
  }

  async function rotate() {
    try {
      await rotateItem(currentId);
    } catch (error) {
      toast(errorText(error, 'Try again.'));
    }
    await refresh();
  }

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
    const item = loaded?.items.get(id);
    const { width, height } = viewport!;
    const active = position === index;
    return (
      <View style={{ width, height }}>
        {!item ? null : item.state === 'cloudOnly' ? (
          <CloudOnlyPage
            item={item}
            active={active}
            width={width}
            height={height}
            onDownloaded={refresh}
          />
        ) : item.kind === 'photo' ? (
          <ZoomableImage
            uri={item.fileUri}
            label={`Photo: ${item.name}`}
            rotation={item.rotation}
            width={width}
            height={height}
            onTap={() => setBarVisible(visible => !visible)}
            onZoomChange={zoomed => setZoomedId(zoomed ? id : null)}
          />
        ) : active ? (
          <VideoPage uri={item.fileUri} muted={muted} />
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
      <StatusBar barStyle="light-content" backgroundColor={media.background} />
      {viewport && loaded ? (
        <FlatList
          ref={list}
          horizontal
          pagingEnabled
          data={ids}
          extraData={[loaded, index]}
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
              await refresh();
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

function VideoPage({ uri, muted }: { uri: string; muted: boolean }) {
  const locked = useLocked();
  const [failed, setFailed] = useState(false);
  // The player's own pause button does not reach the `paused` prop, so it is mirrored here: the video
  // then stays paused after the app is left or the vault is locked, and plays on only if it was playing.
  const [paused, setPaused] = useState(false);
  if (failed)
    return (
      <View style={styles.failed}>
        <Icon name="video" size={44} color={media.foreground} />
        <Text style={styles.failedText}>
          This video could not be played on this device.
        </Text>
      </View>
    );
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
      onError={() => setFailed(true)}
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
  failed: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.md,
    padding: space.xl,
  },
  failedText: {
    ...typography.body,
    color: media.foreground,
    textAlign: 'center',
  },
});
