import { Global, Module } from '@nestjs/common';
import { AccessChangeService } from './access-change.service';

@Global()
@Module({
  providers: [AccessChangeService],
  exports: [AccessChangeService],
})
export class AccessEventsModule {}
