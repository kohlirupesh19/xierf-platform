import {
  BadRequestException,
  Global,
  Injectable,
  InternalServerErrorException,
  Logger,
  Module,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import type { Readable } from 'node:stream';
import {
  detectAllowedFileType,
  isValidSafeStorageKey,
  sha256Hex,
} from '../common/security';

export type StorageProvider = 'local' | 's3';

export interface StoredObjectResult {
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
  sha256Checksum: string;
  storageProvider: 'local' | 's3';
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly provider: 'local' | 's3';
  private readonly localBaseDir: string;
  private readonly maxBytes: number;
  private readonly serverSideEncryption: boolean;
  private readonly s3Client: S3Client | null = null;
  private readonly s3Bucket: string | null = null;

  constructor(private readonly config: ConfigService) {
    this.provider = this.config.get<string>('STORAGE_PROVIDER') === 's3' ? 's3' : 'local';
    this.localBaseDir = path.resolve(
      this.config.get<string>('LOCAL_STORAGE_DIR') || './storage',
    );
    const maxMb = Number(this.config.get<string>('MAX_UPLOAD_MB') || 25);
    this.maxBytes = Math.max(1, Math.min(100, maxMb)) * 1024 * 1024;

    this.serverSideEncryption = this.config.get<string>('S3_SSE_ENABLED') === 'true';

    if (this.provider === 's3') {
      const bucket = this.config.get<string>('S3_BUCKET');
      const region = this.config.get<string>('S3_REGION') || 'us-east-1';
      const endpoint = this.config.get<string>('S3_ENDPOINT') || undefined;
      const accessKeyId = this.config.get<string>('S3_ACCESS_KEY');
      const secretAccessKey = this.config.get<string>('S3_SECRET_KEY');
      if (!bucket || !accessKeyId || !secretAccessKey) {
        throw new Error('S3 storage provider configured without required credentials/bucket');
      }
      this.s3Bucket = bucket;
      this.s3Client = new S3Client({
        region,
        endpoint,
        forcePathStyle: this.config.get<string>('S3_FORCE_PATH_STYLE') !== 'false',
        credentials: { accessKeyId, secretAccessKey },
      });
    }
  }

  getMaxUploadBytes(): number {
    return this.maxBytes;
  }

  async saveValidatedFile(
    buffer: Buffer,
    visibility: 'PUBLIC' | 'PRIVATE',
    expectedKind?: 'pdf' | 'image',
  ): Promise<StoredObjectResult> {
    if (!buffer || buffer.length === 0) {
      throw new BadRequestException('Uploaded file is empty');
    }
    if (buffer.length > this.maxBytes) {
      throw new BadRequestException(
        `File exceeds maximum allowed size (${Math.round(this.maxBytes / (1024 * 1024))} MB)`,
      );
    }

    const detected = detectAllowedFileType(buffer);
    if (!detected) {
      throw new BadRequestException(
        'Unsupported or invalid file content. Only verified PDF, PNG, JPEG, and WebP files are allowed.',
      );
    }
    if (expectedKind && detected.kind !== expectedKind) {
      throw new BadRequestException(
        expectedKind === 'pdf'
          ? 'Expected a valid PDF file.'
          : 'Expected a valid image file (PNG, JPEG, or WebP).',
      );
    }

    const folder = visibility === 'PRIVATE' ? 'private' : 'public';
    const fileId = crypto.randomUUID();
    const storageKey = `${folder}/${fileId}.${detected.extension}`;
    const sha256Checksum = sha256Hex(buffer);

    if (this.provider === 's3' && this.s3Client && this.s3Bucket) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.s3Bucket,
          Key: storageKey,
          Body: buffer,
          ContentType: detected.mimeType,
          // Many S3-compatible servers (including default MinIO) reject this header, so it is opt-in.
          ...(this.serverSideEncryption ? { ServerSideEncryption: 'AES256' as const } : {}),
          Metadata: { sha256: sha256Checksum },
        }),
      );
      return {
        storageKey,
        mimeType: detected.mimeType,
        sizeBytes: buffer.length,
        sha256Checksum,
        storageProvider: 's3',
      };
    }

    const targetPath = this.resolveLocalSafePath(storageKey);
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, buffer, { mode: 0o640 });
    return {
      storageKey,
      mimeType: detected.mimeType,
      sizeBytes: buffer.length,
      sha256Checksum,
      storageProvider: 'local',
    };
  }

  /** Opens a stored file for streaming so large PDFs are never held in memory. */
  async openReadStream(storageKey: string, provider: StorageProvider = this.provider): Promise<Readable> {
    if (!isValidSafeStorageKey(storageKey)) {
      throw new BadRequestException('Invalid storage key');
    }

    if (provider === 's3') {
      if (!this.s3Client || !this.s3Bucket) {
        this.logger.error(`File ${storageKey} is stored in S3, but S3 storage is not configured`);
        throw new NotFoundException('Stored file could not be retrieved');
      }
      try {
        const res = await this.s3Client.send(new GetObjectCommand({ Bucket: this.s3Bucket, Key: storageKey }));
        if (!res.Body) throw new NotFoundException('File not found in object storage');
        return res.Body as Readable;
      } catch (err) {
        if (err instanceof NotFoundException) throw err;
        this.logger.error(`S3 read failed for ${storageKey}: ${(err as Error).message}`);
        throw new NotFoundException('Stored file could not be retrieved');
      }
    }

    const safePath = this.resolveLocalSafePath(storageKey);
    // Checked up front: a stream error after headers are sent could not become a 404.
    if (!(await this.exists(storageKey, 'local'))) throw new NotFoundException('Stored file not found');
    return createReadStream(safePath);
  }

  async exists(storageKey: string, provider: StorageProvider = this.provider): Promise<boolean> {
    if (!isValidSafeStorageKey(storageKey)) return false;
    if (provider === 's3' && this.s3Client && this.s3Bucket) {
      try {
        await this.s3Client.send(
          new HeadObjectCommand({ Bucket: this.s3Bucket, Key: storageKey }),
        );
        return true;
      } catch {
        return false;
      }
    }
    try {
      await fs.access(this.resolveLocalSafePath(storageKey));
      return true;
    } catch {
      return false;
    }
  }

  async deleteFile(storageKey: string, provider: StorageProvider = this.provider): Promise<void> {
    if (!isValidSafeStorageKey(storageKey)) return;
    if (provider === 's3' && this.s3Client && this.s3Bucket) {
      await this.s3Client.send(
        new DeleteObjectCommand({ Bucket: this.s3Bucket, Key: storageKey }),
      );
      return;
    }
    const safePath = this.resolveLocalSafePath(storageKey);
    await fs.unlink(safePath).catch(() => undefined);
  }

  private resolveLocalSafePath(storageKey: string): string {
    if (!isValidSafeStorageKey(storageKey)) {
      throw new InternalServerErrorException('Unsafe storage key rejected');
    }
    const resolved = path.resolve(this.localBaseDir, storageKey);
    const relative = path.relative(this.localBaseDir, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new InternalServerErrorException('Path traversal rejected');
    }
    return resolved;
  }
}

@Global()
@Module({
  providers: [StorageService],
  exports: [StorageService],
})
export class StorageModule {}
