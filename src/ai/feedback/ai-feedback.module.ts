import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
  AiConversation,
  AiConversationSchema,
  AiFeedback,
  AiFeedbackSchema,
  AiMessage,
  AiMessageSchema,
} from '../schemas';
import { AiFeedbackService } from './ai-feedback.service';
import { AiFeedbackController } from './ai-feedback.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AiFeedback.name, schema: AiFeedbackSchema },
      { name: AiMessage.name, schema: AiMessageSchema },
      { name: AiConversation.name, schema: AiConversationSchema },
    ]),
  ],
  controllers: [AiFeedbackController],
  providers: [AiFeedbackService],
  exports: [AiFeedbackService],
})
export class AiFeedbackModule {}
