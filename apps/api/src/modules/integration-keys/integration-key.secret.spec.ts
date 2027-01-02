import { hashIntegrationKey, newIntegrationKey } from './integration-key.secret';

describe('integration key secret', () => {
  it('makes a key that starts with its visible prefix and carries 32 random bytes', () => {
    const { key, prefix } = newIntegrationKey();
    expect(prefix).toMatch(/^kc_[A-Za-z0-9_-]{8}$/);
    expect(key.startsWith(`${prefix}_`)).toBe(true);
    expect(Buffer.from(key.slice(prefix.length + 1), 'base64url')).toHaveLength(32);
  });

  it('never makes the same key twice', () => {
    const keys = new Set(Array.from({ length: 50 }, () => newIntegrationKey().key));
    expect(keys.size).toBe(50);
  });

  it('hashes with SHA-256, the same key to the same hash', () => {
    const { key } = newIntegrationKey();
    expect(hashIntegrationKey(key)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashIntegrationKey(key)).toBe(hashIntegrationKey(key));
    expect(hashIntegrationKey(`${key}x`)).not.toBe(hashIntegrationKey(key));
  });
});
