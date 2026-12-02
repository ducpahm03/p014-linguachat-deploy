import { Body, Controller, Delete, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import { CreateGlossaryDto, ReviewFeedbackDto, UpdateGlossaryDto } from './dto/glossary.dto';
import { GlossaryService } from './glossary.service';

@ApiTags('Admin — Glossary & Feedbacks')
@ApiBearerAuth('bearerAuth')
@Roles(UserRole.ADMIN)
@Controller('admin')
export class GlossaryController {
  constructor(private readonly glossaryService: GlossaryService) {}

  @Get('glossary')
  @ApiOperation({ summary: '[ADMIN] Danh sách thuật ngữ Glossary' })
  listGlossary() {
    return this.glossaryService.listGlossary();
  }

  @Post('glossary')
  @ApiOperation({ summary: '[ADMIN] Thêm thuật ngữ mới vào Glossary (sinh vector pgvector)' })
  createGlossary(@Req() req: { user: AuthenticatedUser }, @Body() dto: CreateGlossaryDto) {
    return this.glossaryService.createGlossary(req.user.id, dto);
  }

  @Patch('glossary/:id')
  @ApiOperation({ summary: '[ADMIN] Sửa thuật ngữ Glossary' })
  updateGlossary(@Param('id') id: string, @Body() dto: UpdateGlossaryDto) {
    return this.glossaryService.updateGlossary(id, dto);
  }

  @Delete('glossary/:id')
  @ApiOperation({ summary: '[ADMIN] Xóa thuật ngữ Glossary' })
  deleteGlossary(@Param('id') id: string) {
    return this.glossaryService.deleteGlossary(id);
  }

  @Get('feedbacks')
  @ApiOperation({ summary: '[ADMIN] Danh sách phản hồi từ người dùng (chưa hết hạn expires_at)' })
  listFeedbacks() {
    return this.glossaryService.listFeedbacks();
  }

  @Patch('feedbacks/:id/review')
  @ApiOperation({ summary: '[ADMIN] Duyệt phản hồi (APPROVED / REJECTED) trong 1 DB transaction' })
  reviewFeedback(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: ReviewFeedbackDto,
  ) {
    return this.glossaryService.reviewFeedback(id, req.user.id, dto);
  }
}

@ApiTags('Glossary')
@ApiBearerAuth('bearerAuth')
@Controller('glossary')
export class PublicGlossaryController {
  constructor(private readonly glossaryService: GlossaryService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách thuật ngữ Glossary đang hoạt động (chỉ đọc cho mọi thành viên)' })
  listActiveGlossary() {
    return this.glossaryService.listGlossary();
  }
}
