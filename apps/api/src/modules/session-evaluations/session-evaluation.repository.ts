import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { SessionEvaluationBand } from '@kidzzy/shared';
import type { Prisma } from '../../generated/prisma/client';
import type { PageWindow } from '../../common/pagination/page';
import type { TenantTransactionalAdapter } from '../prisma/transaction';
import { TenantContext } from '../tenancy/tenant-context';
import { EARLY_RECORDING_GRACE_MS } from './session-evaluation.constants';

const SUMMARY_SELECT = {
  id: true,
  meetCode: true,
  recordedAt: true,
  score: true,
  band: true,
  linkedManually: true,
  session: {
    select: {
      id: true,
      scheduledAt: true,
      sessionNumber: true,
      group: { select: { id: true, name: true } },
    },
  },
  instructor: { select: { id: true, name: true } },
} as const satisfies Prisma.SessionEvaluationSelect;

const DETAIL_SELECT = {
  ...SUMMARY_SELECT,
  criteria: true,
  adminReport: true,
  instructorReport: true,
  recordingUrl: true,
  linkedAt: true,
  createdAt: true,
} as const satisfies Prisma.SessionEvaluationSelect;

export type SessionEvaluationSummaryRow = Prisma.SessionEvaluationGetPayload<{
  select: typeof SUMMARY_SELECT;
}>;
export type SessionEvaluationRow = Prisma.SessionEvaluationGetPayload<{
  select: typeof DETAIL_SELECT;
}>;

/** The Held session an evaluation links to, with what the link needs. */
export interface LinkTarget {
  id: string;
  instructorId: string;
  scheduledAt: Date;
  meetCode: string | null;
}

export interface SessionEvaluationFilter {
  instructorId?: string;
  groupId?: string;
  sessionId?: string;
  /** recordedAt in [start, end) */
  start?: Date;
  end?: Date;
  band?: SessionEvaluationBand;
  linked?: boolean;
}

/**
 * Session evaluations (SCRUM-90), and the Held sessions they are matched to. Queries go through
 * `txHost.tx`, limited to the academy in TenantContext: for the nightly task that is the academy
 * of its integration key, so it never sees or links another academy's sessions.
 */
@Injectable()
export class SessionEvaluationRepository {
  constructor(
    private readonly txHost: TransactionHost<TenantTransactionalAdapter>,
    private readonly tenant: TenantContext,
  ) {}

  /**
   * The newest Held session with this meet code whose scheduled start is not after the recording
   * plus EARLY_RECORDING_GRACE_MINUTES (30): the session the recording is of. The grace is there
   * because a recording often starts a few minutes before the scheduled time; without it, such a
   * recording would go to last week's session of the same code. Ties at the same start go to the
   * highest id, so the answer is always the same.
   */
  findMatchingSession(meetCode: string, recordedAt: Date): Promise<LinkTarget | null> {
    const latestStart = new Date(recordedAt.getTime() + EARLY_RECORDING_GRACE_MS);
    return this.txHost.tx.session.findFirst({
      where: { status: 'held', meetCode, scheduledAt: { lte: latestStart } },
      orderBy: [{ scheduledAt: 'desc' }, { id: 'desc' }],
      select: { id: true, instructorId: true, scheduledAt: true, meetCode: true },
    });
  }

  /** A session of this academy, with its status, for the admin's link. */
  findSession(id: string): Promise<(LinkTarget & { status: string }) | null> {
    return this.txHost.tx.session.findFirst({
      where: { id },
      select: { id: true, instructorId: true, scheduledAt: true, meetCode: true, status: true },
    });
  }

  findByRecording(meetCode: string, recordedAt: Date): Promise<SessionEvaluationRow | null> {
    return this.txHost.tx.sessionEvaluation.findFirst({
      where: { meetCode, recordedAt },
      select: DETAIL_SELECT,
    });
  }

  findById(id: string): Promise<SessionEvaluationRow | null> {
    return this.txHost.tx.sessionEvaluation.findFirst({ where: { id }, select: DETAIL_SELECT });
  }

