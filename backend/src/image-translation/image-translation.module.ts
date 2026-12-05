import { Module } from '@nestjs/common';
import { ImageRateLimitService } from './image-rate-limit.service';
import { ImageTranslationService } from './image-translation.service';

/** 007-image-translation core (validation → quota → budget → AI bridge → usage log). */
@Module({
  providers: [ImageTranslationService, ImageRateLimitService],
  exports: [ImageTranslationService, ImageRateLimitService],
})
export class ImageTranslationModule {}
