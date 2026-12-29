/**
 * Cryptography Configuration Constants
 * Signing key rules and HMAC settings used for webhook signature validation
 */

export const CRYPTO_CONFIG = {
  MIN_SIGNING_KEY_LENGTH: 32,
  RECOMMENDED_SIGNING_KEY_LENGTH: 64,
  MIN_UNIQUE_CHARS_32: 8,
  MIN_UNIQUE_CHARS_64: 16,
  SHA256_HEX_LENGTH: 64,
  SHA256_BYTE_LENGTH: 32,
  HMAC_ALGORITHM: 'sha256' as const,
  FORBIDDEN_KEY_VALUES: [
    'secret',
    'password',
    'test',
    'key',
    'changeme',
    'admin',
    'default',
    'example',
    'demo',
    '123456',
    'pass',
    'root',
    'testkey',
    'samplekey',
    'mykey',
    'supersecret',
  ],
} as const;
