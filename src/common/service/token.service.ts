import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as crypto from 'crypto';
import { ITokenPayload, RoleSlug, TokenType } from '../types';

@Injectable()
export class TokenService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  signAccessToken(params: {
    userId: string;
    email: string;
    role: RoleSlug;
  }): { token: string; jti: string } {
    const jti = crypto.randomUUID();
    const secret =
      this.configService.get<string>('jwt.accessSecret') ||
      'dev-only-insecure-access-secret-min-32-characters';
    const expiresIn =
      this.configService.get<string>('jwt.accessExpiresIn') || '15m';

    const payload: ITokenPayload = {
      sub: params.userId,
      email: params.email,
      role: params.role,
      jti,
      tokenType: TokenType.ACCESS,
    };

    const token = this.jwtService.sign(payload, {
      secret,
      expiresIn: expiresIn as never,
    });
    return { token, jti };
  }

  signRefreshToken(params: {
    userId: string;
    email: string;
    role: RoleSlug;
    familyId?: string;
  }): { token: string; jti: string; familyId: string; expiresAt: Date } {
    const jti = crypto.randomUUID();
    const familyId = params.familyId || crypto.randomUUID();
    const secret =
      this.configService.get<string>('jwt.refreshSecret') ||
      'dev-only-insecure-refresh-secret-min-32-characters';
    const expiresIn =
      this.configService.get<string>('jwt.refreshExpiresIn') || '7d';

    const payload: ITokenPayload = {
      sub: params.userId,
      email: params.email,
      role: params.role,
      jti,
      familyId,
      tokenType: TokenType.REFRESH,
    };

    const token = this.jwtService.sign(payload, {
      secret,
      expiresIn: expiresIn as never,
    });

    const ttlMs = this.parseDurationMs(expiresIn, 7 * 24 * 60 * 60 * 1000);
    return {
      token,
      jti,
      familyId,
      expiresAt: new Date(Date.now() + ttlMs),
    };
  }

  verifyAccessToken(token: string): ITokenPayload {
    const secret =
      this.configService.get<string>('jwt.accessSecret') ||
      'dev-only-insecure-access-secret-min-32-characters';
    try {
      const decoded = this.jwtService.verify<ITokenPayload>(token, { secret });
      if (decoded.tokenType !== TokenType.ACCESS) {
        throw new UnauthorizedException('Invalid access token type');
      }
      return decoded;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }
  }

  verifyRefreshToken(token: string): ITokenPayload {
    const secret =
      this.configService.get<string>('jwt.refreshSecret') ||
      'dev-only-insecure-refresh-secret-min-32-characters';
    try {
      const decoded = this.jwtService.verify<ITokenPayload>(token, { secret });
      if (decoded.tokenType !== TokenType.REFRESH) {
        throw new UnauthorizedException('Invalid refresh token type');
      }
      return decoded;
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
  }

  private parseDurationMs(expr: string, fallbackMs: number): number {
    const match = /^(\d+)([smhd])$/.exec(expr.trim());
    if (!match) return fallbackMs;
    const val = Number(match[1]);
    switch (match[2]) {
      case 's':
        return val * 1000;
      case 'm':
        return val * 60 * 1000;
      case 'h':
        return val * 60 * 60 * 1000;
      case 'd':
        return val * 24 * 60 * 60 * 1000;
      default:
        return fallbackMs;
    }
  }
}
