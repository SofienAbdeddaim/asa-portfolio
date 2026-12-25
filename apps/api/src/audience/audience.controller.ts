import {
  Controller,
  DefaultValuePipe,
  Get,
  Headers,
  HttpCode,
  Inject,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiNoContentResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import { ValidBody } from '../common/validation.js';
import { AudienceHitDto } from './audience.dto.js';
import { AudienceService, isAutomated } from './audience.service.js';

const MAX_DAYS = 365;

@ApiTags('audience')
@Controller()
export class AudienceController {
  constructor(@Inject(AudienceService) private readonly audience: AudienceService) {}

  /** Public, sent by the site with `sendBeacon`. Always answers 204, so it reveals nothing. */
  @Post('stats/hit')
  @HttpCode(204)
  @ApiNoContentResponse()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async hit(
    @ValidBody(AudienceHitDto) body: AudienceHitDto,
    @Headers('user-agent') userAgent: string | undefined,
  ): Promise<void> {
    if (isAutomated(userAgent)) return;
    await this.audience.record(body);
  }

  @Get('admin/stats')
  @ApiCookieAuth()
  @UseGuards(JwtAuthGuard)
  report(@Query('days', new DefaultValuePipe(30), ParseIntPipe) days: number) {
    return this.audience.report(Math.min(Math.max(days, 1), MAX_DAYS));
  }
}
