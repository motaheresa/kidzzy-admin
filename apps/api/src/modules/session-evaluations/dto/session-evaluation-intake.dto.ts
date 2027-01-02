import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  MEET_CODE_PATTERN,
  SESSION_EVALUATION_ADMIN_REPORT_MAX,
  SESSION_EVALUATION_CRITERIA_MAX,
  SESSION_EVALUATION_INSTRUCTOR_REPORT_MAX,
  SessionEvaluationBand,
} from '@kidzzy/shared';
import { TextLength } from '../../../common/validation/text-length';
import { Trim } from '../../../common/validation/transforms';

/** An ISO 8601 time that says its offset: Z or ±hh:mm at the end. */
const WITH_OFFSET = /(Z|[+-]\d{2}:\d{2})$/;

export class SessionEvaluationCriterionDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(100)
  weight!: number;

  @IsInt()
  @Min(0)
  @Max(10)
  score!: number;
}

/**
 * POST /integrations/session-evaluations body (openapi.yaml: SessionEvaluationIntake), sent by the
 * nightly task (SCRUM-90). The reports are markdown; the web renders them without raw HTML.
 */
export class SessionEvaluationIntakeDto {
  @IsString()
  @Matches(MEET_CODE_PATTERN)
  meetCode!: string;

  @IsString()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(WITH_OFFSET, { message: 'recordedAt must say its offset (Z or ±hh:mm)' })
  recordedAt!: string;

  @IsInt()
  @Min(0)
  @Max(100)
  score!: number;

  @IsIn(Object.values(SessionEvaluationBand))
  band!: SessionEvaluationBand;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SESSION_EVALUATION_CRITERIA_MAX)
  @ValidateNested({ each: true })
  @Type(() => SessionEvaluationCriterionDto)
  criteria!: SessionEvaluationCriterionDto[];

  @IsString()
  @TextLength(1, SESSION_EVALUATION_ADMIN_REPORT_MAX)
  adminReport!: string;

  @IsString()
  @TextLength(1, SESSION_EVALUATION_INSTRUCTOR_REPORT_MAX)
  instructorReport!: string;

  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  @MaxLength(2048)
  recordingUrl?: string;
}
