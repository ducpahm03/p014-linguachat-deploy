import { Body, Controller, HttpCode, HttpStatus, Param, Post, Put, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import {
  CreateFeedbackDto,
  EditTranslationDto,
  RateTranslationDto,
  ResolveClarificationDto,
} from './dto/hitl.dto';
import { HitlService } from './hitl.service';

@ApiTags('Human-in-the-Loop (HITL)')
@ApiBearerAuth('bearerAuth')
@Controller()
export class HitlController {
  constructor(private readonly hitlService: HitlService) {}

  @Put('translations/:id/edit')
  @ApiOperation({ summary: 'Thành viên phòng sửa trực tiếp bản dịch (HITL, last-write-wins)' })
  editTranslation(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: EditTranslationDto,
  ) {
    return this.hitlService.editTranslation(id, req.user.id, dto);
  }

  @HttpCode(HttpStatus.OK)
  @Post('translations/:id/rate')
  @ApiOperation({ summary: 'Đánh giá bản dịch AI (1-5 sao, mỗi user 1 đánh giá/bản dịch)' })
  rateTranslation(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: RateTranslationDto,
  ) {
    return this.hitlService.rateTranslation(id, req.user.id, dto);
  }

  @Post('feedbacks')
  @ApiOperation({ summary: 'Tạo phản hồi lỗi thuật ngữ chờ Admin duyệt (PENDING)' })
  createFeedback(@Req() req: { user: AuthenticatedUser }, @Body() dto: CreateFeedbackDto) {
    return this.hitlService.createFeedback(req.user.id, dto);
  }

  @HttpCode(HttpStatus.OK)
  @Post('clarifications/:id/resolve')
  @ApiOperation({ summary: 'Chọn phương án hoặc nhập câu trả lời làm rõ cho tin nhắn tối nghĩa' })
  resolveClarification(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: ResolveClarificationDto,
  ) {
    return this.hitlService.resolveClarification(id, req.user.id, dto);
  }
}
