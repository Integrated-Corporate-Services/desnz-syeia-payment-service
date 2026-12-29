import { Pool, PoolConfig } from 'pg';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { dbConfig, getDbSecretConfig } from '../config/config';
import getLogger from '../utils/loggerHelper';
import { getLogDomain } from '../utils/logDomain';

const logger = getLogger(module);

const FILE = 'dbPoolManager.ts';
const REFRESH_FAILURE_COOLDOWN_MS = 60 * 1000;
const REFRESH_UNCHANGED_COOLDOWN_MS = 5 * 1000;
const POSTGRES_INVALID_PASSWORD = '28P01';

interface DbCredentials {
  username: string;
  password: string;
  host?: string;
  port?: number;
  dbname?: string;
  engine?: string;
}

type RefreshOutcome = 'REFRESHED' | 'UNCHANGED' | 'SKIPPED' | 'FAILED';

const isLocal = (process.env.NODE_ENV || '').toLowerCase() === 'local';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function errorName(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error) {
    return String((error as { name: unknown }).name);
  }
  return 'Error';
}

function resolveSecretArn(): string | undefined {
  if (process.env.DB_CREDENTIALS_SECRET_ARN) return process.env.DB_CREDENTIALS_SECRET_ARN;
  if (process.env.DB_CREDENTIALS?.startsWith('arn:aws:secretsmanager:')) return process.env.DB_CREDENTIALS;
  return undefined;
}

export function isAuthenticationError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const pgError = error as Error & { code?: string };
  return (
    pgError.code === POSTGRES_INVALID_PASSWORD ||
    pgError.message?.toLowerCase().includes('password authentication failed')
  );
}

export class DatabasePoolManager {
  private currentPool: Pool | null = null;
  private currentCredentials: DbCredentials | null = null;
  private initInFlight: Promise<void> | null = null;
  private refreshInFlight: Promise<RefreshOutcome> | null = null;
  private nextRefreshAllowedAt = 0;
  private generation = 0;

  constructor(
    private readonly now: () => number = Date.now,
    private readonly createPool: (config: PoolConfig) => Pool = (config) => new Pool(config),
    private readonly fetchSecret: (secretArn: string) => Promise<DbCredentials> = fetchCredentialsFromSecretsManager,
    private readonly loadCredentials: () => Promise<DbCredentials> = getDbSecretConfig
  ) {}

  private buildSslConfig(): boolean | { require: boolean; rejectUnauthorized: boolean } {
    if (isLocal) return false;
    const sslMode = (process.env.PGSSLMODE || dbConfig.sslMode || '').toLowerCase();
    if (sslMode === 'disable') return false;
    return { require: true, rejectUnauthorized: false };
  }

  async getPool(): Promise<Pool> {
    if (!this.currentPool) {
      if (!this.initInFlight) {
        this.initInFlight = this.initializePool().finally(() => {
          this.initInFlight = null;
        });
      }
      await this.initInFlight;
    }
    if (!this.currentPool) {
      throw new Error('Failed to initialize database pool');
    }
    return this.currentPool;
  }

  private buildPool(credentials: DbCredentials): Pool {
    const pool = this.createPool(this.createPoolConfig(credentials));
    this.attachAutoRefresh(pool);
    pool.on('error', (err: Error & { code?: string }) => {
      if (isAuthenticationError(err)) {
        void this.handleAuthenticationError('poolError', err, pool);
        return;
      }
      logger.error(`[${getLogDomain()}][DATABASE][POOL_ERROR][${FILE}][poolError] idle client error - error=${err.message} code=${err.code ?? 'none'}`);
    });
    return pool;
  }

  private attachAutoRefresh(pool: Pool): void {
    const originalQuery = pool.query.bind(pool) as (...args: unknown[]) => Promise<unknown>;
    const originalConnect = pool.connect.bind(pool) as (...args: unknown[]) => Promise<unknown>;

    (pool as unknown as { query: unknown }).query = async (...args: unknown[]): Promise<unknown> => {
      try {
        return await originalQuery(...args);
      } catch (error) {
        if (!isAuthenticationError(error)) throw error;
        const outcome = await this.handleAuthenticationError('query', error, pool);
        if (outcome === 'REFRESHED' && this.currentPool && this.currentPool !== pool) {
          return (this.currentPool.query as unknown as (...a: unknown[]) => Promise<unknown>)(...args);
        }
        throw error;
      }
    };

    (pool as unknown as { connect: unknown }).connect = async (...args: unknown[]): Promise<unknown> => {
      try {
        return await originalConnect(...args);
      } catch (error) {
        if (!isAuthenticationError(error)) throw error;
        const outcome = await this.handleAuthenticationError('connect', error, pool);
        if (outcome === 'REFRESHED' && this.currentPool && this.currentPool !== pool) {
          return (this.currentPool.connect as unknown as (...a: unknown[]) => Promise<unknown>)(...args);
        }
        throw error;
      }
    };
  }

  private handleAuthenticationError(source: string, error: unknown, pool: Pool): Promise<RefreshOutcome> {
    if (this.currentPool && pool !== this.currentPool) return Promise.resolve('REFRESHED');
    if (this.refreshInFlight) return this.refreshInFlight;
    if (this.now() < this.nextRefreshAllowedAt) return Promise.resolve('SKIPPED');

    logger.warn(`[${getLogDomain()}][DATABASE][AUTHENTICATION_FAILED][${FILE}][${source}] database rejected the password; refreshing credentials from Secrets Manager - error=${errorMessage(error)}`);
    this.refreshInFlight = this.refreshCredentials().finally(() => {
      this.refreshInFlight = null;
    });
    return this.refreshInFlight;
  }

