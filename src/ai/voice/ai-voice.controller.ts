import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { IAuthenticatedUser } from '../../common/types';
import { AiQuotaGuard } from '../common/ai-quota.guard';
import { AiVoiceService } from './ai-voice.service';

class TranscribeVoiceDto {
  @IsOptional()
  @IsIn(['ar', 'en', 'ar-EG'])
  language?: 'ar' | 'en' | 'ar-EG';

  @IsOptional()
  durationSeconds?: number;

  @IsOptional()
  speakResponse?: boolean | string;
}

class SpeakTextDto {
  @IsString()
  @MaxLength(1500)
  text: string;

  @IsOptional()
  @IsIn(['ar', 'en', 'ar-EG'])
  language?: 'ar' | 'en' | 'ar-EG';
}

class CreateLiveSessionDto {
  @IsOptional()
  @IsIn(['ar', 'en', 'ar-EG'])
  language?: 'ar' | 'en' | 'ar-EG';

  @IsOptional()
  @IsBoolean()
  consentForAudioRetention?: boolean;
}

class EndVoiceSessionDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  durationSeconds?: number;
}

@ApiTags('AI Voice')
@Controller('ai/voice')
export class AiVoiceController {
  constructor(private readonly voiceService: AiVoiceService) {}

  @Post('transcribe')
  @UseGuards(AiQuotaGuard)
  @Auth()
  @UseInterceptors(FileInterceptor('audio'))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Push-to-talk audio transcription and AI reply' })
  transcribe(
    @User() actor: IAuthenticatedUser,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: TranscribeVoiceDto,
  ) {
    return this.voiceService.transcribeAndRespond(actor, {
      file,
      language: dto.language,
      durationSeconds: dto.durationSeconds ? Number(dto.durationSeconds) : undefined,
      speakResponse:
        dto.speakResponse === true || dto.speakResponse === 'true',
    });
  }

  @Post('speak')
  @UseGuards(AiQuotaGuard)
  @Auth()
  @ApiOperation({ summary: 'Synthesize spoken audio using Gemini TTS (with text fallback)' })
  speak(@User() actor: IAuthenticatedUser, @Body() dto: SpeakTextDto) {
    return this.voiceService.speakText(actor, dto);
  }

  @Post('sessions')
  @UseGuards(AiQuotaGuard)
  @Auth()
  @ApiOperation({ summary: 'Create authenticated Gemini Live ephemeral voice session' })
  createSession(
    @User() actor: IAuthenticatedUser,
    @Body() dto: CreateLiveSessionDto,
  ) {
    return this.voiceService.createLiveSession(actor, dto);
  }

  @Get('sessions/:id')
  @Auth()
  @ApiOperation({ summary: 'Get Live Voice session status and expiration' })
  getSession(@User() actor: IAuthenticatedUser, @Param('id') id: string) {
    return this.voiceService.getSession(actor, id);
  }

  @Post('sessions/:id/end')
  @Auth()
  @ApiOperation({ summary: 'End Live Voice session and log duration' })
  endSession(
    @User() actor: IAuthenticatedUser,
    @Param('id') id: string,
    @Body() dto: EndVoiceSessionDto,
  ) {
    return this.voiceService.endSession(actor, id, dto.durationSeconds);
  }
}
