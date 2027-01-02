import { HttpStatus, Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import {
  ErrorCode,
  InstructorStatus,
  type Instructor,
  type InstructorDetail,
  type Page,
} from '@kidzzy/shared';
import { AppException } from '../../common/errors/app.exception';
import { pageWindow, toPage } from '../../common/pagination/page';
import { AuthService } from '../auth/auth.service';
import { PasswordService } from '../auth/password.service';
import { EMAIL_OR_PHONE, type CreateInstructorDto } from './dto/create-instructor.dto';
import type { ListInstructorsQueryDto } from './dto/list-instructors.query';
import type { UpdateInstructorDto } from './dto/update-instructor.dto';
import { toInstructor, toInstructorDetail } from './instructor.mapper';
import { InstructorRepository, type InstructorRow } from './instructor.repository';

/**
 * Instructor accounts (US-04): list, read, create, edit, and move between the statuses active,
 * waiting and inactive (SCRUM-89).
 * Accounts are never deleted, so an instructor's history stays.
 *
 * The instructors permissions exist only with scope `any` (packages/shared permissions.ts), so
 * whoever passes @RequirePermission sees every instructor: there is no `own` filter to apply.
 */
@Injectable()
export class InstructorsService {
  constructor(
    private readonly instructors: InstructorRepository,
    private readonly passwords: PasswordService,
    private readonly auth: AuthService,
  ) {}

  async list(query: ListInstructorsQueryDto): Promise<Page<Instructor>> {
    const { rows, total } = await this.instructors.list(
      { search: query.search || undefined, status: query.status },
      pageWindow(query),
    );
    return toPage(rows.map(toInstructor), query, total);
  }

  async get(id: string): Promise<InstructorDetail> {
    const instructor = await this.findOrThrow(id);
    return toInstructorDetail(instructor, await this.instructors.findGroupRefs(id));
  }

  /**
   * The password is hashed first, outside the transaction: argon2 is slow on purpose, and a
   * transaction should never stay open while it runs.
   */
  async create(dto: CreateInstructorDto): Promise<Instructor> {
    const passwordHash = await this.passwords.hash(dto.password);
    return toInstructor(await this.insert(dto, passwordHash));
  }

  /** The role lookup and the user with its role, in one transaction. */
  @Transactional()
  private insert(dto: CreateInstructorDto, passwordHash: string): Promise<InstructorRow> {
    return this.instructors.create({
      name: dto.name,
      email: dto.email ?? null,
      phone: dto.phone ?? null,
      passwordHash,
      onWaitingList: dto.status === InstructorStatus.Waiting,
    });
  }

  async update(id: string, dto: UpdateInstructorDto): Promise<Instructor> {
    const current = await this.findOrThrow(id);
    const email = dto.email === undefined ? current.email : dto.email;
    const phone = dto.phone === undefined ? current.phone : dto.phone;
    if (email === null && phone === null) {
      // The account needs something to log in with (the users check constraint says the same).
      throw new AppException(ErrorCode.ValidationFailed, HttpStatus.BAD_REQUEST, EMAIL_OR_PHONE, [
        { field: 'email', message: EMAIL_OR_PHONE },
        { field: 'phone', message: EMAIL_OR_PHONE },
      ]);
    }
    return toInstructor(await this.instructors.update(id, dto));
  }

  /**
   * AC: a deactivated instructor cannot log in (login only finds active users), and every
   * session ends: no refresh works, so the access token they hold stops within 15 minutes
   * (ADR-0013). Both writes in one transaction. Idempotent, from any status; a waiting
   * instructor's flag is cleared too, so inactive is stored one way (SCRUM-89).
   * An inactive instructor cannot be given a new group: GroupsService checks findAssignable.
   */
  @Transactional()
  async deactivate(id: string): Promise<Instructor> {
    await this.findOrThrow(id);
    const instructor = await this.instructors.setStatus(id, InstructorStatus.Inactive);
    await this.auth.revokeAllSessions(id);
    return toInstructor(instructor);
  }

  /**
   * POST /instructors/{id}/reset-password (US-02, ADR-0018): the admin sets the instructor's new
   * password, and the instructor signs in with it. Every session ends, so no device keeps working
   * with the old password beyond its access token (15 minutes, ADR-0013).
   * The hash is computed before the transaction (argon2 is slow on purpose).
   */
  async resetPassword(id: string, password: string): Promise<void> {
    await this.findOrThrow(id);
    const passwordHash = await this.passwords.hash(password);
    await this.replacePassword(id, passwordHash);
  }

  @Transactional()
  private async replacePassword(id: string, passwordHash: string): Promise<void> {
    await this.instructors.setPassword(id, passwordHash);
    await this.auth.revokeAllSessions(id);
  }

  /**
   * Waiting or inactive to active (SCRUM-89): the instructor signs in and works with their password.
   * Idempotent. No session is revoked: the account only gains access. A waiting instructor's
   * current token still says waitingList until its next refresh (15 minutes at most), which the
   * web's waiting screen asks for at once.
   */
  async reactivate(id: string): Promise<Instructor> {
    await this.findOrThrow(id);
    return toInstructor(await this.instructors.setStatus(id, InstructorStatus.Active));
  }

  /**
   * Active or inactive to waiting (SCRUM-89): the instructor can sign in but only sees the waiting
   * screen. Refused with 409 INSTRUCTOR_HAS_GROUPS while they still teach an active group; their
   * groups move to another instructor first. Every session ends in the same transaction, so no
   * device keeps a token without the gate past its 15 minutes. Idempotent.
   *
   * The instructor row is locked first, and GroupsService locks it too before giving a group, so
   * a group can never be given to them between the check and the move.
   */
  @Transactional()
  async waitlist(id: string): Promise<Instructor> {
    await this.instructors.lock(id);
    await this.findOrThrow(id);
    if ((await this.instructors.findGroupRefs(id)).length > 0) {
      throw new AppException(
        ErrorCode.InstructorHasGroups,
        HttpStatus.CONFLICT,
        'The instructor still teaches an active group',
      );
    }
    const instructor = await this.instructors.setStatus(id, InstructorStatus.Waiting);
    await this.auth.revokeAllSessions(id);
    return toInstructor(instructor);
  }

  private async findOrThrow(id: string): Promise<InstructorRow> {
    const instructor = await this.instructors.findById(id);
    if (!instructor) {
      throw new AppException(ErrorCode.NotFound, HttpStatus.NOT_FOUND, 'No such instructor');
    }
    return instructor;
  }
}
