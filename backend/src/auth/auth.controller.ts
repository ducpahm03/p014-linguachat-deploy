import { Body, Controller, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator';
import { AuthenticatedUser } from '../common/guards/jwt.strategy';
import { AuthService } from './auth.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { GoogleLoginDto } from './dto/google-login.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Đăng ký tài khoản End User (Email + Mật khẩu)' })
  @ApiResponse({ status: 201, description: 'Tạo tài khoản thành công, trả về JWT và thông tin user' })
  @ApiResponse({ status: 409, description: 'Email đã tồn tại' })
  register(@Body() dto: RegisterDto) {
    return this.authService.register(dto);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @ApiOperation({ summary: 'Đăng nhập (Email + Mật khẩu, tối đa 10 lần/phút/IP)' })
  @ApiResponse({ status: 200, description: 'Đăng nhập thành công' })
  @ApiResponse({ status: 401, description: 'Sai email hoặc mật khẩu' })
  @ApiResponse({ status: 403, description: 'Tài khoản đã bị khóa (LOCKED)' })
  login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('google')
  @ApiOperation({ summary: 'Đăng nhập / Đăng ký lần đầu bằng Google Sign-In ID Token (FR-001b)' })
  @ApiResponse({ status: 200, description: 'Đăng nhập Google thành công, trả về JWT và needs_onboarding' })
  @ApiResponse({ status: 401, description: 'Token Google không hợp lệ' })
  @ApiResponse({ status: 403, description: 'Tài khoản đã bị khóa (LOCKED)' })
  googleLogin(@Body() dto: GoogleLoginDto) {
    return this.authService.googleLogin(dto);
  }

  @ApiBearerAuth('bearerAuth')
  @HttpCode(HttpStatus.OK)
  @Post('logout')
  @ApiOperation({ summary: 'Đăng xuất và vô hiệu hóa ngay phiên hiện tại' })
  @ApiResponse({ status: 200, description: 'Đăng xuất thành công' })
  logout(@Req() req: { user: AuthenticatedUser }) {
    return this.authService.logout(req.user);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('forgot-password')
  @ApiOperation({ summary: 'Gửi mã OTP 6 số đặt lại mật khẩu về email (hiệu lực 10 phút)' })
  @ApiResponse({ status: 200, description: 'Luôn trả thông báo chung để bảo mật email' })
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('reset-password')
  @ApiOperation({ summary: 'Đặt lại mật khẩu mới bằng mã OTP gửi về email' })
  @ApiResponse({ status: 200, description: 'Đặt lại mật khẩu thành công' })
  @ApiResponse({ status: 400, description: 'OTP sai, hết hạn hoặc mật khẩu < 8 ký tự' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }
}
