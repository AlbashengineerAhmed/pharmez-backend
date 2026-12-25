import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { AiUsageService } from '../usage/ai-usage.service';
import { IAuthenticatedUser } from '../../common/types';

@Injectable()
export class AiQuotaGuard implements CanActivate {
  constructor(private readonly usageService: AiUsageService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<{ user?: IAuthenticatedUser }>();
    const user = req.user;
    if (!user) return false;

    const quota = await this.usageService.checkDailyQuota(user);
    if (!quota.allowed) {
      throw new HttpException(
        `Daily AI quota exceeded (${quota.usedToday}/${quota.dailyLimit}). Please try again tomorrow.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
