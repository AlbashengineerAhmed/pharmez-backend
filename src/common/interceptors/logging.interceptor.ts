import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { HashSecurity } from '../security/hash.security';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  constructor(private readonly hashSecurity: HashSecurity) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest();
    const start = Date.now();
    const method = req.method;
    const url = req.originalUrl;

    return next.handle().pipe(
      tap({
        next: () => {
          const res = context.switchToHttp().getResponse();
          const duration = Date.now() - start;
          const userId = req.user?._id || 'anonymous';
          this.logger.log(
            JSON.stringify({
              method,
              url,
              statusCode: res.statusCode,
              durationMs: duration,
              userId,
            }),
          );
        },
        error: (err) => {
          const duration = Date.now() - start;
          const userId = req.user?._id || 'anonymous';
          const redactedBody = this.hashSecurity.redactSensitive(req.body);
          this.logger.warn(
            JSON.stringify({
              method,
              url,
              durationMs: duration,
              userId,
              error: err?.message,
              body: redactedBody,
            }),
          );
        },
      }),
    );
  }
}
