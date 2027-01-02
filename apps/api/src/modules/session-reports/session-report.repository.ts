import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { TenantTransactionalAdapter } from '../prisma/transaction';
import { TenantContext } from '../tenancy/tenant-context';
/**
 * The kinds still written. The database enum also has 'unmarked', kept for the rows written
 * before SCRUM-88 removed that report.
 */
export type SessionReportKind = 'held' | 'cancelled';

/**
 * Records which report was sent for a session (SCRUM-43), so none is sent twice.
 * Queries go through `txHost.tx`, limited to the academy in TenantContext.
 */
@Injectable()
export class SessionReportRepository {
  constructor(
    private readonly txHost: TransactionHost<TenantTransactionalAdapter>,
    private readonly tenant: TenantContext,
  ) {}

  /**
   * Claims this report. ON CONFLICT DO NOTHING (skipDuplicates): false when it was already sent
   * (a second tick, or an undo and another Held), so the caller skips notify instead of throwing.
   */
  async claim(input: {
    sessionId: string;
    kind: SessionReportKind;
    sentAt: Date;
  }): Promise<boolean> {
    const result = await this.txHost.tx.sessionReport.createMany({
      data: [
        {
          id: randomUUID(),
          academyId: this.tenant.requireAcademyId(),
          sessionId: input.sessionId,
          kind: input.kind,
          sentAt: input.sentAt,
        },
      ],
      skipDuplicates: true,
    });
    return result.count === 1;
  }
}
