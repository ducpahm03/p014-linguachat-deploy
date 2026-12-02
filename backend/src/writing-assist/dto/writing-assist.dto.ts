import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export const WRITING_TARGET_LANGS = ['en', 'vi', 'ja'] as const;
export type WritingTargetLang = (typeof WRITING_TARGET_LANGS)[number];

export const WRITING_TONES = ['fix_only', 'professional', 'friendly', 'concise'] as const;
export type WritingTone = (typeof WRITING_TONES)[number];

export const WRITING_DOMAINS = ['AUTOMOTIVE', 'REAL_ESTATE', 'GENERAL'] as const;
export type WritingDomain = (typeof WRITING_DOMAINS)[number];

export class WritingAssistDto {
  @ApiProperty({
    example: 'Yesterday we check the khung gầm VF8, have 2 issue need fix fast',
    minLength: 1,
    maxLength: 5000,
    description: 'Câu nháp cần sửa ngữ pháp, wording và áp dụng Glossary (1..5000 ký tự Unicode)',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'text phải là chuỗi ký tự.' })
  @IsNotEmpty({ message: 'Câu nháp không được để trống.' })
  @MaxLength(5000, { message: 'Câu nháp không được vượt quá 5000 ký tự.' })
  text: string;

  @ApiProperty({
    enum: WRITING_TARGET_LANGS,
    example: 'en',
    description: 'Ngôn ngữ đích của câu sau khi sửa (en, vi, ja — FR-012)',
  })
  @IsIn(WRITING_TARGET_LANGS, {
    message: 'Ngôn ngữ đích chưa được hỗ trợ. Vui lòng chọn en, vi hoặc ja.',
  })
  target_lang: WritingTargetLang;

  @ApiPropertyOptional({
    example: 'vi',
    default: 'vi',
    description: 'Ngôn ngữ dùng để giải thích lỗi & dịch ngược kiểm chứng',
  })
  @IsOptional()
  @IsString()
  native_lang?: string = 'vi';

  @ApiPropertyOptional({
    enum: WRITING_TONES,
    default: 'fix_only',
    example: 'fix_only',
    description: 'Giọng điệu mong muốn (mặc định fix_only theo FR-004)',
  })
  @IsOptional()
  @IsIn(WRITING_TONES, {
    message: 'tone phải thuộc fix_only, professional, friendly hoặc concise.',
  })
  tone?: WritingTone = 'fix_only';

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'UUID phòng chat (khi gọi từ Web App để tự động lấy tối đa 6 tin ngữ cảnh từ Redis)',
  })
  @IsOptional()
  @IsUUID('4', { message: 'conversation_id phải là UUID v4 hợp lệ.' })
  conversation_id?: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: 6,
    example: ['Can we confirm the VF8 inspection status today?'],
    description: 'Tối đa 6 tin nhắn ngữ cảnh gần nhất (mỗi tin ≤ 400 ký tự, dùng cho Chrome Extension)',
  })
  @IsOptional()
  @IsArray({ message: 'recent_messages phải là mảng chuỗi.' })
  @ArrayMaxSize(6, { message: 'Chỉ gửi tối đa 6 tin nhắn ngữ cảnh gần nhất (FR-002).' })
  @IsString({ each: true })
  @MaxLength(400, { each: true, message: 'Mỗi tin ngữ cảnh không được vượt quá 400 ký tự (FR-002).' })
  recent_messages?: string[];

  @ApiPropertyOptional({
    enum: WRITING_DOMAINS,
    example: 'AUTOMOTIVE',
    description: 'Lĩnh vực ưu tiên khi tra Glossary',
  })
  @IsOptional()
  @IsIn(WRITING_DOMAINS)
  domain?: WritingDomain;

  @ApiPropertyOptional({
    enum: ['webapp', 'chrome_extension'],
    default: 'webapp',
    description: 'Nền tảng gửi yêu cầu (webapp hoặc chrome_extension)',
  })
  @IsOptional()
  @IsIn(['webapp', 'chrome_extension'])
  platform?: 'webapp' | 'chrome_extension' = 'webapp';
}
