import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { Observable, type Subscription } from 'rxjs';
import type { DrizzleUnitOfWork } from '../../infrastructure/database/drizzleUnitOfWork.js';

interface RequestWithAuthUser {
  authUser?: { id?: string } | null;
}

/**
 * Global NestJS interceptor (runs after AuthGuard/CsrfGuard) that binds the authenticated user's UUID
 * into DrizzleUnitOfWork's AsyncLocalStorage so every SQL query/transaction executes under PostgreSQL RLS
 * with transaction-local `app.current_user_id`.
 */
@Injectable()
export class RlsRequestContextInterceptor implements NestInterceptor {
  constructor(private readonly unitOfWork: DrizzleUnitOfWork) {}

  public intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest<RequestWithAuthUser>();
    const userId = request?.authUser?.id;

    if (!userId) {
      return next.handle();
    }

    return new Observable((subscriber) => {
      let innerSub: Subscription | undefined;
      this.unitOfWork.runInUserScopeSync(userId, () => {
        innerSub = next.handle().subscribe(subscriber);
      });
      return () => {
        innerSub?.unsubscribe();
      };
    });
  }
}
