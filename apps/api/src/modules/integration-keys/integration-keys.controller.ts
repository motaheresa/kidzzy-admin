import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import type { IntegrationKey, IntegrationKeyCreated } from '@kidzzy/shared';
import { RequirePermission } from '../auth/access.decorators';
import { CreateIntegrationKeyDto } from './dto/create-integration-key.dto';
import { IntegrationKeysService } from './integration-keys.service';

/** /integration-keys (SCRUM-90): the admin's keys for the nightly evaluation task. HTTP only. */
@Controller('integration-keys')
export class IntegrationKeysController {
  constructor(private readonly keys: IntegrationKeysService) {}

  @RequirePermission('integrations.manage')
  @Get()
  async list(): Promise<{ data: IntegrationKey[] }> {
    return { data: await this.keys.list() };
  }

  @RequirePermission('integrations.manage')
  @Post()
  create(@Body() dto: CreateIntegrationKeyDto): Promise<IntegrationKeyCreated> {
    return this.keys.create(dto);
  }

  @RequirePermission('integrations.manage')
  @Post(':id/revoke')
  @HttpCode(HttpStatus.OK)
  revoke(@Param('id', ParseUUIDPipe) id: string): Promise<IntegrationKey> {
    return this.keys.revoke(id);
  }
}
