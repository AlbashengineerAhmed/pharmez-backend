import { TransactionService, STRICT_TRANSACTION_OPTIONS } from './transaction.service';

describe('TransactionService', () => {
  it('detects replica set topology via ensureReady() and runs with STRICT_TRANSACTION_OPTIONS', async () => {
    const withTransaction = jest.fn(async (fn: () => Promise<void>) => {
      await fn();
    });
    const endSession = jest.fn(async () => undefined);
    const mockSession = { withTransaction, endSession };

    const connection = {
      readyState: 1,
      db: {
        admin: () => ({
          command: jest.fn(async () => ({ setName: 'rs0' })),
        }),
      },
      startSession: jest.fn(async () => mockSession),
    };

    const service = new TransactionService(connection as never);
    await service.ensureReady();

    expect(service.supportsTransactions()).toBe(true);

    const res = await service.runInTransaction(
      async (session) => {
        expect(session).toBe(mockSession);
        return 'ok';
      },
      { requireTransaction: true },
    );

    expect(res).toBe('ok');
    expect(withTransaction).toHaveBeenCalledWith(
      expect.any(Function),
      STRICT_TRANSACTION_OPTIONS,
    );
    expect(endSession).toHaveBeenCalledTimes(1);
  });

  it('throws immediately when requireTransaction=true on standalone topology without falling back', async () => {
    const command = jest.fn(async () => ({})); // no setName, no isdbgrid
    const connection = {
      readyState: 1,
      db: {
        admin: () => ({ command }),
      },
      startSession: jest.fn(),
    };

    const service = new TransactionService(connection as never);
    const work = jest.fn();

    await expect(
      service.runInTransaction(work, { requireTransaction: true }),
    ).rejects.toThrow(/standalone topology/i);

    expect(service.supportsTransactions()).toBe(false);
    expect(work).not.toHaveBeenCalled();
    expect(connection.startSession).not.toHaveBeenCalled();
  });

  it('allows work(undefined) in non-strict mode when transactions are unsupported', async () => {
    const connection = {
      readyState: 1,
      db: {
        admin: () => ({ command: jest.fn(async () => ({})) }),
      },
    };

    const service = new TransactionService(connection as never);
    await service.ensureReady();

    const res = await service.runInTransaction(async (session) => {
      expect(session).toBeUndefined();
      return 'legacy';
    });

    expect(res).toBe('legacy');
  });
});
