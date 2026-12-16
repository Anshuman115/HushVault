# Architecture

HushVault is a React Native 0.81 TypeScript app for Android 14 and later, with Kotlin native modules. There is no backend.

## Layers

```text
App.tsx              app lock state, navigation stack, background lock
src/screens          Welcome, Locked, Vault (gallery), MediaDetail, Settings, RecoveryKey
src/components       shared UI built on the tokens in src/theme.ts
src/domain           pure logic: vault session, gallery order, lock preferences, lock generation
src/crypto           scrypt key derivation, AES-256-GCM envelopes, recovery key
src/platform         thin wrappers over native modules and React Native libraries
android/.../library  LocalLibrary native module: import, thumbnails, catalog, delete
```

## App lock

Creating a vault draws a random 32-byte vault key and wraps it with a key derived from the password by scrypt. The wrapped key and its parameters are saved through `react-native-keychain` (`src/platform/secureConfig.ts`). Unlocking derives the key again and unwraps the vault key into memory. The recovery key wraps the same vault key; that wrapping is part of the vault config, so the config uploaded as `vault.json` lets a new phone open the vault with the password or the recovery key. The recovery key is shown once, as the last step of creating a vault. Biometric unlock stores the vault key behind Android Keystore biometric access control. The app locks after the chosen timeout and whenever it leaves the foreground.

## Local library

`LocalLibrary` (Kotlin) owns `filesDir/library/`:

```text
catalog.json     items and custom order; written to a temp file, then renamed
media/<id>.<ext> the photo or video as a normal file
thumbs/<id>.jpg  thumbnail, at most 512 px on the long side
tmp/             import staging, emptied on start
```

Import streams each picked content URI into `tmp/` while computing SHA-256, skips content already in the catalog, makes the thumbnail, reads the photo or video date and video duration, moves the files into place and then writes the catalog. The catalog write is the commit point; files without a catalog entry are removed on start. One thread runs every library call, so `catalog.json` has a single writer.

`src/platform/localLibrary.ts` is the only TypeScript code that calls the module. Screens show thumbnails and media straight from their `file://` URIs, so photos open and videos play and seek without a copy.

## Tests

Jest replaces native modules with fakes. `__tests__/support/fakeLocalLibrary.ts` is an in-memory stand-in for the library facade used by the screen tests.
