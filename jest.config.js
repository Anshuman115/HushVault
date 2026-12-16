module.exports = {
  preset: 'react-native',
  // Agent scratch directories keep source copies for baseline diffs. They are
  // not part of the project tree and must never be collected as test suites.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-navigation)/)',
  ],
  testPathIgnorePatterns: [
    '/node_modules/',
    '/\\.superpowers/',
    '/\\.impeccable/',
    '/__tests__/support/',
  ],
};
