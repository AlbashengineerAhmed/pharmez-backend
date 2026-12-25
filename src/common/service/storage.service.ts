import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';

export type StorageVisibility = 'public' | 'private';

export interface StoredFileResult {
  key: string;
  visibility: StorageVisibility;
  mimeType: string;
  size: number;
  originalName: string;
  url?: string;
}

const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'application/pdf': '.pdf',
};

const MAX_PUBLIC_BYTES = 5 * 1024 * 1024;
const MAX_PRIVATE_BYTES = 10 * 1024 * 1024;

@Injectable()
export class StorageService {
  private readonly rootDir: string;

  constructor(private readonly configService: ConfigService) {
    this.rootDir = path.resolve(process.cwd(), 'storage');
  }

  async saveFile(params: {
    file: Express.Multer.File;
    folder: string;
    visibility: StorageVisibility;
    imagesOnly?: boolean;
  }): Promise<StoredFileResult> {
    const { file, folder, visibility, imagesOnly = false } = params;
    if (!file) {
      throw new BadRequestException('File upload is required');
    }

    const ext = ALLOWED_MIME_TYPES[file.mimetype];
    if (!ext) {
      throw new BadRequestException(
        'Unsupported file type. Allowed: JPEG, PNG, WEBP, PDF',
      );
    }

    if (imagesOnly && file.mimetype === 'application/pdf') {
      throw new BadRequestException('Only image files (JPEG, PNG, WEBP) allowed');
    }

    const maxBytes =
      visibility === 'private' ? MAX_PRIVATE_BYTES : MAX_PUBLIC_BYTES;
    if (file.size > maxBytes) {
      throw new BadRequestException(
        `File size exceeds limit (${Math.round(maxBytes / (1024 * 1024))}MB)`,
      );
    }

    const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '');
    const fileName = `${Date.now()}-${crypto.randomUUID()}${ext}`;
    const key = `${visibility}/${safeFolder}/${fileName}`;
    const absPath = this.resolveKeyPath(key);

    await fs.promises.mkdir(path.dirname(absPath), { recursive: true });
    await fs.promises.writeFile(absPath, file.buffer);

    return {
      key,
      visibility,
      mimeType: file.mimetype,
      size: file.size,
      originalName: file.originalname,
      url:
        visibility === 'public'
          ? `/api/v1/uploads/public/${safeFolder}/${fileName}`
          : undefined,
    };
  }

  generateSignedUrl(key: string, viewerId: string, ttlSeconds = 300): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const payload = `${key}|${viewerId}|${exp}`;
    const sig = this.signPayload(payload);
    const q = new URLSearchParams({
      key,
      viewerId,
      exp: String(exp),
      sig,
    });
    return `/api/v1/uploads/signed?${q.toString()}`;
  }

  verifySignedDownload(params: {
    key: string;
    viewerId: string;
    exp: string;
    sig: string;
  }): { absPath: string; key: string } {
    const expNum = Number(params.exp);
    if (!expNum || Math.floor(Date.now() / 1000) > expNum) {
      throw new ForbiddenException('Signed download URL has expired');
    }

    const expectedSig = this.signPayload(
      `${params.key}|${params.viewerId}|${expNum}`,
    );
    const sigBuf = Buffer.from(params.sig || '', 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      throw new ForbiddenException('Invalid signed URL signature');
    }

    const absPath = this.resolveKeyPath(params.key);
    if (!fs.existsSync(absPath)) {
      throw new NotFoundException('Stored file not found');
    }
    return { absPath, key: params.key };
  }

  resolvePublicFile(folder: string, fileName: string): string {
    const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '');
    const safeFile = path.basename(fileName);
    const absPath = this.resolveKeyPath(`public/${safeFolder}/${safeFile}`);
    if (!fs.existsSync(absPath)) {
      throw new NotFoundException('Asset not found');
    }
    return absPath;
  }

  async deleteFile(key: string): Promise<void> {
    if (!key) return;
    try {
      const absPath = this.resolveKeyPath(key);
      if (fs.existsSync(absPath)) {
        await fs.promises.unlink(absPath);
      }
    } catch {
      // Ignore cleanup failures
    }
  }

  private resolveKeyPath(key: string): string {
    const normalized = path.normalize(key).replace(/^(\.\.(\/|\\|$))+/, '');
    const full = path.resolve(this.rootDir, normalized);
    if (!full.startsWith(this.rootDir)) {
      throw new BadRequestException('Invalid storage key path');
    }
    return full;
  }

  private signPayload(payload: string): string {
    const secret =
      this.configService.get<string>('storage.secretKey') ||
      'dev-local-signed-url-secret-key';
    return crypto.createHmac('sha256', secret).update(payload).digest('hex');
  }
}
