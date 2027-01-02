import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import { SessionEvaluationBand } from '@kidzzy/shared';
import { PageQueryDto } from '../../../common/pagination/page-query.dto';
import { IsCalendarDate } from '../../../common/validation/is-calendar-date';
import { ToBoolean } from '../../../common/validation/transforms';

/** GET /session-evaluations query (openapi.yaml: listSessionEvaluations). */
export class ListSessionEvaluationsQueryDto extends PageQueryDto {
  @IsOptional()
  @IsUUID()
  instructorId?: string;

  @IsOptional()
  @IsUUID()
  groupId?: string;

  @IsOptional()
  @IsUUID()
  sessionId?: string;

  /** Academy-local date of the recording, included. */
  @IsOptional()
  @IsCalendarDate()
  from?: string;

  /** Academy-local date of the recording, included. */
  @IsOptional()
  @IsCalendarDate()
  to?: string;

  @IsOptional()
  @IsIn(Object.values(SessionEvaluationBand))
  band?: SessionEvaluationBand;

  /** true: linked to a session; false: unlinked. */
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  linked?: boolean;
}
