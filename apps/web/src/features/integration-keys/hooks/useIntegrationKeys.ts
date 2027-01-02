import { toast } from 'sonner';
import { useApiMutation, useApiQuery, useQueryClient } from '@/lib/query';
import {
  createIntegrationKey,
  listIntegrationKeys,
  revokeIntegrationKey,
} from '../api/integration-keys.api';
import { integrationKeyKeys } from '../api/integration-keys.keys';
import type { IntegrationKey, IntegrationKeyCreated } from '../types';

export function useIntegrationKeys() {
  return useApiQuery({
    queryKey: integrationKeyKeys.list(),
    queryFn: ({ signal }) => listIntegrationKeys(signal),
    meta: { errorHandling: 'local' },
  });
}

/** Creating a key. The dialog shows the key once, then the list refreshes. */
export function useCreateIntegrationKey() {
  const queryClient = useQueryClient();
  return useApiMutation<IntegrationKeyCreated, string>({
    mutationFn: createIntegrationKey,
    meta: { errorHandling: 'local' },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: integrationKeyKeys.all }),
  });
}

export function useRevokeIntegrationKey() {
  const queryClient = useQueryClient();
  return useApiMutation<IntegrationKey, string>({
    mutationFn: revokeIntegrationKey,
    meta: { errorHandling: 'local' },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: integrationKeyKeys.all });
      toast.success('المفتاح اتلغى');
    },
  });
}
