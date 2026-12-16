# HushVault confirmed backup, security and media design

Status: user-confirmed product decisions, planning only. This revision takes precedence over conflicting behavior in the earlier provider design and plan. Provider-specific authentication research remains applicable.

## Mandatory constraints

- User-facing name is HushVault. Preserve `com.hushvault`.
- No implementation, dependency installation, builds, tests or phone interaction during planning.
- Preserve unrelated staged, unstaged and untracked work.
- No em dash in documentation or app copy.
- Keep password unlock and persistent, explicitly enrolled biometric unlock with vault-password fallback.
- Automatically back up photos in the background; videos require explicit selection.
- Use Wi-Fi by default for all network backups, including manual video jobs; mobile data requires opt-in.
- Keep remote copies after local deletion and provider switching.
- Never provide a background worker the plaintext vault key or password.
- Unverified providers are disabled with a visible Coming soon tag.

## Confirmed behavior and precise defaults

One active destination. On a successful provider switch, unchanged older media is not copied to the new destination. New imports and edits after the switch target the new destination. Photo edits qualify automatically; video edits remain manual. No image/video editor is added by this scope: existing metadata edits and future content-revision events use this policy.

Switching establishes an atomic monotonic event boundary. Pause/cancel old queued transfers and prevent old workers from committing snapshots after the boundary. Leave old committed backups untouched. Show an old pending count rather than silently retargeting it; explicit single/multiple video selection can target existing videos to the current destination. Failed switches preserve the old queue and connection. The first provider connection includes existing photos; videos still require selection.

Background means Android-scheduled eventual work, not guaranteed immediate execution after force-stop or under OS/battery restrictions. Show Waiting for Wi-Fi, Waiting for Android, Open app to reconnect, and Preparing backup after unlock distinctly. No unattended biometric prompts.

Prepare immutable encrypted objects AND destination-specific encrypted recovery manifests while unlocked. A worker uploads prepared files only. No whole-vault manifest containing references to objects absent from that destination. Each committed destination manifest accumulates its backed-up revisions, including locally deleted items; local deletion does not remove their recovery references. Every blob has a ciphertext digest. Jobs pin files until complete/cancelled to prevent local delete from breaking upload.

Persist a native transactional queue and connection generation. Native WorkManager worker uses native provider session/transfer facades, not a presumed running JS runtime. Tokens may be available to background transport under device-protected credential policy, but the vault decryption key remains separately biometric-gated. After reboot, wait for device credential unlock. SDK interaction-required pauses until user opens app.

Wi-Fi means actual Wi-Fi transport, not merely UNMETERED, which can include non-Wi-Fi networks. Check validated connectivity and transport before and during transfer, including VPN underlying-network ambiguity; fail closed to Waiting for Wi-Fi when transport cannot be verified. Mobile opt-in permits cellular. Local SAF folder writes require no internet. Respect user metered Wi-Fi preferences with an explicit waiting explanation.

## Restore across historical providers

Keep encrypted destination history with provider/account/destination identifiers and event ranges, no credentials. Active means upload target, not removal of restore history. Old account credentials can be disconnected; restore reconnects them explicitly. A single provider can restore only its own committed subset. Show this before switching and before restore.

Extend the empty-target restore into a staged multi-source restore session. Connect providers sequentially without changing the live upload destination. Authenticate each source and confirm vault identity/key lineage; combine same-vault revisions by stable object ID plus revision ID. Deduplicate identical revisions, retain distinct revisions with source labels instead of silently overwriting. Missing sources produce an explicit partial restore confirmation. Commit atomically once, never merge directly into a live populated vault. No cross-device continuous sync.

## Recovery key

Optional setup after password or biometric authentication: generate a cryptographically random 32-byte recovery secret, display grouped base64url with checksum, require confirmation of saved key, and wrap the existing vault key under it with dedicated versioned associated data. Persist only the encrypted recovery envelope and key identifier, never the recovery secret. Screens remain capture-protected; offer a deliberate save-to-file action with warning, not automatic clipboard or cloud upload.

