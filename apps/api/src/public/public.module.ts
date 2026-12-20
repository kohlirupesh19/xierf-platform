import { Module } from '@nestjs/common';
import { PreviewTokenService } from '../common/preview-token.service';
import { PublicController } from './public.controller';
import { MultiJournalPublicController } from './multi-journal.controller';

@Module({
  controllers: [PublicController, MultiJournalPublicController],
  providers: [PreviewTokenService],
})
export class PublicModule {}
