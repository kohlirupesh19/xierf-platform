import { Global, Module } from '@nestjs/common';
import { SupervisoryController } from './supervisory.controller';
import { SupervisoryService } from './supervisory.service';
import { VolumeBundleService } from './volume-bundle.service';

@Global()
@Module({
  controllers: [SupervisoryController],
  providers: [SupervisoryService, VolumeBundleService],
  exports: [SupervisoryService],
})
export class SupervisoryModule {}
