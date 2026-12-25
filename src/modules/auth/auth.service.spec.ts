import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AuthService } from './auth.service';
import { HashSecurity } from '../../common/security/hash.security';
import { TokenService } from '../../common/service/token.service';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AccountStatus, RoleSlug } from '../../common/types';

describe('AuthService Unit Tests', () => {
  let authService: AuthService;
  let hashSecurity: HashSecurity;
  let tokenService: TokenService;

  const mockUserRepo = {
    findOne: jest.fn(),
    create: jest.fn(),
    updateOne: jest.fn(),
    findOneAndUpdate: jest.fn(),
  };
  const mockRoleRepo = { findOne: jest.fn() };
  const mockRefreshRepo = {
    findOne: jest.fn(),
    create: jest.fn(),
    updateOne: jest.fn(),
    revokeFamily: jest.fn(),
    revokeAllForUser: jest.fn(),
  };
  const mockOtpRepo = {
    findOne: jest.fn(),
    create: jest.fn(),
    updateOne: jest.fn(),
  };
  const mockNotif = {
    sendEmail: jest.fn(),
    sendSms: jest.fn(),
  };
  const mockAudit = { log: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    hashSecurity = new HashSecurity();
    const configService = new ConfigService({
      jwt: {
        accessSecret: 'unit-test-access-secret-min-32-characters',
        refreshSecret: 'unit-test-refresh-secret-min-32-characters',
        accessExpiresIn: '15m',
        refreshExpiresIn: '7d',
      },
    });
    tokenService = new TokenService(new JwtService({}), configService);
    authService = new AuthService(
      mockUserRepo as never,
      mockRoleRepo as never,
      mockRefreshRepo as never,
      mockOtpRepo as never,
      hashSecurity,
      tokenService,
      mockNotif as never,
      mockAudit as never,
    );
  });

  it('registers customer using Argon2id and enforces customer role', async () => {
    const uid = new Types.ObjectId();
    mockUserRepo.findOne.mockResolvedValue(null);
    mockRoleRepo.findOne.mockResolvedValue({ _id: new Types.ObjectId() });
    mockUserRepo.create.mockImplementation(async (doc) => ({
      ...doc,
      _id: uid,
    }));

    const res = await authService.register({
      name: 'Salma Test',
      email: 'salma@test.eg',
      password: 'Password123!',
    });

    expect(res.user.role).toBe(RoleSlug.CUSTOMER);
    expect(res.accessToken).toBeDefined();
    expect(res.refreshToken).toBeDefined();
    const createdArg = mockUserRepo.create.mock.calls[0][0];
    expect(createdArg.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('rejects bad password and triggers account lockout on 5th failed attempt', async () => {
    const uid = new Types.ObjectId();
    const hash = await hashSecurity.hashPassword('CorrectPass123!');
    mockUserRepo.findOne.mockResolvedValue({
      _id: uid,
      email: 'locked@test.eg',
      passwordHash: hash,
      role: RoleSlug.CUSTOMER,
      status: AccountStatus.ACTIVE,
      blocked: false,
      failedLoginAttempts: 4,
    });

    await expect(
      authService.login({ email: 'locked@test.eg', password: 'WrongPassword' }),
    ).rejects.toThrow(UnauthorizedException);

    expect(mockUserRepo.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          failedLoginAttempts: 5,
          lockUntil: expect.any(Date),
        }),
      }),
    );

    mockUserRepo.findOne.mockResolvedValue({
      _id: uid,
      email: 'locked@test.eg',
      status: AccountStatus.ACTIVE,
      lockUntil: new Date(Date.now() + 60_000),
    });

    await expect(
      authService.login({
        email: 'locked@test.eg',
        password: 'CorrectPass123!',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('revokes entire token family if a rotated refresh token is replayed', async () => {
    const uid = new Types.ObjectId();
    const refresh = tokenService.signRefreshToken({
      userId: uid.toString(),
      email: 'replay@test.eg',
      role: RoleSlug.CUSTOMER,
      familyId: 'fam-xyz',
    });

    mockRefreshRepo.findOne.mockResolvedValue({
      _id: new Types.ObjectId(),
      userId: uid,
      familyId: 'fam-xyz',
      tokenHash: hashSecurity.sha256(refresh.token),
      revokedAt: new Date(Date.now() - 10_000),
      expiresAt: new Date(Date.now() + 60_000),
    });

    await expect(
      authService.refreshTokens(refresh.token),
    ).rejects.toThrow(UnauthorizedException);

    expect(mockRefreshRepo.revokeFamily).toHaveBeenCalledWith('fam-xyz');
  });
});
