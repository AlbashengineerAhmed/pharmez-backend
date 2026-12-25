import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { Observable } from 'rxjs';

@Injectable()
export class AiCorrelationInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | string[] | undefined>;
      correlationId?: string;
    }>();
    const res = context.switchToHttp().getResponse<{
      setHeader?: (key: string, value: string) => void;
    }>();

    const headerVal = req.headers['x-correlation-id'];
    const correlationId =
      typeof headerVal === 'string' && headerVal.trim()
        ? headerVal.trim()
        : crypto.randomUUID();

    req.correlationId = correlationId;
    if (res?.setHeader) {
      res.setHeader('x-correlation-id', correlationId);
    }
    return next.handle();
  }
}
