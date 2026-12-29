const mockLogger = {
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
};

jest.mock('../../src/utils/loggerHelper', () => jest.fn(() => mockLogger));

jest.mock('../../src/config/config', () => ({
  __esModule: true,
  dbConfig: {
    host: 'db.test.internal',
    port: 5432,
    database: 'testdb',
    poolMax: 5,
    idleTimeoutMs: 1000,
    connectionTimeoutMs: 1000,
    queryTimeoutMs: 1000,
    sslMode: 'disable',
    applicationName: 'payment-service-test',
  },
  getDbSecretConfig: jest.fn(),
}));

import { DatabasePoolManager, isAuthenticationError } from '../../src/database/dbPoolManager';
import { requestContextStorage } from '../../src/middlewares/requestContext';

const SECRET_ARN = 'arn:aws:secretsmanager:eu-west-2:000000000000:secret:test-db-secret';

function authError(): Error {
  return Object.assign(new Error('password authentication failed for user "test_user"'), { code: '28P01' });
}

interface FakePool {
  rawQuery: jest.Mock;
  rawConnect: jest.Mock;
  query: (...args: unknown[]) => Promise<unknown>;
  connect: (...args: unknown[]) => Promise<unknown>;
  end: jest.Mock;
  on: jest.Mock;
  password: string;
}

const deniedError = () => Object.assign(new Error('not authorised'), { name: 'AccessDeniedException' });

function setup(options: { fetchSecret?: jest.Mock; clock?: { now: number } } = {}) {
  const clock = options.clock ?? { now: 1_000_000 };
  const pools: FakePool[] = [];
  const createPool = jest.fn((config: { password: string }) => {
    const rawQuery = jest.fn().mockResolvedValue({ rows: [] });
    const rawConnect = jest.fn().mockResolvedValue({ release: jest.fn() });
    const pool: FakePool = {
      rawQuery,
      rawConnect,
      query: rawQuery,
      connect: rawConnect,
      end: jest.fn().mockResolvedValue(undefined),
      on: jest.fn(),
      password: config.password,
    };
    pools.push(pool);
    return pool as never;
  });
  const fetchSecret =
    options.fetchSecret ?? jest.fn().mockResolvedValue({ username: 'test_user', password: 'new-test-password' });
  const loadCredentials = jest.fn().mockResolvedValue({ username: 'test_user', password: 'old-test-password' });
  const manager = new DatabasePoolManager(() => clock.now, createPool as never, fetchSecret, loadCredentials);
  return { manager, pools, fetchSecret, loadCredentials, clock };
}

const warnsWith = (text: string) => mockLogger.warn.mock.calls.filter(([m]) => String(m).includes(text)).length;
const errorsWith = (text: string) => mockLogger.error.mock.calls.filter(([m]) => String(m).includes(text)).length;

