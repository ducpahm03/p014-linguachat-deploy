import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class AddMemberDto {
  @ApiProperty({ example: '00000000-0000-4000-8000-000000000003', description: 'UUID của người dùng cần thêm vào nhóm' })
  @IsUUID('4', { message: 'user_id phải là UUID hợp lệ.' })
  user_id: string;
}
