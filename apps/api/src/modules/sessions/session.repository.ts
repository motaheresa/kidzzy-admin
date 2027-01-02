import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import type { SessionStatus } from '@kidzzy/shared';
import type { PageWindow } from '../../common/pagination/page';
import { Prisma } from '../../generated/prisma/client';
import type { TenantTransactionalAdapter } from '../prisma/transaction';
import { TenantContext } from '../tenancy/tenant-context';
import { stringToDate } from './dates';
import type { PlannedSession, SlotRule } from './occurrences';

/**
 * What GET /sessions can filter by. visibleToInstructorId keeps a session when that person is
 * the group's current instructor OR the instructor on the session.
 */
export interface SessionListFilter {
  from?: Date;
  to?: Date;
  groupId?: string;
  visibleToInstructorId?: string;
  status?: SessionStatus;
  isMakeup?: boolean;
}

export const SESSION_SELECT = {
  id: true,
  instructorId: true,
  instructor: { select: { name: true } },
  scheduledAt: true,
  durationMin: true,
  status: true,
  sessionNumber: true,
  isMakeup: true,
  compensatesSessionId: true,
  cancelReason: true,
  topic: true,
  actualStartedAt: true,
  actualEndedAt: true,
  meetCode: true,
  group: { select: { id: true, name: true, instructorId: true } },
} as const satisfies Prisma.SessionSelect;

export type SessionRow = Prisma.SessionGetPayload<{ select: typeof SESSION_SELECT }>;

/** An active group with its active slots: what generation needs. */
export interface GroupToGenerate {
  id: string;
  instructorId: string;
  /** Academy-local YYYY-MM-DD */
  startDate: string;
  slots: SlotRule[];
}

/**
 * Reads and writes sessions (US-11). Queries go through `txHost.tx` (the open transaction or
 * `prisma.db`), limited to the academy in TenantContext.
 */
@Injectable()
export class SessionRepository {
  constructor(
    private readonly txHost: TransactionHost<TenantTransactionalAdapter>,
    private readonly tenant: TenantContext,
  ) {}

  /**
   * The ACTIVE groups (one, or all of the academy) with their slots. An inactive group never
   * generates (AC). A read of the group aggregate for generation, like findGroupRefs.
   */
  async findGroupsToGenerate(groupId?: string): Promise<GroupToGenerate[]> {
    const groups = await this.txHost.tx.group.findMany({
      where: { isActive: true, ...(groupId ? { id: groupId } : {}) },
      select: {
        id: true,
        instructorId: true,
        startDate: true,
        slots: {
          // A retired slot is history: it no longer generates (US-10).
          where: { retiredAt: null },
          select: { id: true, weekday: true, startTime: true, durationMin: true },
        },
      },
      orderBy: { id: 'asc' },
    });
    return groups.map((group) => ({
      id: group.id,
      instructorId: group.instructorId,
      startDate: group.startDate.toISOString().slice(0, 10),
      slots: group.slots.map((slot) => ({
        id: slot.id,
        weekday: slot.weekday,
        startTime: slot.startTime.toISOString().slice(11, 16),
        durationMin: slot.durationMin,
      })),
    }));
  }

  /**
   * Deletes the GENERATED sessions that are still ahead and still Scheduled, of the given slots
   * (or of every slot of a group). Held and Cancelled sessions, past sessions and make-ups
   * (no slot) are never touched (AC of US-10). Returns how many were deleted.
   */
  async deleteFutureScheduled(
    scope: { slotIds: readonly string[] } | { groupId: string },
    now: Date,
  ): Promise<number> {
    // Generated sessions have a slot; a make-up (null slot) is added by hand and stays.
    const target =
      'slotIds' in scope
        ? { slotId: { in: [...scope.slotIds] } }
        : { groupId: scope.groupId, slotId: { not: null } };
    const { count } = await this.txHost.tx.session.deleteMany({
      where: { ...target, status: 'scheduled', scheduledAt: { gt: now } },
    });
    return count;
  }

