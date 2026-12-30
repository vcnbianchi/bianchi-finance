import {
  deleteAccountBodySchema,
  forgotPasswordBodySchema,
  loginBodySchema,
  registerBodySchema,
  resendVerificationBodySchema,
  resetPasswordBodySchema,
  updateProfilePreferencesBodySchema,
  verifyEmailBodySchema,
  type AuthConfigResponse,
  type AuthMeResponse,
  type AuthMessageResponse,
  type AuthSessionResponse,
  type DeleteAccountBodyDto,
  type ForgotPasswordBodyDto,
  type RegisterAccountResponse,
  type RegisterBodyDto,
  type ResendVerificationBodyDto,
  type ResetPasswordBodyDto,
  type UpdateProfilePreferencesBodyDto,
  type VerifyEmailBodyDto,
} from '@bianchi-finance/shared';
import { Body, Controller, Get, HttpCode, Inject, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { UnauthorizedError } from '../../../../shared/domain/errors/domainError.js';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import type { EmailSenderPort } from '../../application/ports/emailSenderPort.js';
import { DeleteAccountUseCase } from '../../application/use-cases/deleteAccountUseCase.js';
import { LoginUserUseCase } from '../../application/use-cases/loginUserUseCase.js';
import { LogoutUserUseCase } from '../../application/use-cases/logoutUserUseCase.js';
import { RegisterUserUseCase } from '../../application/use-cases/registerUserUseCase.js';
import { RequestPasswordResetUseCase } from '../../application/use-cases/requestPasswordResetUseCase.js';
import { ResendVerificationEmailUseCase } from '../../application/use-cases/resendVerificationEmailUseCase.js';
import { ResetPasswordUseCase } from '../../application/use-cases/resetPasswordUseCase.js';
import { UpdateProfilePreferencesUseCase } from '../../application/use-cases/updateProfilePreferencesUseCase.js';
import { VerifyEmailUseCase } from '../../application/use-cases/verifyEmailUseCase.js';
import { SESSION_TTL_MS } from '../../domain/entities/session.js';
import { AUTH_CONFIG, type AuthModuleConfig, EMAIL_SENDER_PORT } from '../../infrastructure/authTokens.js';
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME } from '../constants/cookieNames.js';
import { AuthGuard, type AuthenticatedFastifyRequest } from '../guards/authGuard.js';
import { AuthRateLimitGuard } from '../guards/authRateLimitGuard.js';
import { CsrfGuard } from '../guards/csrfGuard.js';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AUTH_CONFIG) private readonly config: AuthModuleConfig,
    @Inject(EMAIL_SENDER_PORT) private readonly emailSender: EmailSenderPort,
    @Inject(RegisterUserUseCase) private readonly registerUserUseCase: RegisterUserUseCase,
    @Inject(VerifyEmailUseCase) private readonly verifyEmailUseCase: VerifyEmailUseCase,
    @Inject(ResendVerificationEmailUseCase) private readonly resendVerificationUseCase: ResendVerificationEmailUseCase,
    @Inject(LoginUserUseCase) private readonly loginUserUseCase: LoginUserUseCase,
    @Inject(RequestPasswordResetUseCase) private readonly requestPasswordResetUseCase: RequestPasswordResetUseCase,
    @Inject(ResetPasswordUseCase) private readonly resetPasswordUseCase: ResetPasswordUseCase,
    @Inject(LogoutUserUseCase) private readonly logoutUserUseCase: LogoutUserUseCase,
    @Inject(DeleteAccountUseCase) private readonly deleteAccountUseCase: DeleteAccountUseCase,
    @Inject(UpdateProfilePreferencesUseCase)
    private readonly updateProfilePreferencesUseCase: UpdateProfilePreferencesUseCase,
  ) {}

  @Get('config')
  public getConfig(): AuthConfigResponse {
    return {
      registrationEnabled: this.config.registrationEnabled,
      emailDeliveryConfigured: this.emailSender.isConfigured(),
    };
  }

  @Post('register')
  @HttpCode(201)
  @UseGuards(AuthRateLimitGuard)
  public async register(
    @Body(new ZodValidationPipe(registerBodySchema)) body: RegisterBodyDto,
  ): Promise<RegisterAccountResponse> {
    return this.registerUserUseCase.execute(body);
  }

  @Post('verify-email')
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  public async verifyEmail(
    @Body(new ZodValidationPipe(verifyEmailBodySchema)) body: VerifyEmailBodyDto,
  ): Promise<AuthMessageResponse> {
    return this.verifyEmailUseCase.execute(body);
  }

  @Post('resend-verification')
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  public async resendVerification(
    @Body(new ZodValidationPipe(resendVerificationBodySchema)) body: ResendVerificationBodyDto,
  ): Promise<AuthMessageResponse> {
    return this.resendVerificationUseCase.execute(body);
  }

  @Post('forgot-password')
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  public async forgotPassword(
    @Body(new ZodValidationPipe(forgotPasswordBodySchema)) body: ForgotPasswordBodyDto,
  ): Promise<AuthMessageResponse> {
    return this.requestPasswordResetUseCase.execute(body);
  }

  @Post('reset-password')
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  public async resetPassword(
    @Body(new ZodValidationPipe(resetPasswordBodySchema)) body: ResetPasswordBodyDto,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthMessageResponse> {
    const result = await this.resetPasswordUseCase.execute(body);
    this.clearAuthCookies(reply);
    return result;
  }

  @Post('login')
  @HttpCode(200)
  @UseGuards(AuthRateLimitGuard)
  public async login(
    @Body() rawBody: unknown,
    @Req() request: AuthenticatedFastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthSessionResponse> {
    const parsed = loginBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new UnauthorizedError('E-mail ou senha inválidos.', 'INVALID_CREDENTIALS');
    }

    const result = await this.loginUserUseCase.execute({
      email: parsed.data.email,
      password: parsed.data.password,
      previousSessionToken: request.cookies?.[SESSION_COOKIE_NAME],
    });
    this.setAuthCookies(reply, result.sessionToken, result.csrfToken);

    return {
      user: result.user,
      csrfToken: result.csrfToken,
    };
  }

  @Post('logout')
  @HttpCode(204)
  @UseGuards(AuthGuard, CsrfGuard)
  public async logout(
    @Req() request: AuthenticatedFastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    if (request.authSession) {
      await this.logoutUserUseCase.execute({ sessionId: request.authSession.id });
    }
    this.clearAuthCookies(reply);
  }

  @Get('me')
  @UseGuards(AuthGuard)
  public me(@Req() request: AuthenticatedFastifyRequest): AuthMeResponse {
    return { user: request.authUser! };
  }

  @Patch('preferences')
  @UseGuards(AuthGuard, CsrfGuard)
  public async updatePreferences(
    @Body(new ZodValidationPipe(updateProfilePreferencesBodySchema)) body: UpdateProfilePreferencesBodyDto,
    @Req() request: AuthenticatedFastifyRequest,
  ): Promise<AuthMeResponse> {
    const user = await this.updateProfilePreferencesUseCase.execute({
      actorUserId: request.authUser!.id,
      timezone: body.timezone,
      defaultCurrencyCode: body.defaultCurrencyCode,
    });
    return { user };
  }

  @Post('account/delete')
  @HttpCode(204)
  @UseGuards(AuthGuard, CsrfGuard, AuthRateLimitGuard)
  public async deleteAccount(
    @Body(new ZodValidationPipe(deleteAccountBodySchema)) body: DeleteAccountBodyDto,
    @Req() request: AuthenticatedFastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<void> {
    await this.deleteAccountUseCase.execute({
      actorUserId: request.authUser!.id,
      password: body.password,
    });
    this.clearAuthCookies(reply);
  }

  private setAuthCookies(reply: FastifyReply, sessionToken: string, csrfToken: string): void {
    const maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000);

    reply.setCookie(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.isProduction,
      path: '/',
      maxAge: maxAgeSeconds,
    });

    reply.setCookie(CSRF_COOKIE_NAME, csrfToken, {
      httpOnly: false,
      sameSite: 'lax',
      secure: this.config.isProduction,
      path: '/',
      maxAge: maxAgeSeconds,
    });
  }

  private clearAuthCookies(reply: FastifyReply): void {
    reply.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.isProduction,
      path: '/',
    });
    reply.clearCookie(CSRF_COOKIE_NAME, {
      httpOnly: false,
      sameSite: 'lax',
      secure: this.config.isProduction,
      path: '/',
    });
  }
}
