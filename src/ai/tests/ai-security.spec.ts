import { ForbiddenException, HttpException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AccountStatus, IAuthenticatedUser, RoleSlug } from '../../common/types';
import { AiChatService } from '../chat/ai-chat.service';
import { AiToolsService } from '../tools/ai-tools.service';
import { AiPrescriptionService } from '../prescriptions/ai-prescription.service';
import { AiVoiceService } from '../voice/ai-voice.service';
import { AiQuotaGuard } from '../common/ai-quota.guard';
import { AiVoiceSessionStatus } from '../schemas';

const makeUser = (
  overrides: Partial<IAuthenticatedUser> = {},
): IAuthenticatedUser => ({
  _id: new Types.ObjectId().toString(),
  email: 'user@pharmez.eg',
  name: 'Test User',
  role: RoleSlug.CUSTOMER,
  permissions: [],
  status: AccountStatus.ACTIVE,
  ...overrides,
});

describe('AI Security, Authorization & Tenant Isolation', () => {
  it('blocks cross-user conversation access', async () => {
    const owner = makeUser();
    const attacker = makeUser();
    const convModel = {
      findById: jest.fn().mockReturnValue({
        lean: jest.fn().mockResolvedValue({
          _id: new Types.ObjectId(),
          ownerUserId: new Types.ObjectId(owner._id),
          status: 'active',
        }),
      }),
    };
    const service = new AiChatService(
      convModel as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.getConversation(attacker, new Types.ObjectId().toString()),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents customer role from executing pharmacy or admin tools', async () => {
    const customer = makeUser({ role: RoleSlug.CUSTOMER });
    const tools = new AiToolsService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { log: jest.fn() } as never,
    );

    await expect(
      tools.executeTool(customer, 'getLowStockMedicines', {}),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      tools.executeTool(customer, 'getPlatformAnalytics', {}),
    ).rejects.toThrow(ForbiddenException);
  });

  it('prevents customer from approving or rejecting AI prescription analyses', async () => {
    const customer = makeUser({ role: RoleSlug.CUSTOMER });
    const rxService = new AiPrescriptionService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { get: jest.fn().mockReturnValue({ maxFileSizeMb: 10 }) } as never,
    );

    await expect(
      rxService.reviewAnalysis(customer, new Types.ObjectId().toString(), {
        decision: 'approved_by_pharmacist',
        notes: 'Attempt bypass',
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('marks expired live voice sessions as EXPIRED on fetch', async () => {
    const user = makeUser();
    const saveMock = jest.fn().mockResolvedValue(undefined);
    const sessionModel = {
      findById: jest.fn().mockResolvedValue({
        _id: new Types.ObjectId(),
        userId: new Types.ObjectId(user._id),
        status: AiVoiceSessionStatus.ACTIVE,
        expiresAt: new Date(Date.now() - 5000),
        save: saveMock,
      }),
    };

    const voiceService = new AiVoiceService(
      sessionModel as never,
      {} as never,
      {} as never,
      {} as never,
      { get: jest.fn() } as never,
    );

    const session = await voiceService.getSession(
      user,
      new Types.ObjectId().toString(),
    );
    expect(session.status).toBe(AiVoiceSessionStatus.EXPIRED);
    expect(saveMock).toHaveBeenCalled();
  });

  it('enforces daily AI quota in AiQuotaGuard', async () => {
    const guard = new AiQuotaGuard({
      checkDailyQuota: jest.fn().mockResolvedValue({
        allowed: false,
        usedToday: 100,
        dailyLimit: 100,
      }),
    } as never);

    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({ user: makeUser() }),
      }),
    } as never;

    await expect(guard.canActivate(ctx)).rejects.toThrow(HttpException);
  });
});