  /** Which of these slots still have sessions (so they can only be retired, not deleted). */
  async findSlotsInUse(slotIds: readonly string[]): Promise<string[]> {
    if (slotIds.length === 0) return [];
    const rows = await this.txHost.tx.session.findMany({
      where: { slotId: { in: [...slotIds] } },
      select: { slotId: true },
      distinct: ['slotId'],
    });
    return rows.flatMap((row) => (row.slotId ? [row.slotId] : []));
  }

  /**
   * A new instructor for the sessions still ahead and Scheduled. Sessions that were held or
   * cancelled keep the instructor they had (the history is right), and so do past ones.
   */
  async reassignFutureScheduled(groupId: string, instructorId: string, now: Date): Promise<number> {
    const { count } = await this.txHost.tx.session.updateMany({
      where: { groupId, status: 'scheduled', scheduledAt: { gt: now } },
      data: { instructorId },
    });
    return count;
  }

  /**
   * Inserts the planned Scheduled sessions of a group, skipping the ones that already exist:
   * createMany with skipDuplicates is INSERT ... ON CONFLICT DO NOTHING against the unique index
   * (slot_id, occurrence_date). So running twice, or two runs at once, never duplicates a day,
   * and a session that was rescheduled (same occurrence_date, new time) is not generated again.
   * Returns how many were really created.
   */
  async createPlanned(
    group: { id: string; instructorId: string },
    planned: readonly PlannedSession[],
  ): Promise<number> {
    if (planned.length === 0) return 0;
    const academyId = this.tenant.requireAcademyId();
    const { count } = await this.txHost.tx.session.createMany({
      data: planned.map((session) => ({
        academyId,
        groupId: group.id,
        instructorId: group.instructorId, // copied: a later change of instructor keeps history
        slotId: session.slotId,
        slotAcademyId: academyId,
        occurrenceDate: stringToDate(session.occurrenceDate),
        scheduledAt: session.scheduledAt,
        durationMin: session.durationMin,
      })),
      skipDuplicates: true,
    });
    return count;
  }

  /** The group's current instructor and whether it is active, or null when this academy has no such group. */
  async findGroup(groupId: string): Promise<{ instructorId: string; isActive: boolean } | null> {
    return this.txHost.tx.group.findUnique({
      where: { id: groupId },
      select: { instructorId: true, isActive: true },
    });
  }

  /** Whether a make-up already points at this session (BR-04: one make-up per cancelled session). */
  async hasMakeup(sessionId: string): Promise<boolean> {
    const found = await this.txHost.tx.session.findFirst({
      where: { compensatesSessionId: sessionId },
      select: { id: true },
    });
    return found !== null;
  }

