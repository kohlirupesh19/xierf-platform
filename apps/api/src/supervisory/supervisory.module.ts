import { Global, Module } from '@nestjs/common';
import { SupervisoryController } from './supervisory.controller';
import { SupervisoryService } from './supervisory.service';

@Global()
@Module({
  controllers: [SupervisoryController],
  providers: [SupervisoryService],
  exports: [SupervisoryService],
})
export class SupervisoryModule {}
