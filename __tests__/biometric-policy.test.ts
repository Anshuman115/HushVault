import { classifyBiometricFailure } from '../src/platform/biometrics';

test('unavailable and invalidated biometrics offer the password path', () => {
  expect(classifyBiometricFailure('unavailable')).toBe('password');
  expect(classifyBiometricFailure('key-invalidated')).toBe('password');
  expect(classifyBiometricFailure('lockout')).toBe('password');
  expect(classifyBiometricFailure('user-cancel')).toBe('cancelled');
});
