import { getOAuthClient } from '../src/auth/oauthClients';
import { OAuthPlatformError } from '../src/platform/oauth';

test('missing public client ids are reported as setup-required', () => {
  expect(() => getOAuthClient('google-drive')).toThrow(
    'Sign-in setup is not available in this build',
  );
});

test('platform errors do not expose callback or token values', () => {
  const error = new OAuthPlatformError('OAuth sign-in was cancelled');
  expect(error.message).not.toContain('access');
  expect(error.message).not.toContain('state=');
});
