import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map, Observable } from 'rxjs';

export const SKIP_ENVELOPE_KEY = 'skip_response_envelope';
export const SkipEnvelope = () => SetMetadata(SKIP_ENVELOPE_KEY, true);

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_ENVELOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) {
      return next.handle();
    }

    return next.handle().pipe(
      map((payload) => {
        if (
          payload &&
          typeof payload === 'object' &&
          'success' in (payload as Record<string, unknown>)
        ) {
          return payload;
        }

        if (
          payload &&
          typeof payload === 'object' &&
          'items' in (payload as Record<string, unknown>) &&
          'meta' in (payload as Record<string, unknown>)
        ) {
          const paginated = payload as { items: unknown; meta: unknown };
          return {
            success: true,
            message: 'OK',
            data: paginated.items,
            meta: paginated.meta,
            timestamp: new Date().toISOString(),
          };
        }

        return {
          success: true,
          message: 'OK',
          data: payload ?? null,
          timestamp: new Date().toISOString(),
        };
      }),
    );
  }
}
