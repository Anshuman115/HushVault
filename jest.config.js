module.exports = {
  preset: 'react-native',
  setupFiles: ['./jest.setup.js'],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation|react-native-gesture-handler|react-native-reanimated)/)',
  ],
  // The agent scratch directory keeps source copies for baseline diffs. It is
  // not part of the project tree and must never be collected as test suites.
  testPathIgnorePatterns: [
    '/node_modules/',
    '/\\.impeccable/',
    '/__tests__/support/',
  ],
};
