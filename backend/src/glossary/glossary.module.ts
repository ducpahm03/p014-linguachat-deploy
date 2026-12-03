import { Module } from '@nestjs/common';
import { GlossaryController, PublicGlossaryController } from './glossary.controller';
import { GlossaryService } from './glossary.service';

@Module({
  controllers: [GlossaryController, PublicGlossaryController],
  providers: [GlossaryService],
  exports: [GlossaryService],
})
export class GlossaryModule {}
