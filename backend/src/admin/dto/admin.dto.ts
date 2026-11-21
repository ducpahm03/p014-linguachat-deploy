import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserRole, UserStatus } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateUserAdminDto {
  @ApiPropertyOptional({ enum: UserRole, example: UserRole.ADMIN })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ enum: UserStatus, example: UserStatus.LOCKED })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}

export class UpsertLanguageDto {
  @ApiProperty({ example: 'ja', maxLength: 10, description: 'Mã ngôn ngữ ISO (en không thể tắt trong MVP)' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  code: string;

  @ApiProperty({ example: '日本語', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name: string;

  @ApiProperty({ example: true })
  @IsBoolean()
  is_enabled: boolean;

  @ApiPropertyOptional({ example: false, default: false })
  @IsOptional()
  @IsBoolean()
  stt_supported?: boolean;

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @IsInt()
  sort_order?: number;
}

export class UpdateAgentSettingsDto {
  @ApiPropertyOptional({ example: 'gpt-4o-mini', description: 'Mô hình dịch chính (mặc định gpt-4o-mini)' })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  llm_model?: string;

  @ApiPropertyOptional({ example: 6, minimum: 1, maximum: 15, description: 'Số tin nhắn ngữ cảnh (1..15)' })
  @IsOptional()
  @IsInt()
  @Min(1, { message: 'context_size phải từ 1 đến 15.' })
  @Max(15, { message: 'context_size phải từ 1 đến 15.' })
  context_size?: number;

  @ApiPropertyOptional({ example: 0.7, minimum: 0.0, maximum: 1.0, description: 'Ngưỡng nhận diện tối nghĩa (0.0..1.0)' })
  @IsOptional()
  @IsNumber()
  @Min(0, { message: 'ambiguity_threshold phải từ 0.0 đến 1.0.' })
  @Max(1, { message: 'ambiguity_threshold phải từ 0.0 đến 1.0.' })
  ambiguity_threshold?: number;

  @ApiPropertyOptional({ example: 50, minimum: 0.01, description: 'Ngân sách chi phí AI cho đợt demo (> 0 USD)' })
  @IsOptional()
  @IsNumber()
  @Min(0.0001, { message: 'token_budget phải lớn hơn 0.' })
  token_budget?: number;
}
