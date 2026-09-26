export class NextcloudLoginError extends Error {
  readonly code: 'cancelled' | 'expired' | 'configuration' | 'network';

  constructor(code: NextcloudLoginError['code'], message: string = code) {
    super(message);
    this.name = 'NextcloudLoginError';
    this.code = code;
  }
}

export function validateStorageUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new NextcloudLoginError('configuration', 'configuration');
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.hash) {
    throw new NextcloudLoginError('configuration', 'configuration');
  }
  return url;
}

type Clock = { now(): number; sleep(milliseconds: number): Promise<void> };
type LoginOptions = {
  fetch?: typeof fetch;
  openBrowser?: (url: string) => void | Promise<void>;
  clock?: Clock;
  timeoutMs?: number;
  initialPollIntervalMs?: number;
};

function safeError(error: unknown): NextcloudLoginError {
  if (error instanceof NextcloudLoginError) return error;
  return new NextcloudLoginError('network', 'Nextcloud login failed');
}

export async function nextcloudLogin(
  server: string,
  signal: AbortSignal,
  options: LoginOptions = {},
): Promise<{ server: string; loginName: string; appPassword: string }> {
  const base = validateStorageUrl(server);
  const origin = base.origin;
  const fetchImpl = options.fetch ?? fetch;
  const openBrowser = options.openBrowser ?? (() => undefined);
  const clock = options.clock ?? {
    now: () => Date.now(),
    sleep: (milliseconds: number) =>
      new Promise<void>(resolve => setTimeout(resolve, milliseconds)),
  };
  const timeoutMs = options.timeoutMs ?? 120_000;
  const start = clock.now();
  if (signal.aborted) throw new NextcloudLoginError('cancelled', 'cancelled');
  const endpoint = new URL('/index.php/login/flow', base).toString();
  let response: Response;
  try {
    response = await fetchImpl(endpoint, { method: 'POST' });
  } catch (error) {
    throw safeError(error);
  }
  if (!response.ok)
    throw new NextcloudLoginError(
      'network',
      'Nextcloud login flow unavailable',
    );
  const flow = (await response.json()) as {
    poll?: string | { token?: string; endpoint?: string };
    token?: string;
    endpoint?: string;
    login?: string;
  };
  const pollObject =
    flow.poll && typeof flow.poll === 'object' ? flow.poll : undefined;
  const pollString = typeof flow.poll === 'string' ? flow.poll : undefined;
  const pollUrl =
    flow.endpoint ??
    pollObject?.endpoint ??
    (pollString?.startsWith('http') ? pollString : undefined);
  const pollToken =
    flow.token ??
    pollObject?.token ??
    (pollString?.startsWith('http') ? undefined : pollString);
  const loginUrl = flow.login;
  if (!pollUrl || !loginUrl)
    throw new NextcloudLoginError('configuration', 'configuration');
  const validOrigin = (value: string) => {
    const url = validateStorageUrl(value);
    if (url.origin !== origin)
      throw new NextcloudLoginError('configuration', 'configuration');
    return url.toString();
  };
  const safePollUrl = validOrigin(pollUrl);
  const safeLoginUrl = validOrigin(loginUrl);
  await openBrowser(safeLoginUrl);
  let interval = options.initialPollIntervalMs ?? 1_000;
  while (true) {
    if (signal.aborted) throw new NextcloudLoginError('cancelled', 'cancelled');
    if (clock.now() - start >= timeoutMs)
      throw new NextcloudLoginError('expired', 'Nextcloud login expired');
    let poll: Response;
    try {
      poll = await fetchImpl(safePollUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: pollToken }),
        signal,
      });
    } catch (error) {
      if (signal.aborted)
        throw new NextcloudLoginError('cancelled', 'cancelled');
      throw safeError(error);
    }
    if (poll.ok && poll.status !== 202) {
      const result = (await poll.json()) as Partial<{
        server: string;
        loginName: string;
        appPassword: string;
      }>;
      if (!result.server || !result.loginName || !result.appPassword)
        throw new NextcloudLoginError('configuration', 'configuration');
      const resultServer = validateStorageUrl(result.server);
      if (resultServer.origin !== origin)
        throw new NextcloudLoginError('configuration', 'configuration');
      return {
        server: resultServer.toString(),
        loginName: result.loginName,
        appPassword: result.appPassword,
      };
    }
    if (
      ![202, 404].includes(poll.status) &&
      poll.status >= 400 &&
      poll.status !== 425
    )
      throw new NextcloudLoginError(
        'network',
        'Nextcloud login polling failed',
      );
    await clock.sleep(interval);
    interval = Math.min(interval * 2, 5_000);
  }
}
