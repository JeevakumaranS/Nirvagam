import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { PurchasesController } from './purchases.controller';
import { PurchaseCoreService } from './services/purchase-core.service';
import { PurchaseProcurementService } from './services/purchase-procurement.service';
import { PurchaseBillingService } from './services/purchase-billing.service';
import { PurchaseAttachmentsService } from './services/purchase-attachments.service';
import { PurchaseFinancialsReportsService } from './services/purchase-financials-reports.service';
import { PurchaseAdjustmentsService } from './services/purchase-adjustments.service';

@Module({
  imports: [AccountingModule],
  controllers: [PurchasesController],
  providers: [
    PurchaseCoreService,
    PurchaseProcurementService,
    PurchaseBillingService,
    PurchaseAttachmentsService,
    PurchaseFinancialsReportsService,
    PurchaseAdjustmentsService,
  ],
  exports: [
    PurchaseCoreService,
    PurchaseProcurementService,
    PurchaseBillingService,
    PurchaseAttachmentsService,
    PurchaseFinancialsReportsService,
    PurchaseAdjustmentsService,
  ],
})
export class PurchasesModule {}