Keep existing password-wrapped config format readable. Add optional recovery envelope to backup framing and secure local config sidecar, not a breaking rewrite of existing AES-GCM associated data. Recovery flow validates key/checksum, unwraps key, requires a new vault password, and re-enrolls biometrics on this phone. Fingerprint is not portable recovery. Enablement after a backup prepares a metadata-only recovery checkpoint referencing that destination's existing objects, without uploading old media to a new provider.

Recovery rotation affects future snapshots and reachable refreshed destinations, not immutable old snapshots. Old passwords/recovery keys may continue unlocking old backups. Disclose this; do not promise retroactive revocation or change untouched old providers automatically.

## Locking and capture

Lock on leaving/switching apps and screen off, with no delay preference. Native privacy cover and playback stop happen before a possible JS delay; dispose session and decrypted media on lock. Native onPause/lifecycle and React Native AppState/blur are coordinated, not independent loops. Biometrics can work after process restart once enrolled. Remove app-level device-PIN fallback if it bypasses the required vault-password alternative. Android itself may require its device PIN before biometrics are usable.

Only an explicitly tracked biometric system prompt gets lifecycle completion handling; it never reveals gallery while obscured. External OAuth, file pickers and provider apps still lock the vault. Their pending nonsecret transaction can resume behind the lock screen. Reject stale unlock results after another lock generation.

Retain existing FLAG_SECURE in MainActivity and verify all secondary/fullscreen surfaces. Block supported screen capture, recents previews, casting to nonsecure surfaces and audio playback capture where supported. No PiP or background playback. Browser preview cannot provide equivalent capture protection. Rooted OS, compromised devices and external cameras are outside this guarantee.

## Gallery and video

All / Photos / Videos views over one library. Sorting: imported date newest/oldest, name A-Z/Z-A, size ascending/descending, video duration shortest/longest and custom ordering. Duration sorting in mixed view places nonvideos and unknown durations last with deterministic ID tie-breaks. Custom order persists encrypted; moving items in a filtered view reorders only those occupied slots in the shared order. Provide accessible Move before/after actions alongside drag gestures.

Single video detail action, multiselect action and Back up all pending videos. Selection grants permission only for exact selected revisions; editing later requires new selection. Photos Back up now never implicitly authorizes videos. Badge each item pending/uploading/backed up/error and destination; do not describe old-provider success as new-provider coverage.

Retain react-native-video unless measured failures justify changing it. Current whole-buffer decrypt-to-private-cache is bounded by existing import limits, not claimed streaming. Authenticate before playback, pause/release immediately on lock, clean private plaintext on error/unmount/startup after crash; prevent stale async callbacks resurrecting playback. No public cache, media scan or external player. Secure deletion of flash storage is not guaranteed.

Acceptance uses real MP4 H.264/AAC baseline plus phone HEVC/MOV/WebM where supported. Verify seek/start/middle/end, pause, replay, rotation, audio focus, Bluetooth, corrupt/truncated files and maximum accepted size. Unsupported codecs show truthful errors, not a promise of universal perfect playback.

## Source evidence

- [WorkManager requests and constraints](https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work)
- [Background restrictions](https://developer.android.com/develop/background-work/background-tasks/bg-work-restrictions)
- [Long-running worker constraints](https://developer.android.com/develop/background-work/background-tasks/persistent/how-to/long-running)
- [Secure activities and FLAG_SECURE limitations](https://developer.android.com/security/fraud-prevention/activities)
- [Audio playback capture controls](https://developer.android.com/media/platform/av-capture)
- [Biometric cryptographic authentication](https://developer.android.com/identity/sign-in/biometric-auth)
- [Device media format support](https://developer.android.com/media/platform/supported-formats)
- [Media3 container versus sample formats](https://developer.android.com/media/media3/exoplayer/supported-formats)

## Execution split

Provider authentication plan remains the base. Then execute background routing and destination restore, security/recovery, and gallery/video subplans. One integrator owns App.tsx, VaultRepository, native registration, manifests and crypto schema. Review these new contracts before provider workers begin; document SDK versions at execution time. No subagent may claim device acceptance from Jest alone.
