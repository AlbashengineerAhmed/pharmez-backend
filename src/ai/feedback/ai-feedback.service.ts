import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  AiConversation,
  AiConversationDocument,
  AiFeedback,
  AiFeedbackDocument,
  AiMessage,
  AiMessageDocument,
} from '../schemas';
import { IAuthenticatedUser } from '../../common/types';

@Injectable()
export class AiFeedbackService {
  constructor(
    @InjectModel(AiFeedback.name)
    private readonly feedbackModel: Model<AiFeedbackDocument>,
    @InjectModel(AiMessage.name)
    private readonly messageModel: Model<AiMessageDocument>,
    @InjectModel(AiConversation.name)
    private readonly conversationModel: Model<AiConversationDocument>,
  ) {}

  async submitFeedback(
    actor: IAuthenticatedUser,
    messageId: string,
    payload: { rating: 'up' | 'down'; feedbackText?: string },
  ) {
    const message = await this.messageModel.findById(messageId).lean();
    if (!message) {
      throw new NotFoundException('AI message not found');
    }
    const conversation = await this.conversationModel
      .findById(message.conversationId)
      .lean();
    if (!conversation || conversation.ownerUserId.toString() !== actor._id) {
      throw new ForbiddenException('Cannot submit feedback for another user message');
    }

    return this.feedbackModel.findOneAndUpdate(
      {
        userId: new Types.ObjectId(actor._id),
        messageId: new Types.ObjectId(messageId),
      },
      {
        $set: {
          rating: payload.rating,
          feedbackText: (payload.feedbackText ?? '').trim().slice(0, 1000),
        },
      },
      { upsert: true, new: true },
    );
  }
}
