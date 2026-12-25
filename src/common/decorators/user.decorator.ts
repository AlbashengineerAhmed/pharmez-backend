import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { IAuthenticatedUser } from '../types';

export const User = createParamDecorator(
  (
    field: keyof IAuthenticatedUser | undefined,
    ctx: ExecutionContext,
  ): unknown => {
    const request = ctx.switchToHttp().getRequest();
    const user = request.user as IAuthenticatedUser;
    return field ? user?.[field] : user;
  },
);
