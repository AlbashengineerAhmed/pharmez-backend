import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AiVoiceSession, AiVoiceSessionSchema } from '../schemas';
import { AiVoiceService } from './ai-voice.service';
import { AiVoiceController } from './ai-voice.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AiVoiceSession.name, schema: AiVoiceSessionSchema },
    ]),
  ],
  controllers: [AiVoiceController],
  providers: [AiVoiceService],
  exports: [AiVoiceService],
})
export class AiVoiceModule {}
