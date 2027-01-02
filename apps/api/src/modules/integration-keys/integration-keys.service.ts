import { HttpStatus, Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { ErrorCode, type IntegrationKey, type IntegrationKeyCreated } from '@kidzzy/shared';
import { AppException } from '../../common/errors/app.exception';
import { AuditService } from '../audit/audit.service';
import { Clock } from '../sessions/clock';
import type { CreateIntegrationKeyDto } from './dto/create-integration-key.dto';
import { toIntegrationKey } from './integration-key.mapper';
import { IntegrationKeyRepository } from './integration-key.repository';
import { hashIntegrationKey, newIntegrationKey } from './integration-key.secret';

const ENTITY = 'integration_keys';

/**
 * Integration keys (SCRUM-90, ADR-0019): the admin creates one for the nightly evaluation task,
 * sees it once, and can revoke it. A revoked key is refused at once (401), since every request
 * looks it up. Nothing is deleted.
 */
@Injectable()
export class IntegrationKeysService {
  constructor(
    private readonly keys: IntegrationKeyRepository,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  async list(): Promise<IntegrationKey[]> {
    return (await this.keys.list()).map(toIntegrationKey);
  }

  /** The key is returned here, once; only its SHA-256 is stored, so nobody can show it again. */
  @Transactional()
  async create(dto: CreateIntegrationKeyDto): Promise<IntegrationKeyCreated> {
    const { key, prefix } = newIntegrationKey();
    const row = await this.keys.create({
      name: dto.name,
      keyPrefix: prefix,
      keyHash: hashIntegrationKey(key),
    });
    await this.audit.record({
      action: 'integration_key.created',
      entityType: ENTITY,
      entityId: row.id,
      after: { name: row.name, prefix: row.keyPrefix },
    });
    return { ...toIntegrationKey(row), key };
  }

  /** Idempotent: a revoked key stays revoked, with its first revoke time. */
  @Transactional()
  async revoke(id: string): Promise<IntegrationKey> {
    const current = await this.keys.findById(id); // null for another academy's key → 404
    if (!current) throw new AppException(ErrorCode.NotFound, HttpStatus.NOT_FOUND);
    if (current.revokedAt) return toIntegrationKey(current);
    const revoked = await this.keys.revoke(id, this.clock.now());
    await this.audit.record({
      action: 'integration_key.revoked',
      entityType: ENTITY,
      entityId: id,
      before: { name: current.name, prefix: current.keyPrefix },
    });
    return toIntegrationKey(revoked);
  }
}
