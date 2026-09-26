import {
  buildAuthorizationUrl,
  createPkceRequest,
  exchangeOAuthCode,
  parseOAuthCallback,
  refreshOAuthToken,
  tokenNeedsRefresh,
} from '../src/auth/oauth';

const randomBytes = (length: number) => new Uint8Array(length).fill(7);
const client = {
  providerId: 'dropbox' as const,
  authorizationEndpoint: 'https://auth.example/authorize',
  tokenEndpoint: 'https://auth.example/token',
  clientId: 'public-client',
  redirectUri: 'hushvault://oauth/callback',
  scopes: ['files.content.write'],
  tokenAuthStyle: 'body' as const,
};

test('creates a URL-safe PKCE request and encodes all authorization inputs', async () => {
  const request = await createPkceRequest(randomBytes);
  const url = new URL(buildAuthorizationUrl(client, request));
  expect(url.searchParams.get('state')).toBe(request.state);
  expect(url.searchParams.get('code_challenge')).toBe(request.challenge);
  expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  expect(url.searchParams.get('redirect_uri')).toBe(client.redirectUri);
});

test('rejects a callback with a different state', () => {
  expect(() =>
    parseOAuthCallback(
      'hushvault://oauth/callback?code=abc&state=wrong',
      'expected',
    ),
  ).toThrow('OAuth state validation failed');
});

test('refreshes tokens before their expiry window', () => {
  expect(
    tokenNeedsRefresh({ accessToken: 'a', expiresAt: 120_000 }, 100_000),
  ).toBe(true);
  expect(
    tokenNeedsRefresh({ accessToken: 'a', expiresAt: 600_000 }, 100_000),
  ).toBe(false);
});

test('exchanges a code and keeps the refresh token when refresh omits one', async () => {
  const request = await createPkceRequest(randomBytes);
  const fetchImpl = jest
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        access_token: 'access',
        refresh_token: 'refresh',
        expires_in: 3600,
      }),
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'new-access', expires_in: 3600 }),
    });

  const exchanged = await exchangeOAuthCode(client, request, 'code', fetchImpl);
  const refreshed = await refreshOAuthToken(client, exchanged, fetchImpl);

  expect(exchanged.accessToken).toBe('access');
  expect(refreshed).toMatchObject({
    accessToken: 'new-access',
    refreshToken: 'refresh',
  });
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

test('uses standard Base64 for HTTP Basic token authentication', async () => {
  const request = await createPkceRequest(randomBytes);
  const basicClient = { ...client, tokenAuthStyle: 'basic' as const };
  const fetchImpl = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ access_token: 'access' }),
  });

  await exchangeOAuthCode(basicClient, request, 'code', fetchImpl);

  expect(fetchImpl.mock.calls[0][1].headers).toMatchObject({
    Authorization: 'Basic cHVibGljLWNsaWVudDo=',
  });
});

test('preserves OAuth response status and invalid_grant body for callers', async () => {
  const fetchImpl = jest.fn().mockResolvedValue({
    ok: false,
    status: 400,
    json: async () => ({
      error: 'invalid_grant',
      error_description: 'The refresh token has been revoked.',
    }),
  });

  await expect(
    refreshOAuthToken(
      client,
      { accessToken: 'old', refreshToken: 'refresh', expiresAt: 1 },
      fetchImpl,
    ),
  ).rejects.toMatchObject({
    name: 'OAuthTokenResponseError',
    status: 400,
    oauthError: 'invalid_grant',
    oauthErrorDescription: 'The refresh token has been revoked.',
    responseBody: {
      error: 'invalid_grant',
      error_description: 'The refresh token has been revoked.',
    },
  });
});
