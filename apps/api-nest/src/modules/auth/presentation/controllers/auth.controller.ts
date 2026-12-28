import type { AuthSessionResponse } from '@bianchi-finance/shared';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { UnauthorizedError } from '../../../../shared/domain/errors/domainError.js';
import { ZodValidationPipe } from '../../../../shared/presentation/pipes/zodValidationPipe.js';
import { DeleteAccountUseCase } from '../../application/use-cases/deleteAccountUseCase.js';
import { LoginUserUseCase } from '../../application/use-cases/loginUserUseCase.js';
import { LogoutUserUseCase } from '../../application/use-cases/logoutUserUseCase.js';
import { RegisterUserUseCase } from '../../application/use-cases/registerUserUseCase.js';
import { SESSION_TTL_MS } from '../../domain/entities/session.js';
import { AUTH_CONFIG, type AuthModuleConfig } from '../../infrastructure/authTokens.js';
import { CSRF_COOKIE_NAME, SESSION_COOKIE_NAME } from '../constants/cookieNames.js';
import { AuthGuard, type AuthenticatedFastifyRequest } from '../guards/authGuard.js';
import { AuthRateLimitGuard } from '../guards/authRateLimitGuard.js';
import { CsrfGuard } from '../guards/csrfGuard.js';
import {
  deleteAccountBodySchema,
  type DeleteAccountBodyDto,
  loginBodySchema,
  registerBodySchema,
  type RegisterBodyDto,
} from '../schemas/authSchemas.js';

@Controller('auth')
export class AuthController {
  constructor(
    @Inject(AUTH_CONFIG) private readonly config: AuthModuleConfig,
    @Inject(RegisterUserUseCase) private readonly registerUserUseCase: RegisterUserUseCase,
    @Inject(LoginUserUseCase) private readonly loginUserUseCase: LoginUserUseCase,
    @Inject(LogoutUserUseCase) private readonly logoutUserUseCase: LogoutUserUseCase,
    @Inject(DeleteAccountUseCase) private readonly deleteAccountUseCase: DeleteAccountUseCase,
  ) {}

  @Post('register')
  @HttpCode(201)
  @UseGuards(AuthRateLimitGuard)
  public async register(
    @Body(new ZodValidationPipe(registerBodySchema)) body: RegisterBodyDto,
    @Res({ passthrough: true }) reply: FastifyReply,
  ): Promise<AuthSessionResponse> {
    const result = await this.registerUserUseCase.execute(body);
    this.setAuthCookies(reply, result.sessionToken, result.csrfToken);

    return {
      user: result.user,
      csrfToken: result.csrfToken,
    };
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
  public me(@Req() request: AuthenticatedFastifyRequest) {
    return { user: request.authUser };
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
