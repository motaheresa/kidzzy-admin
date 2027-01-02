import { HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import {
  ErrorCode,
  type Page,
  type SessionEvaluation,
  type SessionEvaluationSummary,
} from '@kidzzy/shared';
import { DateTime } from 'luxon';
import { AppException } from '../../common/errors/app.exception';
import { pageWindow, toPage } from '../../common/pagination/page';
import { AcademyRepository } from '../academies/academy.repository';
import { AuditService } from '../audit/audit.service';
import { AccessContext } from '../auth/access-context';
import { Clock } from '../sessions/clock';
import { occurrenceInstant } from '../sessions/occurrences';
import { SessionHeldHooks, type SessionHeldHook } from '../sessions/session-held-hooks';
import type { SessionRow } from '../sessions/session.repository';
import type { ListSessionEvaluationsQueryDto } from './dto/list-session-evaluations.query';
import type { SessionEvaluationIntakeDto } from './dto/session-evaluation-intake.dto';
import { toSessionEvaluation, toSessionEvaluationSummary } from './session-evaluation.mapper';
import { SessionEvaluationRepository } from './session-evaluation.repository';

/**
 * Session evaluations from the nightly task (SCRUM-90, ADR-0019). The task sends one per recorded
 * meeting; it is linked to the newest Held session with that meet code whose scheduled start is
 * not after the recording plus a 30-minute grace (EARLY_RECORDING_GRACE_MINUTES: a recording often
 * starts a little early), and to that session's own instructor (not the group's current one). Nothing is
 * shown to an instructor and nobody is notified here: delivery is SCRUM-91.
 *
 * It registers in SessionHeldHooks, so marking a session Held (or giving it a meet code) and
 * undoing a Held session relink the evaluations in that same transaction.
 */
@Injectable()
export class SessionEvaluationsService implements SessionHeldHook, OnModuleInit {
  constructor(
    private readonly evaluations: SessionEvaluationRepository,
    private readonly hooks: SessionHeldHooks,
    private readonly academies: AcademyRepository,
    private readonly audit: AuditService,
    private readonly access: AccessContext,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.hooks.register(this);
  }

  /**
   * The intake: one evaluation of one recording. The same meet code and recorded-at again returns
   * the stored row unchanged (`created: false`), so the task can safely send a night twice.
   */
  @Transactional()
  async receive(
    dto: SessionEvaluationIntakeDto,
  ): Promise<{ evaluation: SessionEvaluation; created: boolean }> {
    const recordedAt = new Date(dto.recordedAt);
    const link = await this.evaluations.findMatchingSession(dto.meetCode, recordedAt);
    const created = await this.evaluations.insert({
      meetCode: dto.meetCode,
      recordedAt,
      score: dto.score,
      band: dto.band,
      criteria: dto.criteria.map((c) => ({ name: c.name, weight: c.weight, score: c.score })),
      adminReport: dto.adminReport,
      instructorReport: dto.instructorReport,
      recordingUrl: dto.recordingUrl ?? null,
      link,
      at: this.clock.now(),
    });
    const row = await this.evaluations.findByRecording(dto.meetCode, recordedAt);
    if (!row) throw new Error('The evaluation was neither inserted nor found');
    return { evaluation: toSessionEvaluation(row), created };
  }

  async list(query: ListSessionEvaluationsQueryDto): Promise<Page<SessionEvaluationSummary>> {
    this.ensureAnyScope();
    const zone = query.from || query.to ? await this.academies.findTimezone() : undefined;
    const { rows, total } = await this.evaluations.list(
      {
        instructorId: query.instructorId,
        groupId: query.groupId,
        sessionId: query.sessionId,
        band: query.band,
        linked: query.linked,
        start: query.from && zone ? occurrenceInstant(query.from, '00:00', zone) : undefined,
        end: query.to && zone ? occurrenceInstant(nextDay(query.to), '00:00', zone) : undefined,
      },
      pageWindow(query),
    );
    return toPage(rows.map(toSessionEvaluationSummary), query, total);
  }

  async get(id: string): Promise<SessionEvaluation> {
    this.ensureAnyScope();
    return toSessionEvaluation(await this.find(id));
  }

  /**
   * The admin links (or relinks) an evaluation to a Held session by hand. A later Held session
   * with the same code never moves it. Audited with the session before and after.
   */
  @Transactional()
  async link(id: string, sessionId: string): Promise<SessionEvaluation> {
    const current = await this.find(id);
    const session = await this.evaluations.findSession(sessionId);
    if (!session) {
      throw new AppException(ErrorCode.NotFound, HttpStatus.NOT_FOUND, 'No such session');
    }
    if (session.status !== 'held') {
      throw new AppException(
        ErrorCode.SessionNotHeld,
        HttpStatus.CONFLICT,
        'An evaluation is linked to a Held session',
      );
    }
    await this.evaluations.linkManually(id, session, this.clock.now());
    await this.audit.record({
      action: 'session_evaluation.linked',
      entityType: 'session_evaluations',
      entityId: id,
      before: {
        sessionId: current.session?.id ?? null,
        instructorId: current.instructor?.id ?? null,
      },
      after: { sessionId: session.id, instructorId: session.instructorId },
    });
    return toSessionEvaluation(await this.find(id));
  }

  /** SessionHeldHook: the session has a meet code now (Held, or a correction). */
  async onMeetCode(session: SessionRow): Promise<void> {
    await this.evaluations.linkToSession(
      {
        id: session.id,
        instructorId: session.instructorId,
        scheduledAt: session.scheduledAt,
        meetCode: session.meetCode,
      },
      this.clock.now(),
    );
  }

  /** SessionHeldHook: the session goes back to Scheduled; its evaluations become unlinked. */
  async onUndone(session: SessionRow): Promise<void> {
    await this.evaluations.unlinkFromSession(session.id);
  }

  private async find(id: string) {
    const row = await this.evaluations.findById(id); // null for another academy's → 404
    if (!row) throw new AppException(ErrorCode.NotFound, HttpStatus.NOT_FOUND);
    return row;
  }

  /** Every read needs scope any in this story: an instructor's own copies come with SCRUM-91. */
  private ensureAnyScope(): void {
    if (this.access.scopeFor('session_evaluations.read') !== 'any') {
      throw new AppException(ErrorCode.Forbidden, HttpStatus.FORBIDDEN, 'Not allowed');
    }
  }
}

function nextDay(date: string): string {
  return DateTime.fromISO(date).plus({ days: 1 }).toISODate() ?? date;
}
