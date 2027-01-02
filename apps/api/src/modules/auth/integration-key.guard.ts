import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ErrorCode } from '@kidzzy/shared';
import type { Request } from 'express';
import { AppException } from '../../common/errors/app.exception';
import { IntegrationKeyRepository } from '../integration-keys/integration-key.repository';
import { hashIntegrationKey } from '../integration-keys/integration-key.secret';
import { TenantContext } from '../tenancy/tenant-context';
import { Clock } from '../sessions/clock';
import { isIntegrationKeyRoute } from './access.decorators';

/** Intake requests a minute per integration key (SCRUM-90). */
export const INTEGRATION_RATE_LIMIT = 60;

/** A request authenticated by an integration key, attached by IntegrationKeyGuard. */
export interface IntegrationRequest extends Request {
  integration: { keyId: string; academyId: string; prefix: string };
}

const BEARER = /^Bearer ([A-Za-z0-9_-]{1,200})$/;

/**
 * Global guard, after JwtAuthGuard and before PermissionsGuard (SCRUM-90, ADR-0019). It only acts
 * on routes marked @IntegrationKey(): it reads `Authorization: Bearer <key>`, looks the key up by
 * its SHA-256, refuses a missing, malformed, unknown or revoked key with 401, and otherwise puts
 * the key's academy into TenantContext, with no user. From then on every scoped query of the
 * request is limited to that academy, exactly as for a signed-in user. The key is touched
 * (last_used_at) through the scoped client.
 *
 * Any other route ignores the header: it needs the JWT cookie, so a key reaches nothing else.
 */
@Injectable()
export class IntegrationKeyGuard implements CanActivate {
  constructor(
    private readonly keys: IntegrationKeyRepository,
    private readonly tenant: TenantContext,
    private readonly clock: Clock,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (!isIntegrationKeyRoute(context.getHandler(), context.getClass())) return true;

    const request = context.switchToHttp().getRequest<IntegrationRequest>();
    const match = BEARER.exec(request.headers.authorization ?? '');
    if (!match) throw unauthenticated();

    const key = await this.keys.findActiveByHash(hashIntegrationKey(match[1]));
    if (!key) throw unauthenticated();

    this.tenant.set(key.academyId);
    request.integration = { keyId: key.id, academyId: key.academyId, prefix: key.keyPrefix };
    await this.keys.touch(key.id, this.clock.now());
    return true;
  }
}

function unauthenticated(): AppException {
  return new AppException(
    ErrorCode.Unauthenticated,
    HttpStatus.UNAUTHORIZED,
    'A valid integration key is required',
  );
}
