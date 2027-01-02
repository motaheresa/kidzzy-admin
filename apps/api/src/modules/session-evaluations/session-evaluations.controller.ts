import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import type { Page, SessionEvaluation, SessionEvaluationSummary } from '@kidzzy/shared';
import { RequirePermission } from '../auth/access.decorators';
import { LinkSessionEvaluationDto } from './dto/link-session-evaluation.dto';
import { ListSessionEvaluationsQueryDto } from './dto/list-session-evaluations.query';
import { SessionEvaluationsService } from './session-evaluations.service';

/**
 * /session-evaluations (SCRUM-90): the admin's evaluations. Every read needs scope any here; an
 * instructor's delivered copies come with SCRUM-91. HTTP only.
 */
@Controller('session-evaluations')
export class SessionEvaluationsController {
  constructor(private readonly evaluations: SessionEvaluationsService) {}

  @RequirePermission('session_evaluations.read')
  @Get()
  list(@Query() query: ListSessionEvaluationsQueryDto): Promise<Page<SessionEvaluationSummary>> {
    return this.evaluations.list(query);
  }

  @RequirePermission('session_evaluations.read')
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string): Promise<SessionEvaluation> {
    return this.evaluations.get(id);
  }

  @RequirePermission('session_evaluations.manage')
  @Post(':id/link')
  @HttpCode(HttpStatus.OK)
  link(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LinkSessionEvaluationDto,
  ): Promise<SessionEvaluation> {
    return this.evaluations.link(id, dto.sessionId);
  }
}
