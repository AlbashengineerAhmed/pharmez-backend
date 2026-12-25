import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ClientSession, Connection } from 'mongoose';

export const STRICT_TRANSACTION_OPTIONS = {
  readConcern: { level: 'snapshot' as const },
  writeConcern: { w: 'majority' as const },
  readPreference: 'primary' as const,
};

@Injectable()
export class TransactionService implements OnModuleInit {
  private readonly logger = new Logger(TransactionService.name);
  private transactionsSupported = false;
  private readyPromise: Promise<void> | null = null;

  constructor(@InjectConnection() private readonly connection: Connection) { }

  async onModuleInit(): Promise<void> {
    await this.ensureReady();
  }

  /**
   * Deterministically probes MongoDB topology once and caches the result.
   * Safe to await from any service or worker regardless of NestJS module init order.
   */
  async ensureReady(): Promise<void> {
    if (!this.readyPromise) {
      this.readyPromise = this.probeTopology();
    }
    return this.readyPromise;
  }

  private async probeTopology(): Promise<void> {
    try {
      if (this.connection.readyState === 1 && this.connection.db) {
        const info = await this.connection.db.admin().command({ hello: 1 });
        this.transactionsSupported = Boolean(
          info?.setName || info?.msg === 'isdbgrid',
        );
        this.logger.log(
          `MongoDB transaction mode: ${this.transactionsSupported ? 'REPLICA_SET_TRANSACTIONS_ENABLED' : 'STANDALONE_ATOMIC_WITH_COMPENSATION'}`,
        );
      } else {
        this.transactionsSupported = false;
      }
    } catch {
      this.transactionsSupported = false;
    }
  }

  supportsTransactions(): boolean {
    return this.transactionsSupported;
  }

  /**
   * Runs `work` inside a MongoDB multi-document transaction when supported.
   * When `requireTransaction` is true, awaits `ensureReady()` and throws if
   * multi-document transactions are unavailable (never downgrades silently).
   */
  async runInTransaction<T>(
    work: (session: ClientSession | undefined) => Promise<T>,
    options?: { requireTransaction?: boolean },
  ): Promise<T> {
    if (options?.requireTransaction) {
      await this.ensureReady();
      if (!this.transactionsSupported) {
        throw new Error(
          'MongoDB multi-document transactions are required but unavailable on the current standalone topology.',
        );
      }
    }

    if (!this.transactionsSupported) {
      return work(undefined);
    }

    const session = await this.connection.startSession();
    try {
      let result!: T;
      await session.withTransaction(async () => {
        result = await work(session);
      }, STRICT_TRANSACTION_OPTIONS);
      return result;
    } finally {
      await session.endSession();
    }
  }
}