  private async initializePool(): Promise<void> {
    const start = this.now();
    const generation = this.generation;
    let credentials: DbCredentials;
    try {
      credentials = await this.loadCredentials();
    } catch (error) {
      logger.error(`[${getLogDomain()}][DATABASE][CREDENTIALS_LOAD_FAILED][${FILE}][initializePool] could not load database credentials - error=${errorMessage(error)}`);
      throw error;
    }
    if (generation !== this.generation) {
      throw new Error('Database pool was closed during initialisation');
    }
    this.currentCredentials = credentials;
    this.currentPool = this.buildPool(credentials);
    logger.info(`[SYSTEM][DATABASE][POOL_CREATED][${FILE}][initializePool] database connection pool created - maxConnections=${dbConfig.poolMax} durationMs=${this.now() - start}`);
  }

  private createPoolConfig(credentials: DbCredentials): PoolConfig {
    const dbHost = credentials.host || dbConfig.host;
    const dbPort = Number(credentials.port || dbConfig.port);
    const dbName = credentials.dbname || dbConfig.database;
    const appName = dbConfig.applicationName || 'payment-callback-service';

    if (!dbHost || !dbName) {
      throw new Error('Database host and name are required');
    }

    return {
      host: dbHost,
      port: dbPort,
      database: dbName,
      user: credentials.username,
      password: credentials.password,
      max: dbConfig.poolMax,
      idleTimeoutMillis: dbConfig.idleTimeoutMs,
      connectionTimeoutMillis: dbConfig.connectionTimeoutMs,
      query_timeout: dbConfig.queryTimeoutMs,
      ssl: this.buildSslConfig(),
      keepAlive: true,
      application_name: appName,
    };
  }

  async refreshCredentials(): Promise<RefreshOutcome> {
    const secretArn = resolveSecretArn();
    if (!secretArn) {
      logger.warn(`[${getLogDomain()}][DATABASE][CREDENTIAL_REFRESH_SKIPPED][${FILE}][refreshCredentials] no Secrets Manager ARN configured; restart the task to pick up a new password`);
      this.nextRefreshAllowedAt = this.now() + REFRESH_FAILURE_COOLDOWN_MS;
      return 'SKIPPED';
    }

    const start = this.now();
    const generation = this.generation;
    try {
      const newCredentials = await this.fetchSecret(secretArn);
      if (generation !== this.generation) return 'SKIPPED';
      const changed =
        this.currentCredentials?.username !== newCredentials.username ||
        this.currentCredentials?.password !== newCredentials.password;

      if (!changed) {
        this.nextRefreshAllowedAt = this.now() + REFRESH_UNCHANGED_COOLDOWN_MS;
        logger.warn(`[${getLogDomain()}][DATABASE][CREDENTIAL_REFRESH_UNCHANGED][${FILE}][refreshCredentials] Secrets Manager returned the same credentials; next attempt in ${REFRESH_UNCHANGED_COOLDOWN_MS}ms - durationMs=${this.now() - start}`);
        return 'UNCHANGED';
      }

      this.recreatePool(newCredentials);
      this.nextRefreshAllowedAt = 0;
      logger.info(`[${getLogDomain()}][DATABASE][CREDENTIAL_REFRESH_COMPLETED][${FILE}][refreshCredentials] database credentials refreshed and pool recreated - durationMs=${this.now() - start}`);
      return 'REFRESHED';
    } catch (error) {
      if (generation !== this.generation) return 'SKIPPED';
      this.nextRefreshAllowedAt = this.now() + REFRESH_FAILURE_COOLDOWN_MS;
      const accessDenied = errorName(error) === 'AccessDeniedException';
      logger.error(`[${getLogDomain()}][SECRETS_MANAGER][CREDENTIAL_REFRESH_FAILED][${FILE}][refreshCredentials] could not read database credentials from Secrets Manager; next attempt in ${REFRESH_FAILURE_COOLDOWN_MS}ms - errorType=${errorName(error)} error=${errorMessage(error)}${accessDenied ? ' action=grant secretsmanager:GetSecretValue on the DB secret to the ECS task role' : ''} durationMs=${this.now() - start}`);
      return 'FAILED';
    }
  }

  private recreatePool(newCredentials: DbCredentials): void {
    const oldPool = this.currentPool;
    this.currentCredentials = newCredentials;
    this.currentPool = this.buildPool(newCredentials);
    if (oldPool) {
      oldPool.end().catch((error: unknown) => {
        logger.warn(`[${getLogDomain()}][DATABASE][POOL_CLOSE_FAILED][${FILE}][recreatePool] could not close the old connection pool - error=${errorMessage(error)}`);
      });
    }
  }

  async closePool(): Promise<void> {
    this.generation += 1;
    this.initInFlight = null;
    if (this.currentPool) {
      const pool = this.currentPool;
      this.currentPool = null;
      await pool.end();
      logger.info(`[SYSTEM][DATABASE][POOL_CLOSED][${FILE}][closePool] database connection pool closed`);
    }
  }
}

async function fetchCredentialsFromSecretsManager(secretArn: string): Promise<DbCredentials> {
  const region = process.env.AWS_REGION || 'eu-west-2';
  const client = new SecretsManagerClient({ region });
  try {
    const response = await client.send(new GetSecretValueCommand({ SecretId: secretArn }));
    let secretString: string;
    if (response.SecretString) {
      secretString = response.SecretString;
    } else if (response.SecretBinary) {
      secretString = Buffer.from(response.SecretBinary).toString('utf-8');
    } else {
      throw new Error('Secret has neither SecretString nor SecretBinary');
    }
    const parsed = JSON.parse(secretString);
    if (!parsed.username || !parsed.password) {
      throw new Error('Secret must contain username and password fields');
    }
    return parsed;
  } finally {
    client.destroy();
  }
}

const poolManager = new DatabasePoolManager();

export default poolManager;
