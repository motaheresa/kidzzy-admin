import type { ExecutionContext } from '@nestjs/common';
import { IntegrationKey, RequirePermission } from './access.decorators';
import { IntegrationKeyGuard } from './integration-key.guard';
import type { IntegrationKeyRepository } from '../integration-keys/integration-key.repository';
import { hashIntegrationKey } from '../integration-keys/integration-key.secret';
import type { TenantContext } from '../tenancy/tenant-context';

class Routes {
  @IntegrationKey() intake() {}
  @RequirePermission('groups.read') groups() {}
}

const KEY = 'kc_abcdefgh_secret-part';
const NOW = new Date('2027-01-02T03:00:00.000Z');

function setup(found: { id: string; academyId: string; keyPrefix: string } | null) {
  const keys = {
    findActiveByHash: jest.fn().mockResolvedValue(found),
    touch: jest.fn().mockResolvedValue(undefined),
  };
  const tenant = { set: jest.fn() };
  const guard = new IntegrationKeyGuard(
    keys as unknown as IntegrationKeyRepository,
    tenant as unknown as TenantContext,
    { now: () => NOW },
  );
  return { guard, keys, tenant };
}

function contextFor(method: 'intake' | 'groups', authorization?: string) {
  const request: Record<string, unknown> = { headers: authorization ? { authorization } : {} };
  const context = {
    getHandler: () => (Routes.prototype as unknown as Record<string, () => void>)[method],
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

const statusOf = async (run: () => Promise<boolean>) => {
  try {
    return (await run()) ? 'allowed' : 'refused';
  } catch (error) {
    return (error as { getStatus?: () => number }).getStatus?.() ?? 'threw';
  }
};

describe('IntegrationKeyGuard', () => {
  it('ignores every route that is not @IntegrationKey(), whatever the header says', async () => {
    const { guard, keys } = setup(null);
    const { context } = contextFor('groups', `Bearer ${KEY}`);
    expect(await statusOf(() => guard.canActivate(context))).toBe('allowed');
    expect(keys.findActiveByHash).not.toHaveBeenCalled();
  });

  it.each([undefined, 'Basic abc', 'Bearer ', `bearer ${KEY}`, `Bearer ${KEY} extra`])(
    'refuses the header %j with 401',
    async (header) => {
      const { guard } = setup({ id: 'k1', academyId: 'a1', keyPrefix: 'kc_abcdefgh' });
      expect(await statusOf(() => guard.canActivate(contextFor('intake', header).context))).toBe(
        401,
      );
    },
  );

  it('refuses an unknown or revoked key (not found by its hash) with 401', async () => {
    const { guard, tenant } = setup(null);
    const { context } = contextFor('intake', `Bearer ${KEY}`);
    expect(await statusOf(() => guard.canActivate(context))).toBe(401);
    expect(tenant.set).not.toHaveBeenCalled();
  });

  it('looks the key up by its SHA-256, sets its academy with no user, and touches it', async () => {
    const { guard, keys, tenant } = setup({ id: 'k1', academyId: 'a1', keyPrefix: 'kc_abcdefgh' });
    const { context, request } = contextFor('intake', `Bearer ${KEY}`);
    expect(await statusOf(() => guard.canActivate(context))).toBe('allowed');
    expect(keys.findActiveByHash).toHaveBeenCalledWith(hashIntegrationKey(KEY));
    expect(tenant.set).toHaveBeenCalledWith('a1');
    expect(request.integration).toEqual({ keyId: 'k1', academyId: 'a1', prefix: 'kc_abcdefgh' });
    expect(keys.touch).toHaveBeenCalledWith('k1', NOW);
  });
});
