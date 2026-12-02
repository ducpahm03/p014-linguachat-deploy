import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import { WritingAssistDto } from './dto/writing-assist.dto';
import { WritingAssistService } from './writing-assist.service';

@ApiTags('AI Writing Copilot')
@ApiBearerAuth('bearerAuth')
@Controller('ai')
export class WritingAssistController {
  constructor(private readonly writingAssistService: WritingAssistService) {}

  @HttpCode(HttpStatus.OK)
  @Post('writing-assist')
  @ApiOperation({
    summary:
      '[Web App & Chrome Extension] Sửa ngữ pháp, chuốt wording, hỗ trợ gõ trộn theo Glossary & chọn Tone',
  })
  assist(@Req() req: { user: AuthenticatedUser }, @Body() dto: WritingAssistDto) {
    return this.writingAssistService.assist(req.user, dto);
  }
}
