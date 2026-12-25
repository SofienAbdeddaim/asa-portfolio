import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { AudienceController } from './audience.controller.js';
import { AUDIENCE_MODEL, audienceDaySchema } from './audience.schema.js';
import { AudienceService } from './audience.service.js';

/** Cookieless page and action counters (ADR 29). */
@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([{ name: AUDIENCE_MODEL, schema: audienceDaySchema }]),
  ],
  controllers: [AudienceController],
  providers: [AudienceService],
})
export class AudienceModule {}
