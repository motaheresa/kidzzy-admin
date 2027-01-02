import { createHash, randomBytes } from 'node:crypto';

/**
 * A new integration key (SCRUM-90, ADR-0019): `kc_<prefix>_<secret>`, where the prefix is 8
 * random characters the admin recognises the key by, and the secret is 32 random bytes in
 * base64url. Only its SHA-256 is stored.
 */
export function newIntegrationKey(): { key: string; prefix: string } {
  const prefix = randomBytes(6).toString('base64url'); // 8 characters
  const key = `kc_${prefix}_${randomBytes(32).toString('base64url')}`;
  return { key, prefix: `kc_${prefix}` };
}

/**
 * The SHA-256 of a key, as stored and looked up. A fast hash is right here, unlike for passwords:
 * the key is 256 random bits, so nobody can guess it from a stolen hash, and a slow hash would
 * only slow down every request without protecting anything.
 */
export function hashIntegrationKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}