  /**
   * Adds a session by hand (US-16): no slot, no occurrence date, Scheduled, no number. It is
   * stored with is_makeup = true, which the schema ties to "no slot"; compensates_session_id
   * tells a make-up (set) from an extra session (null). Returns null when the partial unique
   * index sessions_one_makeup_key refused it (a make-up for that session already exists).
   * Call it with the group locked.
   */
  async createManual(input: {
    groupId: string;
    instructorId: string;
    scheduledAt: Date;
    durationMin: number;
    compensatesSessionId: string | null;
  }): Promise<string | null> {
    const academyId = this.tenant.requireAcademyId();
    try {
      const created = await this.txHost.tx.session.create({
        data: {
          academyId,
          groupId: input.groupId,
          instructorId: input.instructorId,
          scheduledAt: input.scheduledAt,
          durationMin: input.durationMin,
          isMakeup: true,
          ...(input.compensatesSessionId
            ? { compensatesSessionId: input.compensatesSessionId, compensatesAcademyId: academyId }
            : {}),
        },
        select: { id: true },
      });
      return created.id;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return null;
      }
      throw error;
    }
  }

  /** True when this instructor is on at least one session of the group (they taught or will teach it). */
  async instructorHasSession(groupId: string, instructorId: string): Promise<boolean> {
    const found = await this.txHost.tx.session.findFirst({
      where: { groupId, instructorId },
      select: { id: true },
    });
    return found !== null;
  }

  /**
   * One page of sessions, earliest first. `from` is inclusive and `to` exclusive.
   * visibleToInstructorId keeps a row when they currently teach the group or they are the
   * instructor on that session, so a past session stays visible to whoever taught it.
   */
  async list(
    filter: SessionListFilter,
    window: PageWindow,
  ): Promise<{ rows: SessionRow[]; total: number }> {
    const where = this.where(filter);
    const [rows, total] = await Promise.all([
      this.txHost.tx.session.findMany({
        where,
        select: SESSION_SELECT,
        orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
        skip: window.skip,
        take: window.take,
      }),
      this.txHost.tx.session.count({ where }),
    ]);
    return { rows, total };
  }

  /**
   * The Held sessions of a group, earliest first, with from inclusive and to exclusive (the
   * attendance grid). onlyInstructorId keeps the sessions that person is the instructor on.
   */
  listHeldForGroup(
    groupId: string,
    range: { from?: Date; to?: Date },
    onlyInstructorId?: string,
  ): Promise<SessionRow[]> {
    return this.txHost.tx.session.findMany({
      where: {
        groupId,
        status: 'held',
        ...(range.from || range.to
          ? {
              scheduledAt: {
                ...(range.from ? { gte: range.from } : {}),
                ...(range.to ? { lt: range.to } : {}),
              },
            }
          : {}),
        ...(onlyInstructorId ? { instructorId: onlyInstructorId } : {}),
      },
      select: SESSION_SELECT,
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
    });
  }

  /** One session, or null when this academy has none with that id. */
  async findById(id: string): Promise<SessionRow | null> {
    return this.txHost.tx.session.findUnique({ where: { id }, select: SESSION_SELECT });
  }

  /**
   * Locks the group row until this transaction commits, so two Held marks of the same group
   * run one after the other. The order check and the next number then see the earlier write.
   * Raw SQL is not tenant-scoped, so academy_id is filtered here. Same shape as GroupRepository.lock.
   */
  async lockGroup(groupId: string): Promise<void> {
    await this.txHost.tx.$queryRaw`
      SELECT id FROM groups
      WHERE id = ${groupId}::uuid AND academy_id = ${this.tenant.requireAcademyId()}::uuid
      FOR UPDATE`;
  }

  /**
   * Sessions of this group that are still Scheduled and strictly earlier than `scheduledAt`.
   * An equal time does not count, so two sessions at the same instant do not block each other.
   */
  async countEarlierScheduled(groupId: string, scheduledAt: Date): Promise<number> {
    return this.txHost.tx.session.count({
      where: { groupId, status: 'scheduled', scheduledAt: { lt: scheduledAt } },
    });
  }

  /** Held sessions of this group whose time is strictly later. Equal times do not count. */
  async countLaterHeld(groupId: string, scheduledAt: Date): Promise<number> {
    return this.txHost.tx.session.count({
      where: { groupId, status: 'held', scheduledAt: { gt: scheduledAt } },
    });
  }

  /** The next number for the group: one more than the highest Held number, or 1 when none. */
  async nextSessionNumber(groupId: string): Promise<number> {
    const aggregate = await this.txHost.tx.session.aggregate({
      where: { groupId },
      _max: { sessionNumber: true },
    });
    return (aggregate._max.sessionNumber ?? 0) + 1;
  }

  /**
   * Marks the session Held with its number and who changed the status. Does not renumber any
   * other row. The academy mirror equals this academy, matching the check constraint.
   */
  async markHeld(
    id: string,
    sessionNumber: number,
    topic: string,
    actual: { startedAt: Date; endedAt: Date },
    meetCode: string | null,
    changedById: string,
    changedAt: Date,
  ): Promise<void> {
    await this.txHost.tx.session.update({
      where: { id },
      data: {
        status: 'held',
        sessionNumber,
        topic,
        meetCode,
        actualStartedAt: actual.startedAt,
        actualEndedAt: actual.endedAt,
        statusChangedById: changedById,
        statusChangedByAcademyId: this.tenant.requireAcademyId(),
        statusChangedAt: changedAt,
      },
    });
  }

  /**
   * Takes a Held session back to Scheduled (US-17): no number, and who changed the status. The
   * number is freed in this same UPDATE, because a check ties a number to the Held status. The
   * topic, the actual start and end and the Meet code go too: they described a session the system
   * now treats as not held.
   */
  async markScheduled(id: string, changedById: string, changedAt: Date): Promise<void> {
    await this.txHost.tx.session.update({
      where: { id },
      data: {
        status: 'scheduled',
        sessionNumber: null,
        topic: null,
        actualStartedAt: null,
        actualEndedAt: null,
        meetCode: null,
        statusChangedById: changedById,
        statusChangedByAcademyId: this.tenant.requireAcademyId(),
        statusChangedAt: changedAt,
      },
    });
  }

  /**
   * After a Held session left its group, every later number goes down by one (BR-13). One row at
   * a time, lowest first: the unique (group_id, session_number) is checked at every row, so the
   * lowest takes the number the undone session freed, the next takes the one just freed, and so
   * on. Returns how many were renumbered. Call it after markScheduled, with the group locked.
   */
  async renumberAfter(groupId: string, number: number): Promise<number> {
    const later = await this.txHost.tx.session.findMany({
      where: { groupId, sessionNumber: { gt: number } },
      orderBy: { sessionNumber: 'asc' },
      select: { id: true, sessionNumber: true },
    });
    for (const row of later) {
      await this.txHost.tx.session.update({
        where: { id: row.id },
        data: { sessionNumber: (row.sessionNumber ?? 0) - 1 },
      });
    }
    return later.length;
  }

  /**
   * Marks the session Cancelled with its reason and who changed the status. A Cancelled session
   * keeps a null number. The academy mirror equals this academy, matching the check constraint.
   */
  async markCancelled(
    id: string,
    reason: string,
    changedById: string,
    changedAt: Date,
  ): Promise<void> {
    await this.txHost.tx.session.update({
      where: { id },
      data: {
        status: 'cancelled',
        cancelReason: reason,
        statusChangedById: changedById,
        statusChangedByAcademyId: this.tenant.requireAcademyId(),
        statusChangedAt: changedAt,
      },
    });
  }

  /** Moves a session to another instant. Only scheduled_at changes; the status columns do not. */
  async setScheduledAt(id: string, scheduledAt: Date): Promise<void> {
    await this.txHost.tx.session.update({ where: { id }, data: { scheduledAt } });
  }

  /** Corrects what was taught in a Held session (SCRUM-79). The caller has checked the status. */
  async setTopic(id: string, topic: string): Promise<void> {
    await this.txHost.tx.session.update({ where: { id }, data: { topic } });
  }

  /** Sets or corrects the Meet code of a Held session (SCRUM-90). The caller checked the status. */
  async setMeetCode(id: string, meetCode: string): Promise<void> {
    await this.txHost.tx.session.update({ where: { id }, data: { meetCode } });
  }

  /** Corrects when a Held session really started and ended (SCRUM-80). The caller checked the status. */
  async setActualTimes(id: string, actual: { startedAt: Date; endedAt: Date }): Promise<void> {
    await this.txHost.tx.session.update({
      where: { id },
      data: { actualStartedAt: actual.startedAt, actualEndedAt: actual.endedAt },
    });
  }

  private where(filter: SessionListFilter): Prisma.SessionWhereInput {
    return {
      ...(filter.from || filter.to
        ? {
            scheduledAt: {
              ...(filter.from ? { gte: filter.from } : {}),
              ...(filter.to ? { lt: filter.to } : {}),
            },
          }
        : {}),
      ...(filter.groupId ? { groupId: filter.groupId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.isMakeup !== undefined ? { isMakeup: filter.isMakeup } : {}),
      ...(filter.visibleToInstructorId
        ? {
            OR: [
              { instructorId: filter.visibleToInstructorId },
              { group: { instructorId: filter.visibleToInstructorId } },
            ],
          }
        : {}),
    };
  }
}
