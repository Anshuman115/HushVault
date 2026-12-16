# HushVault documentation

- [Project guide](guide.html)
- [Architecture](ARCHITECTURE.md)
- [Security model](SECURITY.md)
- [Storage providers](STORAGE.md)
- [Testing](TESTING.md)
- [Google Play notes](PLAY_STORE.md)
- [Decisions and deviations](DECISIONS.md)
- [Requirement audit](AUDIT.md)
- [Changelog](CHANGELOG.md)

HushVault shares its React Native UI between Android and a browser target. Android uses app-private files, Keystore, and biometrics. The browser uses IndexedDB and browser file input. Cloud connector work is deliberately bounded to interfaces and honest configuration errors until provider credentials and integration testing are available.
