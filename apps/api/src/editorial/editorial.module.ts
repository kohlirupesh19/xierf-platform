import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import {
  EditorialOverviewController,
  InvitationsController,
  ManuscriptsController,
  ReviewerController,
} from './editorial.controller';
import { EditorialTasksController } from './editorial-tasks.controller';

@Module({
  imports: [AuthModule],
  controllers: [
    InvitationsController,
    ManuscriptsController,
    ReviewerController,
    EditorialOverviewController,
    EditorialTasksController,
  ],
})
export class EditorialModule {}
