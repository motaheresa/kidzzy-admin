import { IsString, MaxLength, MinLength } from 'class-validator';

/**
 * POST /instructors/{id}/reset-password body (openapi.yaml: ResetPasswordRequest): the new
 * password the admin chose (ADR-0018).
 */
export class ResetPasswordDto {
  // The upper limit stops very long inputs from making the hash slow on purpose.
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}
