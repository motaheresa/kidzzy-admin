// Query keys of the integration-keys feature, built in one place so a key is never retyped.
export const integrationKeyKeys = {
  all: ['integration-keys'] as const,
  list: () => [...integrationKeyKeys.all, 'list'] as const,
};
