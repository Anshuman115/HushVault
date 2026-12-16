module.exports = {
  preset: 'react-native',
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation)/)',
  ],
  // The agent scratch directory keeps source copies for baseline diffs. It is
  // not part of the project tree and must never be collected as test suites.
  testPathIgnorePatterns: [
    '/node_modules/',
    '/\\.impeccable/',
    '/__tests__/support/',
  ],
};
