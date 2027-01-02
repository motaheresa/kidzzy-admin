import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { TenantTransactionalAdapter } from '../prisma/transaction';
import { TenantContext } from '../tenancy/tenant-context';

const KEY_SELECT = {
  id: true,
  name: true,
  keyPrefix: true,
  createdAt: true,
  lastUsedAt: true,
  revokedAt: true,
} as const satisfies Prisma.IntegrationKeySelect;

export type IntegrationKeyRow = Prisma.IntegrationKeyGetPayload<{ select: typeof KEY_SELECT }>;

/**
 * The academy's integration keys (SCRUM-90). Queries go through `txHost.tx`, limited to the
 * academy in TenantContext, except findActiveByHash.
 */
@Injectable()
export class IntegrationKeyRepository {
  constructor(
    private readonly txHost: TransactionHost<TenantTransactionalAdapter>,
    private readonly prisma: PrismaService,
    private readonly tenant: TenantContext,
  ) {}

  /**
   * KEY LOOKUP, UNSCOPED ON PURPOSE: a request with an integration key has no user and no cookie,
   * so no academy is known until the key is found. The key's own academy then becomes the tenant
   * for the rest of the request (IntegrationKeyGuard); every other method here is scoped.
   */
  findActiveByHash(
    keyHash: string,
  ): Promise<{ id: string; academyId: string; keyPrefix: string } | null> {
    return this.prisma.unscoped.integrationKey.findFirst({
      where: { keyHash, revokedAt: null },
      select: { id: true, academyId: true, keyPrefix: true },
    });
  }

  async touch(id: string, at: Date): Promise<void> {
    await this.txHost.tx.integrationKey.update({ where: { id }, data: { lastUsedAt: at } });
  }

  list(): Promise<IntegrationKeyRow[]> {
    return this.txHost.tx.integrationKey.findMany({
      select: KEY_SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    });
  }

  findById(id: string): Promise<IntegrationKeyRow | null> {
    return this.txHost.tx.integrationKey.findFirst({ where: { id }, select: KEY_SELECT });
  }

  create(input: { name: string; keyPrefix: string; keyHash: string }): Promise<IntegrationKeyRow> {
    return this.txHost.tx.integrationKey.create({
      data: { academyId: this.tenant.requireAcademyId(), ...input },
      select: KEY_SELECT,
    });
  }

  revoke(id: string, at: Date): Promise<IntegrationKeyRow> {
    return this.txHost.tx.integrationKey.update({
      where: { id_academyId: { id, academyId: this.tenant.requireAcademyId() } },
      data: { revokedAt: at },
      select: KEY_SELECT,
    });
  }
}
