import { Module } from '@nestjs/common';
import { ChatModule } from '../chat/chat.module';
import { HitlController } from './hitl.controller';
import { HitlService } from './hitl.service';

@Module({
  imports: [ChatModule],
  controllers: [HitlController],
  providers: [HitlService],
  exports: [HitlService],
})
export class HitlModule {}
