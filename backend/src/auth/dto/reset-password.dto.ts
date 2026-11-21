import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length, MinLength } from 'class-validator';

export class ResetPasswordDto {
  @ApiProperty({ example: 'alice@company.com', description: 'Email tài khoản cần đặt lại mật khẩu' })
  @IsEmail({}, { message: 'Email không đúng định dạng.' })
  email: string;

  @ApiProperty({ example: '123456', minLength: 6, maxLength: 6, description: 'Mã OTP 6 chữ số gửi về email' })
  @IsString()
  @Length(6, 6, { message: 'Mã OTP phải gồm đúng 6 chữ số.' })
  otp: string;

  @ApiProperty({ example: 'NewPassword123', minLength: 8, description: 'Mật khẩu mới tối thiểu 8 ký tự' })
  @IsString()
  @MinLength(8, { message: 'Mật khẩu mới phải có tối thiểu 8 ký tự.' })
  new_password: string;
}
