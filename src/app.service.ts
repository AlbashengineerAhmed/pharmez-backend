import {
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

const MONGO_STATE_LABELS: Record<number, string> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

@Injectable()
export class AppService {
  constructor(
    @Optional() @InjectConnection() private readonly connection?: Connection,
  ) {}

  getHealth() {
    return {
      status: 'ok',
      service: 'pharmez-backend',
      timestamp: new Date().toISOString(),
    };
  }

  getReadiness() {
    const readyState = this.connection?.readyState ?? 0;
    const database = MONGO_STATE_LABELS[readyState] ?? 'unknown';
    const timestamp = new Date().toISOString();

    if (readyState !== 1) {
      throw new ServiceUnavailableException({
        status: 'not_ready',
        service: 'pharmez-backend',
        database,
        timestamp,
      });
    }

    return {
      status: 'ready',
      service: 'pharmez-backend',
      database,
      timestamp,
    };
  }
}
