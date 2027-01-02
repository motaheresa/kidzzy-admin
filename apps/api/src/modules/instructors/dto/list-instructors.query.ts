import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { InstructorStatus } from '@kidzzy/shared';
import { PageQueryDto } from '../../../common/pagination/page-query.dto';
import { Trim } from '../../../common/validation/transforms';

/** GET /instructors query (openapi.yaml: listInstructors). */
export class ListInstructorsQueryDto extends PageQueryDto {
  /** Part of the name, email or phone. Empty means no search. */
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(100)
  search?: string;

  /** One of the three statuses (SCRUM-89); none means every instructor. */
  @IsOptional()
  @IsIn(Object.values(InstructorStatus))
  status?: InstructorStatus;
}
