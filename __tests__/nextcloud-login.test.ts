import {
  NextcloudLoginError,
  nextcloudLogin,
  validateStorageUrl,
} from '../src/providers/nextcloudLogin';
import {
  connectManual,
  type ManualConnectionInput,
} from '../src/providers/webdavSetup';

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as Response;
}

const validFlow = {
  poll: {
    token: 'poll-token',
    endpoint: 'https://cloud.example/index.php/login/flow/poll',
  },
  login: 'https://cloud.example/index.php/login/flow/authorize',
};

describe('Nextcloud Login Flow v2', () => {
  it('accepts only HTTPS storage URLs without credentials or fragments', () => {
    expect(
      validateStorageUrl('https://cloud.example/remote.php/dav/').origin,
    ).toBe('https://cloud.example');
    for (const value of [
      'http://cloud.example',
      'https://user:secret@cloud.example',
      'https://cloud.example/vault#fragment',
    ]) {
      expect(() => validateStorageUrl(value)).toThrow('configuration');
    }
  });

  it('keeps polling while pending and returns the approved app password', async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(validFlow))
      .mockResolvedValueOnce(jsonResponse({}, 404))
      .mockResolvedValueOnce(
        jsonResponse({
          server: 'https://cloud.example',
          loginName: 'person',
          appPassword: 'generated-app-password',
        }),
      );
    const openBrowser = jest.fn();

    await expect(
      nextcloudLogin('https://cloud.example', new AbortController().signal, {
        fetch: fetchImpl,
        openBrowser,
        clock: { now: () => 0, sleep: async () => undefined },
        initialPollIntervalMs: 1,
      }),
    ).resolves.toEqual({
      server: 'https://cloud.example/',
      loginName: 'person',
      appPassword: 'generated-app-password',
    });

    expect(openBrowser).toHaveBeenCalledWith(validFlow.login);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(String(fetchImpl.mock.calls[1][0])).toBe(validFlow.poll.endpoint);
    expect(String(fetchImpl.mock.calls[1][1]?.body)).toContain('poll-token');
  });

  it('treats a pending HTTP response as retryable and expires at the deadline', async () => {
    let now = 0;
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(validFlow))
      .mockResolvedValueOnce(jsonResponse({}, 202));

    await expect(
      nextcloudLogin('https://cloud.example', new AbortController().signal, {
        fetch: fetchImpl,
        openBrowser: jest.fn(),
        timeoutMs: 100,
        initialPollIntervalMs: 10,
        clock: {
          now: () => now,
          sleep: async () => {
            now = 100;
          },
        },
      }),
    ).rejects.toMatchObject({ code: 'expired' });
  });

  it('stops polling when cancelled', async () => {
    const controller = new AbortController();
    const fetchImpl = jest
      .fn()
      .mockResolvedValueOnce(jsonResponse(validFlow))
      .mockResolvedValueOnce(jsonResponse({}, 404));

    await expect(
      nextcloudLogin('https://cloud.example', controller.signal, {
        fetch: fetchImpl,
        openBrowser: jest.fn(),
        clock: {
          now: () => 0,
          sleep: async () => controller.abort(),
        },
        initialPollIntervalMs: 1,
      }),
    ).rejects.toMatchObject({ code: 'cancelled' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('rejects malformed or cross-origin flow URLs before opening or polling', async () => {
    const fetchImpl = jest.fn().mockResolvedValueOnce(
      jsonResponse({
        ...validFlow,
        login: 'https://evil.example/login',
      }),
    );

    await expect(
      nextcloudLogin('https://cloud.example', new AbortController().signal, {
        fetch: fetchImpl,
        openBrowser: jest.fn(),
      }),
    ).rejects.toMatchObject({ code: 'configuration' });
  });

  it('does not leak an app password into manual connection metadata', async () => {
    const staged: Array<{ ref: string; value: unknown }> = [];
    const input: ManualConnectionInput = {
      provider: 'webdav',
      endpoint: 'https://storage.example/vault',
      username: 'person',
      appPassword: 'app-password-secret',
      folder: 'hushvault',
    };

    const result = await connectManual(input, new AbortController().signal, {
      stageCredential: async (ref, value) => {
        staged.push({ ref, value });
      },
    });

    expect(result.kind).toBe('connected');
    if (result.kind !== 'connected') return;
    expect(JSON.stringify(result.connection)).not.toContain(
      'app-password-secret',
    );
    expect(staged).toHaveLength(1);
    expect(JSON.stringify(staged[0].value)).toContain('app-password-secret');
    expect(JSON.stringify(staged[0].value)).not.toContain('primary-password');
  });

  it('validates each manual provider shape and never includes input secrets in errors', async () => {
    const invalidInputs: ManualConnectionInput[] = [
      {
        provider: 'webdav',
        endpoint: 'http://storage.example',
        username: 'person',
        appPassword: 'primary-password',
        folder: 'vault',
      },
      {
        provider: 'hetzner',
        endpoint: 'https://storage.example',
        username: '',
        appPassword: 'primary-password',
        folder: 'vault',
      },
    ];

    for (const input of invalidInputs) {
      await expect(
        connectManual(input, new AbortController().signal, {
          stageCredential: jest.fn(),
        }),
      ).rejects.toThrow('configuration');
    }

    try {
      await connectManual(invalidInputs[0], new AbortController().signal);
    } catch (error) {
      expect(String(error)).not.toContain('primary-password');
    }
  });

  it('exports a typed cancellation error for callers', () => {
    expect(new NextcloudLoginError('cancelled').code).toBe('cancelled');
  });
});
