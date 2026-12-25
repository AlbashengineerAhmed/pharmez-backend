import { ServiceUnavailableException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';
import { AppController } from './app.controller';
import { AppService } from './app.service';

describe('AppController', () => {
  let appController: AppController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [AppService],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  it('should return healthy service status for liveness even without DB', () => {
    const res = appController.health();
    expect(res.status).toBe('ok');
    expect(res.service).toBe('pharmez-backend');
  });

  it('readiness returns 200 payload when MongoDB is connected (readyState=1)', async () => {
    const app = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        { provide: getConnectionToken(), useValue: { readyState: 1 } },
      ],
    }).compile();

    const controller = app.get(AppController);
    const res = controller.ready();
    expect(res.status).toBe('ready');
    expect(res.database).toBe('connected');
  });

  it('readiness throws 503 ServiceUnavailableException when MongoDB is disconnected (readyState=0)', async () => {
    const app = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        { provide: getConnectionToken(), useValue: { readyState: 0 } },
      ],
    }).compile();

    const controller = app.get(AppController);
    expect(() => controller.ready()).toThrow(ServiceUnavailableException);
  });

  it('readiness throws 503 ServiceUnavailableException when MongoDB is connecting (readyState=2)', async () => {
    const app = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        AppService,
        { provide: getConnectionToken(), useValue: { readyState: 2 } },
      ],
    }).compile();

    const controller = app.get(AppController);
    expect(() => controller.ready()).toThrow(ServiceUnavailableException);
  });

  it('buildMongooseOptions configures bounded pool and timeouts without disabling autoIndex', async () => {
    const { buildMongooseOptions } = await import('./app.module');
    const mockConfig = {
      get: jest.fn((key: string) =>
        key === 'mongodbUri' ? 'mongodb://localhost:27017/test' : undefined,
      ),
    };

    const opts = buildMongooseOptions(mockConfig as never);
    expect(opts.maxPoolSize).toBe(50);
    expect(opts.serverSelectionTimeoutMS).toBe(5000);
    expect(opts.socketTimeoutMS).toBe(45_000);
    expect((opts as Record<string, unknown>).autoIndex).toBeUndefined();
  });
});
