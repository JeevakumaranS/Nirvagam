import {
  Controller,
  Post,
  Body,
  Get,
  UseGuards,
  HttpCode,
  HttpStatus,
  Headers,
  Sse,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantResolverGuard } from '../../tenancy/tenant-resolver.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '@nirvagam/shared';
import { AccessChangeService } from '../../common/access/access-change.service';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly accessChangeService: AccessChangeService,
  ) {}

  @Post('register')
  @ApiOperation({ summary: 'Public registration is disabled; workspaces are created by platform administrators' })
  @ApiResponse({ status: 403, description: 'Contact a platform administrator to create a workspace' })
  async register() {
    return this.authService.register();
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'User login with email and password' })
  @ApiResponse({ status: 200, description: 'Authenticated successfully, returns JWT access and refresh tokens' })
  @ApiResponse({ status: 401, description: 'Invalid credentials or suspended tenant' })
  async login(@Body() dto: LoginDto, @Headers('host') host?: string) {
    return this.authService.login(dto, host);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate and exchange refresh token for new access and refresh tokens' })
  @ApiResponse({ status: 200, description: 'New token pair generated' })
  @ApiResponse({ status: 401, description: 'Invalid or expired refresh token' })
  async refresh(@Body() dto: RefreshTokenDto) {
    return this.authService.refreshToken(dto);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard, TenantResolverGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current authenticated user profile, active business, and assigned branch' })
  @ApiResponse({ status: 200, description: 'User profile returned' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async getProfile(@CurrentUser() user: AuthUser) {
    return this.authService.getProfile(user.id, user.platformAdmin);
  }

  @Sse('access-events')
  @UseGuards(JwtAuthGuard, TenantResolverGuard)
  @ApiBearerAuth()
  accessEvents(@CurrentUser() user: AuthUser): Observable<{ data: { type: string } }> {
    return this.accessChangeService.streamForUser(user.id);
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard, TenantResolverGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change the authenticated tenant user password' })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto
  ) {
    return this.authService.changePassword(user.id, dto);
  }
}
