import { sha256 } from '@noble/hashes/sha2';
import { bytesToBase64, textToBytes } from '../crypto/encoding';
import { RandomBytes, secureRandomBytes } from '../crypto/random';

export type OAuthProviderId = 'google-drive' | 'dropbox' | 'onedrive' | 'box';

export type OAuthClientConfig = {
  providerId: OAuthProviderId;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  clientId: string;
  redirectUri: string;
  scopes: string[];
  tokenAuthStyle: 'body' | 'basic';
  authorizationParams?: Record<string, string>;
};

export type OAuthTokens = {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  accountLabel?: string;
};

export type PkceRequest = {
  state: string;
  verifier: string;
  challenge: string;
};

export class OAuthTokenResponseError extends Error {
  readonly status: number;
  readonly oauthError?: string;
  readonly oauthErrorDescription?: string;
  readonly responseBody: unknown;

  constructor(status: number, responseBody: unknown) {
    const body =
      responseBody && typeof responseBody === 'object'
        ? (responseBody as {
            error?: unknown;
            error_description?: unknown;
          })
        : undefined;
    const oauthError = typeof body?.error === 'string' ? body.error : undefined;
    const oauthErrorDescription =
      typeof body?.error_description === 'string'
        ? body.error_description
        : undefined;
    super(
      `OAuth token exchange failed (${status}${
        oauthError ? `: ${oauthError}` : ''
      })`,
    );
    this.name = 'OAuthTokenResponseError';
    this.status = status;
    this.oauthError = oauthError;
    this.oauthErrorDescription = oauthErrorDescription;
    this.responseBody = responseBody;
  }
}

function base64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes)
    .replace(/\+/g, '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function randomUrlSafe(length: number, randomBytes: RandomBytes): string {
  return base64Url(randomBytes(length));
}

export async function createPkceRequest(
  randomBytes: RandomBytes = secureRandomBytes,
): Promise<PkceRequest> {
  const verifier = randomUrlSafe(32, randomBytes);
  return {
    state: randomUrlSafe(24, randomBytes),
    verifier,
    challenge: base64Url(sha256(textToBytes(verifier))),
  };
}

export function buildAuthorizationUrl(
  client: OAuthClientConfig,
  request: PkceRequest,
): string {
  const url = new URL(client.authorizationEndpoint);
  url.searchParams.set('client_id', client.clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', client.redirectUri);
  url.searchParams.set('scope', client.scopes.join(' '));
  url.searchParams.set('state', request.state);
  url.searchParams.set('code_challenge', request.challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  for (const [key, value] of Object.entries(client.authorizationParams ?? {}))
    url.searchParams.set(key, value);
  return url.toString();
}

export function parseOAuthCallback(
  callbackUrl: string,
  expectedState: string,
): { code: string; state: string } {
  const url = new URL(callbackUrl);
  const providerError = url.searchParams.get('error');
  if (providerError) throw new Error('OAuth sign-in was cancelled');
  const state = url.searchParams.get('state');
  if (!state || state !== expectedState)
    throw new Error('OAuth state validation failed');
  const code = url.searchParams.get('code');
  if (!code) throw new Error('OAuth callback did not contain a code');
  return { code, state };
}

function tokenRequestHeaders(
  client: OAuthClientConfig,
): Record<string, string> {
  if (client.tokenAuthStyle === 'basic') {
    const credentials = bytesToBase64(textToBytes(`${client.clientId}:`));
    return { Authorization: `Basic ${credentials}` };
  }
  return { 'Content-Type': 'application/x-www-form-urlencoded' };
}

function tokenRequestBody(
  client: OAuthClientConfig,
  params: Record<string, string>,
): string {
  const body = new URLSearchParams({ client_id: client.clientId, ...params });
  return body.toString();
}

async function parseTokenResponse(
  response: Response,
  previous?: OAuthTokens,
): Promise<OAuthTokens> {
  const payload = (await response.json().catch(() => undefined)) as
    | {
        access_token?: unknown;
        refresh_token?: unknown;
        expires_in?: unknown;
      }
    | undefined;
  if (!response.ok) throw new OAuthTokenResponseError(response.status, payload);
  if (typeof payload?.access_token !== 'string' || !payload.access_token)
    throw new Error('OAuth response did not contain an access token');
  const expiresIn =
    typeof payload.expires_in === 'number' ? payload.expires_in : undefined;
  return {
    accessToken: payload.access_token,
    refreshToken:
      typeof payload.refresh_token === 'string'
        ? payload.refresh_token
        : previous?.refreshToken,
    expiresAt: expiresIn ? Date.now() + expiresIn * 1000 : previous?.expiresAt,
    accountLabel: previous?.accountLabel,
  };
}

export async function exchangeOAuthCode(
  client: OAuthClientConfig,
  request: PkceRequest,
  code: string,
  fetchImpl: typeof fetch = fetch,
): Promise<OAuthTokens> {
  const response = await fetchImpl(client.tokenEndpoint, {
    method: 'POST',
    headers: tokenRequestHeaders(client),
    body: tokenRequestBody(client, {
      code,
      grant_type: 'authorization_code',
      redirect_uri: client.redirectUri,
      code_verifier: request.verifier,
    }),
  });
  return parseTokenResponse(response);
}

export function tokenNeedsRefresh(
  tokens: OAuthTokens,
  now = Date.now(),
): boolean {
  return Boolean(tokens.expiresAt && tokens.expiresAt - now <= 5 * 60 * 1000);
}

export async function refreshOAuthToken(
  client: OAuthClientConfig,
  tokens: OAuthTokens,
  fetchImpl: typeof fetch = fetch,
): Promise<OAuthTokens> {
  if (!tokens.refreshToken)
    throw new Error('OAuth refresh token is unavailable');
  const response = await fetchImpl(client.tokenEndpoint, {
    method: 'POST',
    headers: tokenRequestHeaders(client),
    body: tokenRequestBody(client, {
      grant_type: 'refresh_token',
      refresh_token: tokens.refreshToken,
    }),
  });
  return parseTokenResponse(response, tokens);
}
