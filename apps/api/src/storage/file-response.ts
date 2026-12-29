import { Logger, StreamableFile } from '@nestjs/common';
import type { MediaFile } from '@prisma/client';
import type { Response } from 'express';
import type { StorageService } from './storage.module';

const logger = new Logger('FileResponse');

export interface FileResponseOptions {
  fileName: string;
  disposition: 'inline' | 'attachment';
  cacheControl: string;
}

/** Streams a stored file with headers that stop it from running script if opened directly. */
export async function streamStoredFile(
  storage: StorageService,
  res: Response,
  file: Pick<MediaFile, 'storageKey' | 'storageProvider' | 'mimeType' | 'sizeBytes'>,
  options: FileResponseOptions,
): Promise<StreamableFile> {
  const stream = await storage.openReadStream(file.storageKey, file.storageProvider === 's3' ? 's3' : 'local');
  const safeName = options.fileName.replace(/[^\w.-]/g, '_').slice(0, 120) || 'file';

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', options.cacheControl);
  // If the client disconnects, release the file handle or S3 socket.
  res.on('close', () => stream.destroy());

  const body = new StreamableFile(stream, {
    type: file.mimeType,
    length: file.sizeBytes,
    disposition: `${options.disposition}; filename="${safeName}"`,
  });
  body.setErrorLogger((err) => logger.warn(`Streaming ${file.storageKey} failed: ${err.message}`));
  return body;
}
