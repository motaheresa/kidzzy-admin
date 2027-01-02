import type { IntegrationKey } from '@kidzzy/shared';
import type { IntegrationKeyRow } from './integration-key.repository';

/** openapi.yaml: IntegrationKey. Never the key or its hash. */
export function toIntegrationKey(row: IntegrationKeyRow): IntegrationKey {
  return {
    id: row.id,
    name: row.name,
    prefix: row.keyPrefix,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
  };
}
