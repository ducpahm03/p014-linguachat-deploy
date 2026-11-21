import { ApiProperty } from '@nestjs/swagger';
import { IsEmail } from 'class-validator';

export class ForgotPasswordDto {
  @ApiProperty({ example: 'alice@company.com', description: 'Email nhận mã OTP đặt lại mật khẩu' })
  @IsEmail({}, { message: 'Email không đúng định dạng.' })
  email: string;
}
