export class OAuthPlatformError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OAuthPlatformError';
  }
}

export async function openOAuthUrl(url: string): Promise<void> {
  if (!url.startsWith('https://'))
    throw new OAuthPlatformError(
      'Browser OAuth needs an HTTPS callback configuration',
    );
  window.location.assign(url);
}

export async function waitForOAuthCallback(): Promise<string> {
  throw new OAuthPlatformError(
    'Browser OAuth needs an HTTPS callback configuration',
  );
}
