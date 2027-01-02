import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { Clock } from '../sessions/clock';
import { IntegrationKeyRepository } from './integration-key.repository';
import { IntegrationKeysController } from './integration-keys.controller';
import { IntegrationKeysService } from './integration-keys.service';

/**
 * Integration keys (SCRUM-90). AuthModule imports it for IntegrationKeyGuard, which looks a key up
 * through the exported repository.
 */
@Module({
  imports: [AuditModule],
  controllers: [IntegrationKeysController],
  providers: [IntegrationKeyRepository, IntegrationKeysService, Clock],
  exports: [IntegrationKeyRepository],
})
export class IntegrationKeysModule {}
