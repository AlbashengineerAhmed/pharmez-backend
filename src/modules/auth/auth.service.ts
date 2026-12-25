import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { UserRepositoryService } from '../../DB/repository/User.repository.service';
import { RoleRepositoryService } from '../../DB/repository/Role.repository.service';
import { RefreshTokenRepositoryService } from '../../DB/repository/RefreshToken.repository.service';
import { OtpCodeRepositoryService } from '../../DB/repository/OtpCode.repository.service';
import { OtpPurpose } from '../../DB/model/OtpCode.model';
import { HashSecurity } from '../../common/security/hash.security';
import { TokenService } from '../../common/service/token.service';
import { NotificationProviderService } from '../../common/service/notification-provider.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { AccountStatus, RoleSlug } from '../../common/types';
import {
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  RequestOtpDto,
  ResetPasswordDto,
  VerifyOtpDto,
} from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly userRepo: UserRepositoryService,
    private readonly roleRepo: RoleRepositoryService,
    private readonly refreshTokenRepo: RefreshTokenRepositoryService,
    private readonly otpRepo: OtpCodeRepositoryService,
    private readonly hashSecurity: HashSecurity,
    private readonly tokenService: TokenService,
    private readonly notificationProvider: NotificationProviderService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async register(
    dto: RegisterDto,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const normalizedEmail = dto.email.trim().toLowerCase();
    const existing = await this.userRepo.findOne({
      filter: { email: normalizedEmail, isDeleted: { $ne: true } },
    });
    if (existing) {
      throw new ConflictException('Email address is already registered');
    }

    const customerRole = await this.roleRepo.findOne({
      filter: { slug: RoleSlug.CUSTOMER, isDeleted: { $ne: true } },
    });

    const passwordHash = await this.hashSecurity.hashPassword(dto.password);

    const created = await this.userRepo.create({
      name: dto.name.trim(),
      email: normalizedEmail,
      passwordHash,
      phone: dto.phone?.trim(),
      role: RoleSlug.CUSTOMER, // Never allow client-supplied privilege escalation
      roleId: customerRole?._id,
      status: AccountStatus.ACTIVE,
      emailVerified: false,
      phoneVerified: false,
    });

    await this.issueOtpCode({
      userId: created._id.toString(),
      identifier: normalizedEmail,
      purpose: OtpPurpose.VERIFY_EMAIL,
    });

    const tokens = await this.issueTokenPair({
      userId: created._id.toString(),
      email: created.email,
      role: created.role,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    await this.auditLogsService.log({
      actorId: created._id.toString(),
      actorRole: created.role,
      action: 'USER_REGISTERED',
      resource: 'users',
      resourceId: created._id.toString(),
      ipAddress: meta?.ipAddress,
    });

    return {
      user: {
        id: created._id,
        name: created.name,
        email: created.email,
        phone: created.phone,
        role: created.role,
        status: created.status,
        emailVerified: created.emailVerified,
      },
      ...tokens,
    };
  }

  async login(
    dto: LoginDto,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.userRepo.findOne({
      filter: { email, isDeleted: { $ne: true } },
      select: '+passwordHash',
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      throw new ForbiddenException(
        'Account temporarily locked due to too many failed attempts. Try again later.',
      );
    }

    if (user.blocked || user.status !== AccountStatus.ACTIVE) {
      throw new ForbiddenException('Account is suspended or inactive');
    }

    const passwordValid = await this.hashSecurity.verifyPassword(
      user.passwordHash,
      dto.password,
    );

    if (!passwordValid) {
      const nextAttempts = (user.failedLoginAttempts || 0) + 1;
      const lockUntil =
        nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : undefined;
      await this.userRepo.updateOne({
        filter: { _id: user._id },
        update: {
          failedLoginAttempts: nextAttempts,
          ...(lockUntil ? { lockUntil } : {}),
        },
      });
      await this.auditLogsService.log({
        actorId: user._id.toString(),
        actorRole: user.role,
        action: 'LOGIN_FAILED',
        resource: 'auth',
        metadata: { attempts: nextAttempts },
        ipAddress: meta?.ipAddress,
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    await this.userRepo.updateOne({
      filter: { _id: user._id },
      update: {
        failedLoginAttempts: 0,
        $unset: { lockUntil: 1 },
        lastLoginAt: new Date(),
      },
    });

    const tokens = await this.issueTokenPair({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    await this.auditLogsService.log({
      actorId: user._id.toString(),
      actorRole: user.role,
      action: 'LOGIN_SUCCESS',
      resource: 'auth',
      ipAddress: meta?.ipAddress,
    });

    return {
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        pharmacyId: user.pharmacyId,
        status: user.status,
        emailVerified: user.emailVerified,
        phoneVerified: user.phoneVerified,
      },
      ...tokens,
    };
  }

  async refreshTokens(
    rawRefreshToken: string,
    meta?: { ipAddress?: string; userAgent?: string },
  ) {
    if (!rawRefreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    const decoded = this.tokenService.verifyRefreshToken(rawRefreshToken);
    const tokenHash = this.hashSecurity.sha256(rawRefreshToken);

    const stored = await this.refreshTokenRepo.findOne({
      filter: { tokenHash },
    });

    if (!stored) {
      if (decoded.familyId) {
        await this.refreshTokenRepo.revokeFamily(decoded.familyId);
      }
      throw new UnauthorizedException('Invalid refresh session');
    }

    // Refresh token reuse detection
    if (stored.revokedAt) {
      await this.refreshTokenRepo.revokeFamily(stored.familyId);
      await this.auditLogsService.log({
        actorId: stored.userId.toString(),
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        resource: 'auth',
        metadata: { familyId: stored.familyId },
        ipAddress: meta?.ipAddress,
      });
      throw new UnauthorizedException(
        'Refresh token reuse detected. Session family has been revoked.',
      );
    }

    if (stored.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Refresh token has expired');
    }

    const user = await this.userRepo.findOne({
      filter: { _id: stored.userId, isDeleted: { $ne: true } },
    });
    if (!user || user.blocked || user.status !== AccountStatus.ACTIVE) {
      throw new ForbiddenException('Account is inactive');
    }

    const nextTokens = await this.issueTokenPair({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      familyId: stored.familyId,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    await this.refreshTokenRepo.updateOne({
      filter: { _id: stored._id },
      update: {
        revokedAt: new Date(),
        replacedByJti: nextTokens.refreshJti,
      },
    });

    return {
      accessToken: nextTokens.accessToken,
      refreshToken: nextTokens.refreshToken,
    };
  }

  async logout(rawRefreshToken?: string, userId?: string) {
    if (rawRefreshToken) {
      const tokenHash = this.hashSecurity.sha256(rawRefreshToken);
      await this.refreshTokenRepo.updateOne({
        filter: { tokenHash, revokedAt: { $exists: false } },
        update: { revokedAt: new Date() },
      });
    } else if (userId) {
      await this.refreshTokenRepo.revokeAllForUser(userId);
    }
    return { loggedOut: true };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.userRepo.findOne({
      filter: { email, isDeleted: { $ne: true } },
    });

    if (user) {
      await this.issueOtpCode({
        userId: user._id.toString(),
        identifier: email,
        purpose: OtpPurpose.RESET_PASSWORD,
      });
    }

    return {
      message:
        'If an account exists for that email, password reset verification instructions have been sent.',
    };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const email = dto.email.trim().toLowerCase();
    const otpDoc = await this.verifyOtpInternal(
      email,
      OtpPurpose.RESET_PASSWORD,
      dto.otp,
    );

    const passwordHash = await this.hashSecurity.hashPassword(dto.newPassword);
    const updatedUser = await this.userRepo.findOneAndUpdate({
      filter: { email, isDeleted: { $ne: true } },
      update: {
        passwordHash,
        failedLoginAttempts: 0,
        $unset: { lockUntil: 1 },
      },
    });

    if (!updatedUser) {
      throw new BadRequestException('Unable to reset password for user');
    }

    await this.otpRepo.updateOne({
      filter: { _id: otpDoc._id },
      update: { consumedAt: new Date() },
    });

    await this.refreshTokenRepo.revokeAllForUser(updatedUser._id.toString());

    await this.auditLogsService.log({
      actorId: updatedUser._id.toString(),
      actorRole: updatedUser.role,
      action: 'PASSWORD_RESET',
      resource: 'auth',
    });

    return { reset: true };
  }

  async requestOtp(dto: RequestOtpDto) {
    const identifier = dto.identifier.trim().toLowerCase();
    await this.issueOtpCode({
      identifier,
      purpose: dto.purpose,
    });
    return { sent: true };
  }

  async verifyOtp(dto: VerifyOtpDto) {
    const identifier = dto.identifier.trim().toLowerCase();
    const otpDoc = await this.verifyOtpInternal(identifier, dto.purpose, dto.otp);

    await this.otpRepo.updateOne({
      filter: { _id: otpDoc._id },
      update: { consumedAt: new Date() },
    });

    if (dto.purpose === OtpPurpose.VERIFY_EMAIL) {
      await this.userRepo.updateOne({
        filter: { email: identifier, isDeleted: { $ne: true } },
        update: { emailVerified: true },
      });
    } else if (dto.purpose === OtpPurpose.VERIFY_PHONE) {
      await this.userRepo.updateOne({
        filter: { phone: identifier, isDeleted: { $ne: true } },
        update: { phoneVerified: true },
      });
    }

    return { verified: true, purpose: dto.purpose };
  }

  private async issueOtpCode(params: {
    userId?: string;
    identifier: string;
    purpose: OtpPurpose;
  }): Promise<string> {
    const otp = this.hashSecurity.generateNumericOtp(6);
    const codeHash = this.hashSecurity.sha256(
      `${params.identifier}:${params.purpose}:${otp}`,
    );

    await this.otpRepo.updateOne({
      filter: {
        identifier: params.identifier,
        purpose: params.purpose,
        consumedAt: { $exists: false },
      },
      update: { consumedAt: new Date() },
    });

    await this.otpRepo.create({
      userId:
        params.userId && Types.ObjectId.isValid(params.userId)
          ? new Types.ObjectId(params.userId)
          : undefined,
      identifier: params.identifier,
      purpose: params.purpose,
      codeHash,
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });

    if (params.purpose === OtpPurpose.VERIFY_PHONE) {
      await this.notificationProvider.sendSms({
        to: params.identifier,
        template: `otp_${params.purpose}`,
      });
    } else {
      await this.notificationProvider.sendEmail({
        to: params.identifier,
        subject: 'Pharmez Verification Code',
        template: `otp_${params.purpose}`,
      });
    }

    return otp;
  }

  private async verifyOtpInternal(
    identifier: string,
    purpose: OtpPurpose,
    otp: string,
  ) {
    const otpDoc = await this.otpRepo.findOne({
      filter: {
        identifier,
        purpose,
        consumedAt: { $exists: false },
        expiresAt: { $gt: new Date() },
      },
    });

    if (!otpDoc) {
      throw new BadRequestException('Invalid or expired OTP code');
    }

    if (otpDoc.attempts >= 5) {
      throw new ForbiddenException('Maximum OTP verification attempts exceeded');
    }

    const candidateHash = this.hashSecurity.sha256(
      `${identifier}:${purpose}:${otp.trim()}`,
    );

    if (!this.hashSecurity.timingSafeEqualsHex(otpDoc.codeHash, candidateHash)) {
      await this.otpRepo.updateOne({
        filter: { _id: otpDoc._id },
        update: { $inc: { attempts: 1 } },
      });
      throw new BadRequestException('Invalid OTP code');
    }

    return otpDoc;
  }

  private async issueTokenPair(params: {
    userId: string;
    email: string;
    role: RoleSlug;
    familyId?: string;
    ipAddress?: string;
    userAgent?: string;
  }) {
    const access = this.tokenService.signAccessToken({
      userId: params.userId,
      email: params.email,
      role: params.role,
    });
    const refresh = this.tokenService.signRefreshToken({
      userId: params.userId,
      email: params.email,
      role: params.role,
      familyId: params.familyId,
    });

    const tokenHash = this.hashSecurity.sha256(refresh.token);
    await this.refreshTokenRepo.create({
      userId: new Types.ObjectId(params.userId),
      tokenHash,
      jti: refresh.jti,
      familyId: refresh.familyId,
      expiresAt: refresh.expiresAt,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    return {
      accessToken: access.token,
      refreshToken: refresh.token,
      refreshJti: refresh.jti,
    };
  }
}
