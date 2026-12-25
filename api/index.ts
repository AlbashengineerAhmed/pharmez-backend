import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import express, { Express, Request, Response } from 'express';
import { AppModule } from '../src/app.module';
import { configureNestApp } from '../src/main';

let cachedServer: Promise<Express> | null = null;

async function getServer(): Promise<Express> {
  if (!cachedServer) {
    cachedServer = (async () => {
      const expressApp = express();
      const app = await NestFactory.create(
        AppModule,
        new ExpressAdapter(expressApp),
        { rawBody: true },
      );
      configureNestApp(app);
      await app.init();
      return expressApp;
    })();
  }
  return cachedServer;
}

export default async function handler(
  req: Request,
  res: Response,
): Promise<void> {
  const server = await getServer();
  server(req, res);
}
