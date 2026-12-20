import { Module } from '@nestjs/common';
import { PreviewTokenService } from '../common/preview-token.service';
import { PublicController } from './public.controller';
import { MultiJournalPublicController } from './multi-journal.controller';
import { PublicBlogsController } from './blogs.controller';
import { MainWebsitePublicController } from './main-website.controller';

@Module({
  controllers: [PublicController, MultiJournalPublicController, PublicBlogsController, MainWebsitePublicController],
  providers: [PreviewTokenService],
})
export class PublicModule {}
