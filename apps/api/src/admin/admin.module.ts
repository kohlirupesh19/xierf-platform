import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PreviewTokenService } from '../common/preview-token.service';
import { AdminsController } from './admins.controller';
import { ArticlesController } from './articles.controller';
import { AuditController } from './audit.controller';
import { BlogsAdminController } from './blogs.controller';
import {
  AnnouncementsController,
  EditorialBoardController,
  PagesController,
  SettingsController,
} from './cms.controller';
import { DashboardController } from './dashboard.controller';
import { IssuesController } from './issues.controller';
import { JournalNavigationController } from './journal-navigation.controller';
import { JournalsController } from './journals.controller';
import { MainWebsiteAdminController } from './main-website.controller';
import { MediaController } from './media.controller';
import {
  JournalAnalyticsController,
  PlatformGovernanceController,
} from './platform-governance.controller';
import {
  CallsForPapersAdminController,
  PublisherAdminController,
  SpecialIssuesAdminController,
} from './publisher.controller';
import { SecurityController } from './security.controller';
import { SyncController } from './sync.controller';
import { VolumesController } from './volumes.controller';

@Module({
  imports: [AuthModule],
  controllers: [
    DashboardController,
    PublisherAdminController,
    JournalsController,
    JournalNavigationController,
    MainWebsiteAdminController,
    SpecialIssuesAdminController,
    CallsForPapersAdminController,
    AdminsController,
    VolumesController,
    IssuesController,
    ArticlesController,
    EditorialBoardController,
    PagesController,
    AnnouncementsController,
    BlogsAdminController,
    SettingsController,
    MediaController,
    PlatformGovernanceController,
    JournalAnalyticsController,
    AuditController,
    SecurityController,
    SyncController,
  ],
  providers: [PreviewTokenService],
})
export class AdminModule {}
