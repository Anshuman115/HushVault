# HushVault design QA

Current result: responsive provider hub and build pass complete. The latest
physical-device run is blocked because Wi-Fi ADB is not currently reachable.

Latest automated checks on 2026-09-15: 28 Jest suites / 84 tests passing,
TypeScript passing, ESLint passing, secret and em-dash scans passing, the web
production build passing, and the headless browser flow passing. Vite still
reports its existing configuration-loader and large-chunk warnings.

The Android debug APK also builds successfully. The connected phone was not
installable in this run: ADB initially listed no devices, the discovered
SM-S911B Wi-Fi service timed out on IPv4, and its advertised port refused IPv6
connections. No phone data was cleared or changed.

The current provider hub was checked through the automated UI suite and web
smoke flow. It includes Google Drive, Dropbox, OneDrive, Box, WebDAV, Amazon
S3, Cloudflare R2, Backblaze B2, Wasabi, MinIO or custom S3, and an encrypted
folder export option. The consumer-provider buttons use hosted sign-in flows,
not raw access-token fields.

## Current revision

This revision adds viewport-filling web layout, scrollable auth screens,
native safe-area insets, consistent gutters and settings padding, 2/3/4/5
column responsive grids, provider marks with screen reader labels, SurfaceCard
overflow clipping so final dividers do not poke past rounded corners,
SettingRow hideDivider for last rows, dark tone delete action and Rule on
forest detail screens, sage Field labels and hints on dark surfaces, Button
screen reader labels, and a BrandMark loading state with no Night Archive
folder metaphor, correct cold-start locking, dark status-bar treatment, Android
Back navigation, and a compact landscape import action that avoids tab overlap.

Browser QA covered welcome, create/error, unlock, vault, filters, photo detail,
lock, settings, nested provider routes, and provider forms at 320x568,
390x844, 844x390, and 1280x900. Earlier native QA covered the Samsung SM-S911B at
1080x2340, including vault creation, wrong password, Android Photo Picker
import, encrypted photo and video display, filters, details, settings,
Google Drive, Dropbox, WebDAV, and S3 setup screens, safe areas, Android Back,
landscape at 2340x1080, and font scale 1.3. The device was restored to portrait,
font scale 1.0, and automatic rotation.

Earlier cloud sync was also exercised through the physical device using a temporary
WebDAV endpoint over an ADB reverse tunnel. The app reported 2 items sent,
the endpoint received 2 encrypted objects plus 2 metadata sidecars, and the
stored bytes contained no known plaintext marker. The test provider was then
removed and the device returned to the on-device-only setting.

## Earlier revision notes (not reverified)

- Welcome, create vault, vault empty, settings, cloud storage, and locked states
  were rendered at 420x820 and reviewed visually.
- The welcome and empty states use the supplied HushVault logo asset.
- Light screens use ivory, paper, sage, and forest tokens. Locked and detail
  states use the forest security surface.
- Desktop rendering was reviewed at 1280x900 with a centered content measure.
- The frontend static audit runs against the web source root because the
  project UI is React Native and its `onPress` affordances are not represented
  by the audit's HTML event detector.
- Browser smoke covered create, invalid password feedback, settings, provider
  setup, lock, unlock, import, and scroll checks.
- Native behavior remains on the existing local encryption, repository, picker,
  biometric, lock timeout, and provider contracts.

## Notes

The provided logo is a 1254px dark-background raster, so it is presented inside
the shared rounded brand frame at compact, standard, and large sizes. No new
generated asset was needed.

Known reference gaps kept honest for this batch: the vault uses a direct
Import Media action rather than a separate Import Media choice screen; detail
viewer keeps Remove local copy and metadata rather than Share, Info, and More
actions that have no implemented behavior; Settings keeps existing biometric,
timeout, backup, sync, theme, and about rows without inventing Change Password.
Cloud provider credentials and current OAuth callbacks were not exercised with
live accounts. Provider client IDs are intentionally empty until app
registrations and redirect URIs are supplied for the public release.
Share, extra detail fields, password change, and live provider sync should only
be added or tested with real domain and platform support.
