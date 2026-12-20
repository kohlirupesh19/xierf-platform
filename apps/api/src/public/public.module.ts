import { Module } from '@nestjs/common';
import { PreviewTokenService } from '../common/preview-token.service';
import { PublicController } from './public.controller';
import { MultiJournalPublicController } from './multi-journal.controller';
import { PublicBlogsController } from './blogs.controller';

@Module({
  controllers: [PublicController, MultiJournalPublicController, PublicBlogsController],
  providers: [PreviewTokenService],
})
export class PublicModule {}
