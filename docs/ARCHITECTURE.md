# Architecture

HushVault is a React Native 0.81 TypeScript app for Android 14 and later, with Kotlin native modules. There is no HushVault backend; encrypted copies of items go to Google Drive accounts the user connects.

## Layers

```text
App.tsx              app lock state, navigation stack, background lock
src/screens          Welcome, Locked, Home (folders grid), Search, Vault (gallery of All items, the favourites or one folder), MediaDetail, Settings, StorageSpaces, AddR2, ChangePassword, OpenVault, RecoveryKey
src/components       shared UI built on the tokens in src/theme.ts
src/domain           pure logic: vault session, gallery order and filters, lock preferences, lock generation, upload summary
src/crypto           scrypt key derivation, AES-256-GCM envelopes, recovery key
src/platform         thin wrappers over native modules and React Native libraries
android/.../library  LibraryStore and the LocalLibrary native module: import, thumbnails, catalog, remove from phone, export to phone
android/.../cloud    CloudVault native module, CloudEngine, storage spaces, upload job
```

## App lock

Creating a vault draws a random 32-byte vault key and wraps it with a key derived from the password by scrypt. The wrapped key and its parameters are saved through `react-native-keychain` (`src/platform/secureConfig.ts`), which reads them from the keychain once per run. Unlocking derives the key again and unwraps the vault key into memory. The recovery key wraps the same vault key; that wrapping is part of the vault config, so the config uploaded as `vault.json` lets a new phone open the vault with the password or the recovery key. The recovery key is shown once, as the last step of creating a vault. Biometric unlock stores the vault key behind Android Keystore biometric access control. After a vault is created, opened from the cloud or unlocked with the recovery key, the app offers to turn it on once, before Home, when the phone supports it and it is off. The app locks after the chosen timeout (counted from the last touch, so time in other apps counts), on Lock now and, unless the Settings switch Lock when leaving the app is off, whenever it leaves the foreground; Immediately always locks on leaving. Once the vault has been opened in a run, `App.tsx` keeps the navigator and its screens mounted and shows `LockedScreen` as an opaque full-screen layer over them while locked, so unlocking returns to the same screen; the layer takes all touches, hides the screens below from accessibility, and Back on it leaves the app. The session, which holds the vault key, is set to null on lock and the native `CloudSession` is cleared; Settings reads the current session when an action runs. Bottom sheets and dialogs are windows of their own, so they hide while locked (`useLocked`); a playing video pauses, a Cloud only download stops and Cloud only thumbnails load after unlock. With fingerprint unlock on, the lock screen opens the system prompt once per lock as soon as the app is in front. Change password in Settings re-wraps the same vault key under the new password with a fresh salt, saves the config, and writes it as `vault.json` to every connected space; the spaces' older `vault.json` revisions are then deleted so the old password stops opening the cloud copy. The vault key, recovery key, fingerprint unlock and media are unchanged.

## Local library

`LocalLibrary` (Kotlin) owns `filesDir/library/`:

```text
catalog.json     items, custom order and folders; written to a temp file, then renamed
media/<id>.<ext> the photo or video as a normal file
thumbs/<id>.jpg  thumbnail, at most 512 px on the long side
tmp/             import staging, emptied on start
```

Import streams each picked content URI into `tmp/` while computing SHA-256, skips content already in the catalog, makes the thumbnail, reads the photo or video date and video duration, moves the files into place and then writes the catalog. The catalog write is the commit point. On start, when the catalog is readable, `tmp/` is cleared and files without a catalog entry are removed. When the catalog is missing or unreadable and `media/` or `thumbs/` hold any files, nothing is deleted and startup fails with "HushVault could not read its library file. Your photos were not touched.", which the Home screen shows. A fresh install with no catalog and no media starts with an empty library.

Other apps can share photos and videos to HushVault (`SEND` and `SEND_MULTIPLE` on `MainActivity`). `MainActivity` hands the `EXTRA_STREAM` URIs of a launch or new intent to `SharedMedia`, a process-level holder, and the module emits `HushVaultShared` when the app is running. While the vault is unlocked, `SharedImport` takes them with `takeSharedUris`, imports them into All items, shows the result toast and opens All items; while it is locked they stay in the holder, so a vault that is never unlocked imports nothing. Shared items are never offered for deletion.

After an import from the document picker that added items, the gallery offers to delete the picked originals. `deleteOriginals` maps each picked URI to its media store URI with `MediaStore.getMediaUri` and removes the mapped ones with one `MediaStore.createDeleteRequest`, which Android asks the user to confirm. A URI that cannot be mapped (a cloud document provider, Downloads) is reported as not deleted; declining the confirmation rejects with `E_CANCELLED`, which the facade turns into a null result.

`LibraryStore` is one instance per process. The LocalLibrary module, the CloudVault module and the upload job share it, and its public methods are `@Synchronized`, so every write to `catalog.json` is serialized. The cloud engine reads and updates the library only through the `CloudLibrary` interface that `LibraryStore` implements.

`catalog.json` holds the items, the custom order and the folders. Each item records its name, kind, MIME type, size, dates, SHA-256 digest, whether a local copy exists, the key of the storage space that holds its cloud copy, whether it is a favourite, its rotation (0, 90, 180 or 270 degrees; absent is 0; a photo is shown turned and the file never changes), and any pending upload (target space and resumable session). A folder is an id, a name, the ids of its items and an optional cover item; the order of the folders is their Custom order; an item can be in any number of folders, and deleting an item removes it from all of them (and clears a cover that was that item). The file also holds `rev` and `spaces` of the last cloud catalog made on this phone and `publishedRev`, the last rev every connected space received. A folder edit, a favourite change or an item rename raises `rev`, which marks the catalog as not yet published.

