import { IsUUID } from 'class-validator';

/** POST /session-evaluations/{id}/link body (openapi.yaml: SessionEvaluationLink). */
export class LinkSessionEvaluationDto {
  @IsUUID()
  sessionId!: string;
}
