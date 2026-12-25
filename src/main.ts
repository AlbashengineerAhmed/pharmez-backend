import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';

export function configureNestApp(app: INestApplication): void {
  const configService = app.get(ConfigService);
  const corsOrigins = configService.get<string[]>('corsOrigins') || [
    'http://localhost:3000',
  ];

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());

  app.enableCors({
    origin: corsOrigins,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    credentials: true,
  });

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  app.useGlobalFilters(app.get(AllExceptionsFilter));
  app.useGlobalInterceptors(
    app.get(LoggingInterceptor),
    app.get(ResponseInterceptor),
  );

  if (!process.env.VERCEL) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Pharmez Multi-Pharmacy Management API')
      .setDescription(
        'Production-oriented NestJS + MongoDB REST & Socket.IO backend for Customer, Pharmacy, Delivery, Support & Admin portals.',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .addCookieAuth('access_token')
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/v1/docs', app, document);
  }
}

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule, {
    rawBody: true,
  });

  configureNestApp(app);

  const configService = app.get(ConfigService);
  const port = configService.get<number>('port') || 4000;

  app.enableShutdownHooks();
  await app.listen(port);
  logger.log(`Pharmez Backend API running on http://localhost:${port}/api/v1`);
  logger.log(`Swagger OpenAPI UI: http://localhost:${port}/api/v1/docs`);
}

if (!process.env.VERCEL) {
  void bootstrap();
}