  /**
   * Inserts the evaluation unless this recording is already stored (ON CONFLICT DO NOTHING on
   * (academy, meet code, recorded at)). True when this call inserted it. No exception on a
   * duplicate, so the transaction stays usable and a second delivery of the same night is a no-op.
   */
  async insert(input: {
    meetCode: string;
    recordedAt: Date;
    score: number;
    band: SessionEvaluationBand;
    criteria: Prisma.InputJsonValue;
    adminReport: string;
    instructorReport: string;
    recordingUrl: string | null;
    link: LinkTarget | null;
    at: Date;
  }): Promise<boolean> {
    const academyId = this.tenant.requireAcademyId();
    const { link, at, ...fields } = input;
    const result = await this.txHost.tx.sessionEvaluation.createMany({
      data: [
        {
          academyId,
          ...fields,
          ...(link ? linkData(academyId, link, at) : {}),
        },
      ],
      skipDuplicates: true,
    });
    return result.count === 1;
  }

  /**
   * A session got its meet code (Held, or a correction): it takes every evaluation of that code
   * recorded at or after its start minus EARLY_RECORDING_GRACE_MINUTES (30, the same grace as the
   * intake: a recording may begin before the scheduled time) that is unlinked, or linked
   * automatically to a session that started earlier. A group keeps its Meet link every week, so an evaluation that arrived before
   * today's session was marked Held went to last week's; it moves here now. A link the admin made
   * by hand never moves. Returns how many moved.
   */
  async linkToSession(session: LinkTarget, at: Date): Promise<number> {
    if (!session.meetCode) return 0;
    const academyId = this.tenant.requireAcademyId();
    const earliestRecording = new Date(session.scheduledAt.getTime() - EARLY_RECORDING_GRACE_MS);
    const result = await this.txHost.tx.sessionEvaluation.updateMany({
      where: {
        meetCode: session.meetCode,
        recordedAt: { gte: earliestRecording },
        OR: [
          { sessionId: null },
          { linkedManually: false, session: { scheduledAt: { lt: session.scheduledAt } } },
        ],
      },
      data: { ...linkData(academyId, session, at), linkedManually: false },
    });
    return result.count;
  }

  /** The session is no longer Held (undo): its evaluations become unlinked, manual links too. */
  async unlinkFromSession(sessionId: string): Promise<number> {
    const result = await this.txHost.tx.sessionEvaluation.updateMany({
      where: { sessionId },
      data: {
        sessionId: null,
        sessionAcademyId: null,
        instructorId: null,
        instructorAcademyId: null,
        linkedAt: null,
        linkedManually: false,
      },
    });
    return result.count;
  }

  /** The admin's link: to this session, and kept there whatever is marked Held later. */
  async linkManually(id: string, session: LinkTarget, at: Date): Promise<void> {
    const academyId = this.tenant.requireAcademyId();
    await this.txHost.tx.sessionEvaluation.update({
      where: { id_academyId: { id, academyId } },
      data: { ...linkData(academyId, session, at), linkedManually: true },
    });
  }

  async list(
    filter: SessionEvaluationFilter,
    window: PageWindow,
  ): Promise<{ rows: SessionEvaluationSummaryRow[]; total: number }> {
    const where: Prisma.SessionEvaluationWhereInput = {
      ...(filter.instructorId ? { instructorId: filter.instructorId } : {}),
      ...(filter.sessionId ? { sessionId: filter.sessionId } : {}),
      ...(filter.groupId ? { session: { groupId: filter.groupId } } : {}),
      ...(filter.band ? { band: filter.band } : {}),
      ...(filter.linked === true ? { sessionId: { not: null } } : {}),
      ...(filter.linked === false ? { sessionId: null } : {}),
      ...(filter.start || filter.end
        ? {
            recordedAt: {
              ...(filter.start ? { gte: filter.start } : {}),
              ...(filter.end ? { lt: filter.end } : {}),
            },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.txHost.tx.sessionEvaluation.findMany({
        where,
        select: SUMMARY_SELECT,
        orderBy: [{ recordedAt: 'desc' }, { id: 'asc' }],
        skip: window.skip,
        take: window.take,
      }),
      this.txHost.tx.sessionEvaluation.count({ where }),
    ]);
    return { rows, total };
  }
}

/** The link columns: the session and its own instructor, each with its academy mirror. */
function linkData(academyId: string, session: LinkTarget, at: Date) {
  return {
    sessionId: session.id,
    sessionAcademyId: academyId,
    instructorId: session.instructorId,
    instructorAcademyId: academyId,
    linkedAt: at,
  };
}
