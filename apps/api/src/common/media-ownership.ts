import { BadRequestException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.module';

export interface MediaLinkRequirements {
  /** Journals whose files may be linked, or `null` when the actor is publisher-wide. */
  journalIds: string[] | null;
  kind: 'pdf' | 'image';
}

/**
 * Confirms a media id supplied by a client can be attached to a public record: it must exist, be public,
 * be the right type, and not belong to another journal. Never let a PRIVATE manuscript file through here.
 */
export async function assertLinkablePublicMedia(
  prisma: PrismaService,
  mediaFileId: string | null | undefined,
  { journalIds, kind }: MediaLinkRequirements,
): Promise<void> {
  if (!mediaFileId) return;
  const media = await prisma.mediaFile.findFirst({
    where: { id: mediaFileId, deletedAt: null, visibility: 'PUBLIC' },
    select: { journalId: true, mimeType: true },
  });
  const typeMatches =
    kind === 'pdf' ? media?.mimeType === 'application/pdf' : media?.mimeType.startsWith('image/');
  const belongsHere = !media?.journalId || journalIds === null || journalIds.includes(media.journalId);
  if (!media || !typeMatches || !belongsHere) {
    throw new BadRequestException('Selected file is not available for this journal. Upload it again.');
  }
}
