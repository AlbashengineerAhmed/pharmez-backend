import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { memoryStorage } from 'multer';
import { Auth } from '../../common/decorators/auth.decorator';
import { User } from '../../common/decorators/user.decorator';
import { SkipEnvelope } from '../../common/interceptors/response.interceptor';
import { StorageService } from '../../common/service/storage.service';
import { IAuthenticatedUser, RoleSlug } from '../../common/types';

@ApiTags('Uploads')
@Controller('uploads')
export class UploadsController {
  constructor(private readonly storageService: StorageService) {}

  @Auth()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  @ApiOperation({ summary: 'Upload public image asset (avatar, logo, medicine image)' })
  @Post('public')
  uploadPublic(
    @UploadedFile() file: Express.Multer.File,
    @Query('folder') folder = 'general',
  ) {
    return this.storageService.saveFile({
      file,
      folder,
      visibility: 'public',
      imagesOnly: true,
    });
  }

  @Auth()
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  @ApiOperation({ summary: 'Upload private protected document (prescription or license)' })
  @Post('private')
  uploadPrivate(
    @UploadedFile() file: Express.Multer.File,
    @Query('folder') folder = 'documents',
  ) {
    return this.storageService.saveFile({
      file,
      folder,
      visibility: 'private',
      imagesOnly: false,
    });
  }

  @Auth([RoleSlug.ADMIN, RoleSlug.SUPER_ADMIN])
  @ApiOperation({ summary: 'Admin: generate temporary signed URL for a private file key' })
  @Get('signed-url')
  getSignedUrl(
    @User() user: IAuthenticatedUser,
    @Query('key') key: string,
  ) {
    if (!key) throw new BadRequestException('key query parameter is required');
    return {
      url: this.storageService.generateSignedUrl(key, user._id, 300),
      expiresInSeconds: 300,
    };
  }

  @SkipEnvelope()
  @ApiOperation({ summary: 'Download private file using valid HMAC signed URL' })
  @Get('signed')
  downloadSigned(
    @Query('key') key: string,
    @Query('viewerId') viewerId: string,
    @Query('exp') exp: string,
    @Query('sig') sig: string,
    @Res() res: Response,
  ) {
    if (!key || !viewerId || !exp || !sig) {
      throw new ForbiddenException('Incomplete signed URL parameters');
    }
    const { absPath } = this.storageService.verifySignedDownload({
      key,
      viewerId,
      exp,
      sig,
    });
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(absPath);
  }

  @SkipEnvelope()
  @ApiOperation({ summary: 'Serve public uploaded asset' })
  @Get('public/:folder/:fileName')
  servePublic(
    @Param('folder') folder: string,
    @Param('fileName') fileName: string,
    @Res() res: Response,
  ) {
    const absPath = this.storageService.resolvePublicFile(folder, fileName);
    res.sendFile(absPath);
  }
}
