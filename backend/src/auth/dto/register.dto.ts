import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsString, MinLength } from 'class-validator';

export class RegisterDto {
  @ApiProperty({ example: 'alice@company.com', description: 'Email đăng ký tài khoản' })
  @IsEmail({}, { message: 'Email không đúng định dạng.' })
  email: string;

  @ApiProperty({ example: 'Password123', minLength: 8, description: 'Mật khẩu tối thiểu 8 ký tự' })
  @IsString()
  @MinLength(8, { message: 'Mật khẩu phải có tối thiểu 8 ký tự.' })
  password: string;

  @ApiProperty({ example: 'Alice Nguyễn', description: 'Tên hiển thị trong phòng chat' })
  @IsString()
  @IsNotEmpty({ message: 'Tên hiển thị không được để trống.' })
  display_name: string;

  @ApiProperty({ example: 'vi', description: 'Ngôn ngữ ưu tiên (vi, en, ja...)' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng chọn ngôn ngữ ưu tiên.' })
  preferred_lang: string;
}