describe('DatabasePoolManager', () => {
  const originalArn = process.env.DB_CREDENTIALS_SECRET_ARN;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.DB_CREDENTIALS_SECRET_ARN = SECRET_ARN;
  });

  afterAll(() => {
    process.env.DB_CREDENTIALS_SECRET_ARN = originalArn;
  });

  it('creates one pool and logs one warning and one failure for a failed query after many getPool calls', async () => {
    const { manager, pools, fetchSecret } = setup({ fetchSecret: jest.fn().mockRejectedValue(deniedError()) });
    for (let i = 0; i < 500; i++) await manager.getPool();
    const pool = await manager.getPool();
    pools[0].rawQuery.mockRejectedValue(authError());

    await expect(pool.query('SELECT 1')).rejects.toThrow('password authentication failed');

    expect(pools).toHaveLength(1);
    expect(pools[0].rawQuery).toHaveBeenCalledTimes(1);
    expect(fetchSecret).toHaveBeenCalledTimes(1);
    expect(warnsWith('[SYSTEM][DATABASE][AUTHENTICATION_FAILED]')).toBe(1);
    expect(errorsWith('[SYSTEM][SECRETS_MANAGER][CREDENTIAL_REFRESH_FAILED]')).toBe(1);
  });

  it('refreshes credentials once, recreates the pool and retries the query on the new pool', async () => {
    const { manager, pools, fetchSecret } = setup();
    const pool = await manager.getPool();
    pools[0].rawQuery.mockRejectedValue(authError());

    await expect(pool.query('SELECT 1')).resolves.toEqual({ rows: [] });

    expect(fetchSecret).toHaveBeenCalledTimes(1);
    expect(pools).toHaveLength(2);
    expect(pools[1].password).toBe('new-test-password');
    expect(pools[1].rawQuery).toHaveBeenCalledWith('SELECT 1');
    expect(pools[0].end).toHaveBeenCalled();
    expect(await manager.getPool()).toBe(pools[1]);
    expect(warnsWith('[SYSTEM][DATABASE][AUTHENTICATION_FAILED]')).toBe(1);
    expect(mockLogger.info.mock.calls.some(([m]) => String(m).includes('[SYSTEM][DATABASE][CREDENTIAL_REFRESH_COMPLETED]'))).toBe(true);
  });

  it('retries connect on the new pool after a refresh', async () => {
    const { manager, pools } = setup();
    const pool = await manager.getPool();
    pools[0].rawConnect.mockRejectedValue(authError());

    await expect(pool.connect()).resolves.toBeDefined();
    expect(pools[1].rawConnect).toHaveBeenCalledTimes(1);
  });

  it('shares one refresh between concurrent failing queries', async () => {
    let release: (value: unknown) => void = () => undefined;
    const fetchSecret = jest.fn(() => new Promise((resolve) => { release = resolve; }));
    const { manager, pools } = setup({ fetchSecret: fetchSecret as unknown as jest.Mock });
    const pool = await manager.getPool();
    pools[0].rawQuery.mockRejectedValue(authError());

    const calls = Array.from({ length: 20 }, () => pool.query('SELECT 1'));
    await new Promise((r) => setImmediate(r));
    release({ username: 'test_user', password: 'new-test-password' });
    await Promise.all(calls);

    expect(fetchSecret).toHaveBeenCalledTimes(1);
    expect(pools).toHaveLength(2);
    expect(pools[1].rawQuery).toHaveBeenCalledTimes(20);
    expect(warnsWith('AUTHENTICATION_FAILED')).toBe(1);
  });

  it('does not call Secrets Manager again within the cooldown after a failure', async () => {
    const clock = { now: 5_000_000 };
    const fetchSecret = jest.fn().mockRejectedValue(deniedError());
    const { manager, pools } = setup({ fetchSecret, clock });
    const pool = await manager.getPool();
    pools[0].rawQuery.mockRejectedValue(authError());

    for (let i = 0; i < 10; i++) {
      await expect(pool.query('SELECT 1')).rejects.toThrow('password authentication failed');
      clock.now += 5_000;
    }

    expect(fetchSecret).toHaveBeenCalledTimes(1);
    expect(errorsWith('[SYSTEM][SECRETS_MANAGER][CREDENTIAL_REFRESH_FAILED]')).toBe(1);
    expect(mockLogger.error.mock.calls[0][0]).toContain('action=grant secretsmanager:GetSecretValue');

    clock.now += 60_000;
    await expect(pool.query('SELECT 1')).rejects.toThrow('password authentication failed');
    expect(fetchSecret).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['/webhooks/bacs/payments', 'BACS'],
    ['/callback/health', 'GOVPAY'],
  ])('tags the failure with the flow of the request (%s -> %s)', async (path, domain) => {
    const { manager, pools } = setup({ fetchSecret: jest.fn().mockRejectedValue(deniedError()) });
    const pool = await manager.getPool();
    pools[0].rawQuery.mockRejectedValue(authError());

    await requestContextStorage.run({ path } as never, () => expect(pool.query('SELECT 1')).rejects.toThrow());

    expect(warnsWith(`[${domain}][DATABASE][AUTHENTICATION_FAILED]`)).toBe(1);
    expect(errorsWith(`[${domain}][SECRETS_MANAGER][CREDENTIAL_REFRESH_FAILED]`)).toBe(1);
  });

  it('fetches the secret again shortly after Secrets Manager returned unchanged credentials', async () => {
    const clock = { now: 2_000_000 };
    const fetchSecret = jest
      .fn()
      .mockResolvedValueOnce({ username: 'test_user', password: 'old-test-password' })
      .mockResolvedValueOnce({ username: 'test_user', password: 'new-test-password' });
    const { manager, pools } = setup({ fetchSecret, clock });
    const pool = await manager.getPool();
    pools[0].rawQuery.mockRejectedValue(authError());

    await expect(pool.query('SELECT 1')).rejects.toThrow('password authentication failed');
    expect(warnsWith('CREDENTIAL_REFRESH_UNCHANGED')).toBe(1);

    clock.now += 1_000;
    await expect(pool.query('SELECT 1')).rejects.toThrow('password authentication failed');
    expect(fetchSecret).toHaveBeenCalledTimes(1);

    clock.now += 5_000;
    await expect(pool.query('SELECT 1')).resolves.toEqual({ rows: [] });
    expect(fetchSecret).toHaveBeenCalledTimes(2);
    expect(pools[1].password).toBe('new-test-password');
  });

  it('retries an authentication failure from a replaced pool on the current pool without refreshing again', async () => {
    const { manager, pools, fetchSecret } = setup();
    const oldPool = await manager.getPool();
    pools[0].rawQuery.mockRejectedValue(authError());
    await oldPool.query('SELECT 1');
    expect(fetchSecret).toHaveBeenCalledTimes(1);
    mockLogger.warn.mockClear();

    await expect(oldPool.query('SELECT 2')).resolves.toEqual({ rows: [] });

    expect(fetchSecret).toHaveBeenCalledTimes(1);
    expect(pools).toHaveLength(2);
    expect(pools[1].rawQuery).toHaveBeenCalledWith('SELECT 2');
    expect(mockLogger.warn).not.toHaveBeenCalled();
  });

  it('creates a single pool when getPool is called concurrently on a cold start', async () => {
    const { manager, pools, loadCredentials } = setup();

    const results = await Promise.all(Array.from({ length: 10 }, () => manager.getPool()));

    expect(loadCredentials).toHaveBeenCalledTimes(1);
    expect(pools).toHaveLength(1);
    expect(new Set(results).size).toBe(1);
  });

  it('does not create a new pool when a refresh finishes after the pool was closed', async () => {
    let release: (value: unknown) => void = () => undefined;
    const fetchSecret = jest.fn(() => new Promise((resolve) => { release = resolve; }));
    const { manager, pools } = setup({ fetchSecret: fetchSecret as unknown as jest.Mock });
    const pool = await manager.getPool();
    pools[0].rawQuery.mockRejectedValue(authError());

    const pending = pool.query('SELECT 1');
    await new Promise((r) => setImmediate(r));
    await manager.closePool();
    release({ username: 'test_user', password: 'new-test-password' });

    await expect(pending).rejects.toThrow('password authentication failed');
    expect(pools).toHaveLength(1);
    expect(pools[0].end).toHaveBeenCalledTimes(1);
  });

  it('rethrows non-authentication errors without refreshing', async () => {
    const { manager, pools, fetchSecret } = setup();
    const pool = await manager.getPool();
    pools[0].rawQuery.mockRejectedValue(new Error('connection timeout'));

    await expect(pool.query('SELECT 1')).rejects.toThrow('connection timeout');
    expect(fetchSecret).not.toHaveBeenCalled();
    expect(mockLogger.warn).not.toHaveBeenCalled();
  });

  it('skips the refresh with one warning when no secret ARN is configured', async () => {
    delete process.env.DB_CREDENTIALS_SECRET_ARN;
    const { manager, pools, fetchSecret } = setup();
    const pool = await manager.getPool();
    pools[0].rawQuery.mockRejectedValue(authError());

    await expect(pool.query('SELECT 1')).rejects.toThrow('password authentication failed');
    await expect(pool.query('SELECT 1')).rejects.toThrow('password authentication failed');

    expect(fetchSecret).not.toHaveBeenCalled();
    expect(warnsWith('CREDENTIAL_REFRESH_SKIPPED')).toBe(1);
  });
});

describe('isAuthenticationError', () => {
  it('detects the Postgres invalid password code', () => {
    expect(isAuthenticationError(authError())).toBe(true);
  });

  it('ignores other errors', () => {
    expect(isAuthenticationError(new Error('connection refused'))).toBe(false);
    expect(isAuthenticationError('password authentication failed')).toBe(false);
  });
});
