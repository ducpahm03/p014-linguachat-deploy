import { Module } from '@nestjs/common';
import { ImageRateLimitService } from './image-rate-limit.service';
import { ImageTranslationController } from './image-translation.controller';
import { ImageTranslationService } from './image-translation.service';

/** 007-image-translation core (validation → quota → budget → AI bridge → usage log). */
@Module({
  controllers: [ImageTranslationController],
  providers: [ImageTranslationService, ImageRateLimitService],
  exports: [ImageTranslationService, ImageRateLimitService],
})
export class ImageTranslationModule {}
