module.exports = {
  preset: '@react-native/jest-preset',
  resolver: 'react-native-reanimated/jest/resolver',
  setupFiles: [
    './jest.setup.js',
    'react-native-gesture-handler/jest-setup/disableRootViewCheck.js',
  ],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|react-native-gesture-handler|react-native-reanimated|react-native-worklets)/)',
  ],
  // The agent scratch directory keeps source copies for baseline diffs. It is
  // not part of the project tree and must never be collected as test suites.
  testPathIgnorePatterns: [
    '/node_modules/',
    '/\\.impeccable/',
    '/__tests__/support/',
  ],
};
