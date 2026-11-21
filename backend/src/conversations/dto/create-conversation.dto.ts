import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ConversationType } from '@prisma/client';
import { ArrayMinSize, IsArray, IsEnum, IsOptional, IsString, IsUUID } from 'class-validator';

export class CreateConversationDto {
  @ApiProperty({ enum: ConversationType, example: ConversationType.GROUP, description: 'DIRECT (1-1) hoặc GROUP' })
  @IsEnum(ConversationType, { message: 'type phải là DIRECT hoặc GROUP.' })
  type: ConversationType;

  @ApiPropertyOptional({ example: 'Dự án VF8 Toàn Cầu', description: 'Tên nhóm chat (dành cho GROUP)' })
  @IsOptional()
  @IsString()
  title?: string;

  @ApiProperty({
    type: [String],
    example: ['00000000-0000-4000-8000-000000000002'],
    description: 'Danh sách UUID thành viên tham gia cùng người tạo',
  })
  @IsArray()
  @ArrayMinSize(1, { message: 'Cần ít nhất 1 thành viên khác để tạo phòng chat.' })
  @IsUUID('4', { each: true, message: 'Mỗi member_id phải là UUID hợp lệ.' })
  member_ids: string[];
}
