import { http } from '@/lib/http';
import type { IntegrationKey, IntegrationKeyCreated } from '../types';

// The integration key endpoints (openapi.yaml, tag Integration keys). The hooks call them.

/** GET /integration-keys: never the key itself. */
export async function listIntegrationKeys(signal?: AbortSignal): Promise<IntegrationKey[]> {
  return (await http.get<{ data: IntegrationKey[] }>('/integration-keys', { signal })).data;
}

/** POST /integration-keys: the answer carries the key, this once. */
export function createIntegrationKey(name: string): Promise<IntegrationKeyCreated> {
  return http.post<IntegrationKeyCreated>('/integration-keys', { name });
}

/** POST /integration-keys/{id}/revoke */
export function revokeIntegrationKey(id: string): Promise<IntegrationKey> {
  return http.post<IntegrationKey>(`/integration-keys/${encodeURIComponent(id)}/revoke`);
}
