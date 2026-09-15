import { Linking } from 'react-native';

export class OAuthPlatformError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OAuthPlatformError';
  }
}

export async function openOAuthUrl(url: string): Promise<void> {
  try {
    await Linking.openURL(url);
  } catch {
    throw new OAuthPlatformError('Could not open secure sign-in');
  }
}

export async function waitForOAuthCallback(
  timeoutMs = 5 * 60 * 1000,
): Promise<string> {
  const initialUrl = await Linking.getInitialURL();
  if (initialUrl?.startsWith('hushvault://oauth/callback')) return initialUrl;

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      subscription.remove();
      callback();
    };
    const subscription = Linking.addEventListener('url', event => {
      if (!event.url.startsWith('hushvault://oauth/callback')) return;
      finish(() => resolve(event.url));
    });
    const timeout = setTimeout(
      () =>
        finish(() =>
          reject(
            new OAuthPlatformError('Sign-in timed out. Please try again.'),
          ),
        ),
      timeoutMs,
    );
  });
}
