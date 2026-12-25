import { Module } from '@nestjs/common';
import { AiSupportService } from './ai-support.service';
import { AiSupportController } from './ai-support.controller';

@Module({
  controllers: [AiSupportController],
  providers: [AiSupportService],
  exports: [AiSupportService],
})
export class AiSupportModule {}