The home screen lists All items, Favourites and the folders; each opens the gallery screen, which takes a scope: all, favourites or a folder id. Favourites is not a folder, so it has no folder options and no import. Type, State and Sort are kept per gallery in the phone preferences (`galleryViews`, keyed by folder id, `all` or `favourites`), not in the catalog. The home arrangement of the folders (`folderArrangement`: Name, Newest, Most items or Custom) is a phone preference too; Custom is the catalog order. So is `muted`, shared by every video in the viewer.

Export to phone copies the media file of each item with a local copy into the phone's shared storage through MediaStore: `Pictures/HushVault` for photos and `Movies/HushVault` for videos, with the item name and MIME type. The row is inserted pending, the file is streamed in, and the row is then made visible; when a copy fails the row is deleted, so no partial file stays. MediaProvider gives a name that already exists in the folder a numbered one, so nothing is overwritten. Cloud only items are skipped. The call returns the same `{ done, skipped, failed }` result as a removal, and the same message formatter turns it into a toast. The copy is not synchronized with the catalog, so a long video copy does not block other library calls. Exported files leave the vault and its protection.

`src/platform/localLibrary.ts` is the only TypeScript code that calls the module. Screens show thumbnails and media straight from their `file://` URIs, so photos open and videos play and seek without a copy.

## Cloud storage

The cloud package (Kotlin) keeps encrypted copies of items in connected storage spaces. A storage space is a Google Drive account, authorized with the `drive.file` scope, or a Cloudflare R2 bucket.

- `CloudVaultModule` is the React-facing module. `src/platform/cloudVault.ts` is the only TypeScript code that calls it.
- Cloudflare R2 has no sign-in, so the user pastes the Account ID, Access Key ID, Secret Access Key and bucket name. The Add Cloudflare R2 screen (with a size limit field) and Open existing vault (default limit) share the `R2Form` component; both call `connectR2`, which checks the keys against the bucket and rejects with a readable message when Cloudflare refuses them. An R2 space row on Storage spaces shows its limit; `setSpaceLimit` changes it.
- `CloudSession` holds the vault key and the `vault.json` text in memory while the vault is unlocked. The app sets it after unlock and clears it on lock.
- `CloudEngine` uploads, downloads, removes and deletes items across the connected spaces and writes the encrypted catalog. An upload goes to the space with the most free space, or to the space the user chose; an item that does not fit the chosen space is reported as having no room and never goes elsewhere.
- `GoogleDriveSpace`, `GoogleAuth` and `GoogleAccount` implement the `StorageSpace` interface for Drive. `SpaceStore` keeps the connected accounts in an encrypted file.
- `R2Space` implements `StorageSpace` for a Cloudflare R2 bucket over the S3 API with OkHttp and no AWS SDK. `SigV4` signs each request (region `auto`, service `s3`, unsigned payload) and `R2Credential` is the JSON credential kept in `SpaceStore`: account id, access key id, secret access key, bucket and size limit. Requests are path style, `https://<accountId>.r2.cloudflarestorage.com/<bucket>/HushVault/<vaultId>/...`, with `application/octet-stream` and no object metadata. A file of at most 8 MiB is one PUT; a larger one is a multipart upload in fixed 8 MiB parts. The `UploadSession` holds the upload id and the bytes of the parts that landed, and a resume lists the parts for their ETags. `freeBytes` is the space's size limit minus the sizes of the objects under `HushVault/`, and `vaultIds` lists the folders under it. `verify()` is the one signed request that Connect uses to check the keys and the bucket. `openSpace` picks the adapter from the record's type, `gdrive` or `r2`.
- `UploadJobService` runs the upload as a user-initiated data transfer job with a notification. Progress is read through `uploadStatus`; a finished run's summary stays until the screen calls `acknowledgeUpload`.
- `CloudCrypto` encrypts each file in 1 MiB AES-256-GCM chunks under a key derived from the vault key.

Each space holds `HushVault/<vaultId>/` with `items/<id>.enc`, `thumbs/<id>.enc`, `catalog.enc` and `vault.json`. The encrypted catalog holds `rev`, `spaces`, the items in the cloud (each with its name, favourite flag and rotation; an item without the flag is not a favourite and one without a rotation is not turned), the custom order and the folders; each folder lists only its items that are in the cloud (and its cover only if that item is), and a catalog without `folders` has none. On a new phone, Open existing vault connects an account, finds the vault ids, unlocks one with the password or recovery key and reads the newest catalog; every item then shows as Cloud only, in the folders the catalog lists.

Every catalog write takes the rev, spaces, order, folders and each item's name, favourite flag and rotation from the library at write time, so an edit made while an upload runs is in the run's catalog write. After a folder or item edit, `src/platform/localLibrary.ts` marks the catalog dirty and `publishCatalog` sends the stale catalog to the connected spaces about 3 seconds after the last edit, or at once when the app goes to the background or the vault locks, unless an upload runs.

A Cloud only thumbnail downloads once into the item's plain thumbnail file under `thumbs/` in app-private storage; `downloadThumbnail` returns that file without a request when it is already on disk. The TypeScript loader keeps resolved thumbnail URIs in memory, so a remounted tile uses the cached URI, and runs at most four native loads at once.

## Tests

Jest replaces native modules with fakes. `__tests__/support/fakeLocalLibrary.ts` and `__tests__/support/fakeCloudVault.ts` are in-memory stand-ins for the library and cloud facades used by the screen tests. Kotlin unit tests cover the cloud engine and the stores; see `docs/TESTING.md`.
