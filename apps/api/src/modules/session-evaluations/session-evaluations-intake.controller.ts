import { Body, Controller, HttpStatus, Post, Res, UseGuards } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import type { SessionEvaluation } from '@kidzzy/shared';
import type { Response } from 'express';
import { IntegrationKey } from '../auth/access.decorators';
import { SessionEvaluationIntakeDto } from './dto/session-evaluation-intake.dto';
import { IntegrationKeyThrottlerGuard } from './integration-key-throttler.guard';
import { SessionEvaluationsService } from './session-evaluations.service';

/**
 * POST /integrations/session-evaluations (SCRUM-90): the one route an integration key reaches.
 * 201 for a new evaluation, 200 with the stored one for the same recording sent again.
 */
@Controller('integrations')
export class SessionEvaluationsIntakeController {
  constructor(private readonly evaluations: SessionEvaluationsService) {}

  @IntegrationKey()
  @UseGuards(IntegrationKeyThrottlerGuard) // 60 a minute per key, then 429
  @SkipThrottle({ login: true, password: true }) // only the 'integration' throttler counts here
  @Post('session-evaluations')
  async receive(
    @Body() dto: SessionEvaluationIntakeDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<SessionEvaluation> {
    const { evaluation, created } = await this.evaluations.receive(dto);
    res.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return evaluation;
  }
}
