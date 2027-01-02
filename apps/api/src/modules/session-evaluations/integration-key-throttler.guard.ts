import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { IntegrationRequest } from '../auth/integration-key.guard';

/**
 * ThrottlerGuard counted per integration key (SCRUM-90), not per IP: the nightly task is one
 * caller, and a leaked key is limited whatever address it is used from. Route guards run after the
 * global IntegrationKeyGuard, so request.integration is set.
 */
@Injectable()
export class IntegrationKeyThrottlerGuard extends ThrottlerGuard {
  protected getTracker(request: Record<string, unknown>): Promise<string> {
    const integration = (request as Partial<IntegrationRequest>).integration;
    return Promise.resolve(integration ? `key:${integration.keyId}` : String(request.ip));
  }
}
