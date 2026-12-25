import { Body, Controller, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser } from '../../common/types';
import { AiFeedbackService } from './ai-feedback.service';

class SubmitAiFeedbackDto {
  @IsIn(['up', 'down'])
  rating: 'up' | 'down';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  feedbackText?: string;
}

@ApiTags('AI Feedback')
@Controller('ai/messages')
export class AiFeedbackController {
  constructor(private readonly feedbackService: AiFeedbackService) {}

  @Post(':id/feedback')
  @Auth()
  @ApiOperation({ summary: 'Submit thumbs up/down feedback on an AI message' })
  submit(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: SubmitAiFeedbackDto,
  ) {
    return this.feedbackService.submitFeedback(actor, id, dto);
  }
}
