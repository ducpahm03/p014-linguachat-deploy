import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { FeedbackType } from '@prisma/client';
import { IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

export class EditTranslationDto {
  @ApiProperty({ example: 'Check VF8 delivery', maxLength: 5000, description: 'Bản dịch mới do người dùng sửa (1..5000 ký tự)' })
  @IsString()
  @IsNotEmpty({ message: 'new_text không được để trống.' })
  @MaxLength(5000, { message: 'new_text không được vượt quá 5000 ký tự.' })
  new_text: string;

  @ApiPropertyOptional({ example: 'Sửa thuật ngữ bàn giao xe', maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}

export class RateTranslationDto {
  @ApiProperty({ example: 5, minimum: 1, maximum: 5, description: 'Điểm đánh giá chất lượng bản dịch (1..5)' })
  @IsInt({ message: 'score phải là số nguyên từ 1 đến 5.' })
  @Min(1, { message: 'score tối thiểu là 1.' })
  @Max(5, { message: 'score tối đa là 5.' })
  score: number;
}

export class CreateFeedbackDto {
  @ApiProperty({ example: '00000000-0000-4000-9000-000000000201', description: 'UUID của bản dịch cần góp ý' })
  @IsUUID('4')
  translation_id: string;

  @ApiProperty({ enum: FeedbackType, example: FeedbackType.TERM_ERROR })
  @IsEnum(FeedbackType)
  feedback_type: FeedbackType;

  @ApiProperty({ example: 'Từ bàn giao trong ngữ cảnh ô tô nên dịch là delivery', maxLength: 1000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  comment: string;

  @ApiPropertyOptional({ example: 'delivery', maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  suggested_text?: string;
}

export class ResolveClarificationDto {
  @ApiProperty({ example: 'Kiểm tra phần cứng khung gầm trước khi giao xe', maxLength: 1000 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  resolved_text: string;
}
