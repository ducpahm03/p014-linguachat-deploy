import { Body, Controller, Delete, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import { ConversationsService } from './conversations.service';
import { AddMemberDto } from './dto/add-member.dto';
import { CreateConversationDto } from './dto/create-conversation.dto';

@ApiTags('Conversations')
@ApiBearerAuth('bearerAuth')
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Get()
  @ApiOperation({ summary: 'Danh sách cuộc trò chuyện 1-1 & nhóm của user hiện tại' })
  list(@Req() req: { user: AuthenticatedUser }) {
    return this.conversationsService.listForUser(req.user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Tạo phòng chat 1-1 (DIRECT) hoặc nhóm (GROUP)' })
  create(@Req() req: { user: AuthenticatedUser }, @Body() dto: CreateConversationDto) {
    return this.conversationsService.create(req.user.id, dto);
  }

  @Post(':id/members')
  @ApiOperation({ summary: '[OWNER] Thêm thành viên mới vào phòng GROUP' })
  addMember(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
    @Body() dto: AddMemberDto,
  ) {
    return this.conversationsService.addMember(id, req.user.id, dto);
  }

  @Delete(':id/members/:user_id')
  @ApiOperation({ summary: '[OWNER] Xóa thành viên khỏi phòng GROUP' })
  removeMember(
    @Param('id') id: string,
    @Param('user_id') targetUserId: string,
    @Req() req: { user: AuthenticatedUser },
  ) {
    return this.conversationsService.removeMember(id, req.user.id, targetUserId);
  }

  @Get(':id/messages')
  @ApiOperation({ summary: 'Lấy lịch sử tin nhắn từ joined_at trở đi (lọc expires_at > NOW())' })
  @ApiQuery({ name: 'after', required: false, description: 'ISO timestamp đồng bộ sau khi reconnect' })
  getMessages(
    @Param('id') id: string,
    @Req() req: { user: AuthenticatedUser },
    @Query('after') after?: string,
  ) {
    return this.conversationsService.getMessages(id, req.user.id, req.user.preferred_lang, after);
  }
}
