import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import type { Me } from '@kidzzy/shared';
import type { Request, Response } from 'express';
import {
  ACCESS_COOKIE,
  ACCESS_COOKIE_PATH,
  ACCESS_TOKEN_TTL_SECONDS,
  cookieOptions,
  cookieValues,
  LEGACY_REFRESH_COOKIE_PATH,
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
  REFRESH_TOKEN_TTL_SECONDS,
} from './auth.config';
import { AuthService, type IssuedTokens } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import type { AuthenticatedRequest } from './jwt-auth.guard';
import {
  AllowedDuringEvaluation,
  AllowedWhileWaiting,
  Public,
  RequirePermission,
  SignedIn,
} from './access.decorators';
import { UserThrottlerGuard } from './user-throttler.guard';

/**
 * POST /auth/login, /auth/refresh, /auth/logout (US-01), GET /auth/me (US-03) and
 * POST /auth/change-password (US-02).
 * Tokens only ever travel as cookies.
 */
@Controller('auth')
export class AuthController {
  private readonly secureCookies: boolean;

  constructor(
    private readonly auth: AuthService,
    config: ConfigService,
  ) {
    // Secure cookies need HTTPS; COOKIE_SECURE=false only for local development over http.
    // A boolean after validateEnv, which also refuses false in production.
    this.secureCookies = config.getOrThrow<boolean>('COOKIE_SECURE');
  }

  @Public()
  @UseGuards(ThrottlerGuard) // 5 attempts per minute per IP (API Design V1), then 429
  @SkipThrottle({ password: true, integration: true }) // only the 'login' throttler counts here
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() dto: LoginDto, @Res({ passthrough: true }) res: Response): Promise<Me> {
    const { me, tokens } = await this.auth.login(dto.login, dto.password);
    this.setCookies(res, tokens);
    return me;
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.NO_CONTENT)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    try {
      // Every refresh cookie sent, not just the first: see AuthService.refresh.
      const tokens = cookieValues(req.headers.cookie, REFRESH_COOKIE);
      this.setCookies(res, await this.auth.refresh(tokens));
    } catch (error) {
      this.clearCookies(res); // a dead refresh token is useless; drop it from the browser
      throw error;
    }
  }

  /** GET /auth/me (US-03): who is signed in. The web app's session check on every start. */
  @SignedIn()
  @AllowedDuringEvaluation() // the app needs it to show the evaluation screen (US-42)
  @AllowedWhileWaiting() // and the waiting screen (SCRUM-89)
  @Get('me')
  me(@Req() req: AuthenticatedRequest): Promise<Me> {
    return this.auth.loadMe(req.auth.userId);
  }

  /**
   * POST /auth/change-password (US-02). On success this device gets new cookies (a new session)
   * and every other session of the user ends. 5 attempts a minute per user, then 429.
   * Only for account.change_password, which only the admin holds: an instructor's password is set
   * by the admin (ADR-0018), so an instructor gets 403 FORBIDDEN.
   */
  @RequirePermission('account.change_password')
  @AllowedDuringEvaluation()
  @UseGuards(UserThrottlerGuard)
  @SkipThrottle({ login: true, integration: true }) // only the 'password' throttler counts here
  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @Req() req: AuthenticatedRequest,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const tokens = await this.auth.changePassword(
      req.auth.userId,
      dto.currentPassword,
      dto.newPassword,
    );
    this.setCookies(res, tokens);
  }

  /**
   * POST /auth/logout. @Public() on purpose: the access token lasts 15 minutes, and a user whose
   * token has expired (or whose cookie was cleared) must still be able to end the session, so
   * this route cannot demand a valid access token. It finds the session itself, from the refresh
   * cookie (which the browser now sends here: its path is /api/v1/auth) and, when valid, from the
   * access token. It always clears both cookies and answers 204, also when nothing was found, so
   * it is idempotent and tells nothing about which tokens exist. Being public also means it works
   * while an evaluation must still be written, so it needs no @AllowedDuringEvaluation().
   *
   * Cross-site requests cannot misuse it: the cookies are SameSite=Strict, so the browser does
   * not send them with a request started from another site, and without them the call revokes
   * nothing.
   */
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    const cookies = req.cookies as Record<string, string | undefined>;
    await this.auth.logout(
      cookieValues(req.headers.cookie, REFRESH_COOKIE),
      cookies[ACCESS_COOKIE],
    );
    this.clearCookies(res);
  }

  private setCookies(res: Response, tokens: IssuedTokens): void {
    // The legacy cookie is expired first, the new one is set last (same name, different path).
    this.clearLegacyRefreshCookie(res);
    res.cookie(
      ACCESS_COOKIE,
      tokens.accessToken,
      cookieOptions(this.secureCookies, ACCESS_COOKIE_PATH, ACCESS_TOKEN_TTL_SECONDS),
    );
    res.cookie(
      REFRESH_COOKIE,
      tokens.refreshToken,
      cookieOptions(this.secureCookies, REFRESH_COOKIE_PATH, REFRESH_TOKEN_TTL_SECONDS),
    );
  }

  private clearCookies(res: Response): void {
    // A cookie is only removed when path and flags match the ones it was set with.
    res.clearCookie(ACCESS_COOKIE, cookieOptions(this.secureCookies, ACCESS_COOKIE_PATH));
    res.clearCookie(REFRESH_COOKIE, cookieOptions(this.secureCookies, REFRESH_COOKIE_PATH));
    this.clearLegacyRefreshCookie(res);
  }

  /**
   * Before SCRUM-54 the refresh cookie had the path /api/v1/auth/refresh. A browser still holds
   * that cookie next to the new one (a different path is a different cookie), so every login,
   * refresh and logout also expires it (Max-Age=0 with the old path).
   */
  private clearLegacyRefreshCookie(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, cookieOptions(this.secureCookies, LEGACY_REFRESH_COOKIE_PATH));
  }
}
