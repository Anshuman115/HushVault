import { OAuthClientConfig, OAuthProviderId } from './oauth';

const redirectUri = 'hushvault://oauth/callback';

export const OAUTH_CLIENTS: Record<OAuthProviderId, OAuthClientConfig> = {
  'google-drive': {
    providerId: 'google-drive',
    authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenEndpoint: 'https://oauth2.googleapis.com/token',
    clientId: '',
    redirectUri,
    scopes: ['https://www.googleapis.com/auth/drive.file'],
    tokenAuthStyle: 'body',
    authorizationParams: { access_type: 'offline', prompt: 'consent' },
  },
  dropbox: {
    providerId: 'dropbox',
    authorizationEndpoint: 'https://www.dropbox.com/oauth2/authorize',
    tokenEndpoint: 'https://api.dropboxapi.com/oauth2/token',
    clientId: '',
    redirectUri,
    scopes: ['files.content.read', 'files.content.write', 'account_info.read'],
    tokenAuthStyle: 'body',
    authorizationParams: { token_access_type: 'offline' },
  },
  onedrive: {
    providerId: 'onedrive',
    authorizationEndpoint:
      'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    tokenEndpoint:
      'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    clientId: '',
    redirectUri,
    scopes: ['Files.ReadWrite.AppFolder', 'User.Read', 'offline_access'],
    tokenAuthStyle: 'body',
  },
  box: {
    providerId: 'box',
    authorizationEndpoint: 'https://account.box.com/api/oauth2/authorize',
    tokenEndpoint: 'https://api.box.com/oauth2/token',
    clientId: '',
    redirectUri,
    scopes: [],
    tokenAuthStyle: 'body',
  },
};

export function getOAuthClient(providerId: OAuthProviderId): OAuthClientConfig {
  const client = OAUTH_CLIENTS[providerId];
  if (!client.clientId)
    throw new Error('Sign-in setup is not available in this build');
  return client;
}
