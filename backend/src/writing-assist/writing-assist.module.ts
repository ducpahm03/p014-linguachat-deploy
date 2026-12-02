import { Module } from '@nestjs/common';
import { WritingAssistController } from './writing-assist.controller';
import { WritingAssistService } from './writing-assist.service';

@Module({
  controllers: [WritingAssistController],
  providers: [WritingAssistService],
  exports: [WritingAssistService],
})
export class WritingAssistModule {}
