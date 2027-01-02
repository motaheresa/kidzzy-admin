import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../../common/validation/transforms';

/** POST /integration-keys body (openapi.yaml: IntegrationKeyCreate). */
export class CreateIntegrationKeyDto {
  /** What the key is for, such as "Nightly evaluations". */
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;
}
