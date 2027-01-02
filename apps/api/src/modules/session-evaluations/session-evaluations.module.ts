import { Module } from '@nestjs/common';
import { AcademiesModule } from '../academies/academies.module';
import { AuditModule } from '../audit/audit.module';
import { SessionsModule } from '../sessions/sessions.module';
import { SessionEvaluationRepository } from './session-evaluation.repository';
import { SessionEvaluationsIntakeController } from './session-evaluations-intake.controller';
import { SessionEvaluationsController } from './session-evaluations.controller';
import { SessionEvaluationsService } from './session-evaluations.service';

/**
 * Session evaluations from the nightly task (SCRUM-90). It registers in SessionHeldHooks, so the
 * Held mark and its undo relink evaluations in their own transaction; nothing imports it.
 */
@Module({
  imports: [AcademiesModule, AuditModule, SessionsModule],
  controllers: [SessionEvaluationsIntakeController, SessionEvaluationsController],
  providers: [SessionEvaluationRepository, SessionEvaluationsService],
})
export class SessionEvaluationsModule {}
