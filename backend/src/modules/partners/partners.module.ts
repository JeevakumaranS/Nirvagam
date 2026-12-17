import { Module } from '@nestjs/common';
import { PartnersService } from './partners.service';
import { PartnersController } from './partners.controller';
import { BusinessContextGuard } from '../../common/guards/business-context.guard';
import { AccountingModule } from '../accounting/accounting.module';

@Module({
  imports: [AccountingModule],
  controllers: [PartnersController],
  providers: [PartnersService, BusinessContextGuard],
  exports: [PartnersService],
})
export class PartnersModule {}
