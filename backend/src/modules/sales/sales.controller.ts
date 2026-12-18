import { Controller, Get, Post, Patch, Body, Param, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { SalesService } from './sales.service';
import { CreateInvoiceDto, CreateInvoicePaymentDto, ConvertProformaDto, AcknowledgeDeliveryDto, CancelInvoiceDto, ToggleRecurringDto, SettleCreditNoteDto } from './dto/create-invoice.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantResolverGuard } from '../../tenancy/tenant-resolver.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser, InvoiceType, PaginationParams } from '@nirvagam/shared';
import {
  requireBranchScope,
  resolveBranchScope,
  resolveWriteBranchId,
} from '../../common/utils/branch-scope.util';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions, RequirePosPermissions, RequireSalesPermissions } from '../../common/decorators/permissions.decorator';

@ApiTags('Sales & Billing')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantResolverGuard, PermissionsGuard)
@Controller('sales')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Get('tax-context')
  @RequireSalesPermissions('access_sales_billing')
  @ApiOperation({ summary: 'Get the active branch GST registration context' })
  async getTaxContext(@CurrentUser() user: AuthUser) {
    return this.salesService.getTaxContext(user.businessId, user.branchId);
  }

  @Get('pos-tax-context')
  @RequirePosPermissions('access_terminal')
  async getPosTaxContext(@CurrentUser() user: AuthUser) {
    return this.salesService.getTaxContext(user.businessId, user.branchId);
  }

  @Get('invoices')
  @RequireSalesPermissions('access_sales_billing')
  @ApiOperation({ summary: 'List sales invoices' })
  async findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationParams & { shiftId?: string; branchId?: string },
  ) {
    const scope = resolveBranchScope(user, query.branchId);
    const branchId = scope.hasNoBranchAccess
      ? '00000000-0000-0000-0000-000000000000'
      : scope.isHeadOffice
        ? scope.allowedBranchIds[0] || undefined
        : scope.activeBranchId;
    return this.salesService.findAll(user.businessId, branchId, query);
  }

  @Get('pos-invoices')
  @RequirePosPermissions('sales_history')
  async findPosInvoices(@CurrentUser() user: AuthUser, @Query() query: PaginationParams & { shiftId?: string; branchId?: string }) {
    const scope = resolveBranchScope(user, query.branchId);
    const branchId = scope.hasNoBranchAccess
      ? '00000000-0000-0000-0000-000000000000'
      : scope.isHeadOffice
        ? scope.allowedBranchIds[0] || undefined
        : scope.activeBranchId;
    return this.salesService.findAll(user.businessId, branchId, {
      ...query,
      invoiceTypes: ['POS_RECEIPT', 'SALES_RETURN'],
    });
  }

  @Get('invoices/:id')
  @RequireSalesPermissions('access_sales_billing')
  @ApiOperation({ summary: 'Get invoice details with items and journal lines' })
  async findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const scope = resolveBranchScope(user);
    const branchId = scope.hasNoBranchAccess
      ? '00000000-0000-0000-0000-000000000000'
      : scope.isHeadOffice
        ? scope.allowedBranchIds[0] || undefined
        : scope.activeBranchId;
    return this.salesService.findOne(id, user.businessId, branchId);
  }

  @Post('invoices')
  @RequireSalesPermissions('document_create')
  @ApiOperation({ summary: 'Generate tax invoice with automated double-entry posting and stock update' })
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateInvoiceDto) {
    const branchId = resolveWriteBranchId(user, (dto as any)?.branchId);
    return this.salesService.create(
      user.businessId,
      branchId,
      dto
    );
  }

  @Post('pos-checkout')
  @RequirePosPermissions('checkout')
  @ApiOperation({ summary: 'Persist POS checkout through Sales, Inventory and Accounting transaction' })
  async posCheckout(@CurrentUser() user: AuthUser, @Body() dto: CreateInvoiceDto) {
    const branchId = resolveWriteBranchId(user, (dto as any)?.branchId);
    return this.salesService.createPosCheckout(
      user.businessId,
      branchId,
      dto,
      user.permissions.includes('sales_invoice:manual_number') ||
        user.roles.some((role) => ['BUSINESS_OWNER', 'BUSINESS_ADMIN'].includes(role)),
    );
  }

  @Post('pos-return')
  @RequirePosPermissions('process_return')
  async posReturn(@CurrentUser() user: AuthUser, @Body() dto: CreateInvoiceDto) {
    const branchId = resolveWriteBranchId(user, (dto as any)?.branchId);
    return this.salesService.create(user.businessId, branchId, { ...dto, invoiceType: InvoiceType.SALES_RETURN });
  }

  @Post('invoices/:id/payments')
  @RequireSalesPermissions('payment_record')
  @ApiOperation({ summary: 'Record a customer payment against a sales invoice' })
  async recordPayment(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateInvoicePaymentDto
  ) {
    const scope = requireBranchScope(user);
    return this.salesService.recordPayment(user.businessId, scope.isHeadOffice ? undefined : scope.activeBranchId, id, dto);
  }

  @Post('invoices/:id/generate')
  @RequireSalesPermissions('document_create')
  @ApiOperation({ summary: 'Generate an invoice from a recurring invoice template' })
  async generateRecurringInvoice(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const scope = requireBranchScope(user);
    return this.salesService.generateRecurringInvoice(user.businessId, scope.isHeadOffice ? undefined : scope.activeBranchId, id);
  }

  @Post('invoices/:id/issue')
  @RequireSalesPermissions('document_create')
  @ApiOperation({ summary: 'Issue a quotation, estimate, proforma, or sales order without posting accounting or stock' })
  async issueDraftDocument(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const scope = requireBranchScope(user);
    return this.salesService.issueDraftDocument(user.businessId, scope.isHeadOffice ? undefined : scope.activeBranchId, id, user.id);
  }

  @Post('invoices/:id/convert')
  @RequireSalesPermissions('document_create')
  @ApiOperation({ summary: 'Convert a paid Proforma Invoice into a Tax Invoice or Bill of Supply' })
  async convertProforma(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ConvertProformaDto,
  ) {
    const scope = requireBranchScope(user);
    return this.salesService.convertProforma(user.businessId, scope.isHeadOffice ? undefined : scope.activeBranchId, id, dto, user.id);
  }

  @Post('invoices/:id/acknowledge-delivery')
  @RequireSalesPermissions('document_create')
  @ApiOperation({ summary: 'Record delivery acknowledgement for a Delivery Challan' })
  async acknowledgeDelivery(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: AcknowledgeDeliveryDto,
  ) {
    const scope = requireBranchScope(user);
    return this.salesService.acknowledgeDelivery(user.businessId, scope.isHeadOffice ? undefined : scope.activeBranchId, id, dto, user.id);
  }

  @Patch('invoices/:id')
  @RequireSalesPermissions('document_edit')
  @ApiOperation({ summary: 'Update a draft sales document' })
  async updateDraft(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateInvoiceDto,
  ) {
    const scope = requireBranchScope(user);
    return this.salesService.updateDraft(user.businessId, scope.isHeadOffice ? undefined : scope.activeBranchId, id, dto, user.id);
  }

  @Post('invoices/:id/toggle-recurring')
  @RequireSalesPermissions('document_edit')
  @ApiOperation({ summary: 'Activate or deactivate a recurring invoice template' })
  async toggleRecurring(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ToggleRecurringDto,
  ) {
    const scope = requireBranchScope(user);
    return this.salesService.toggleRecurringActive(user.businessId, scope.isHeadOffice ? undefined : scope.activeBranchId, id, dto.active, user.id);
  }

  @Get('invoices/:id/adjustment-summary')
  @RequireSalesPermissions('access_sales_billing')
  @ApiOperation({ summary: 'Get original invoice adjustment summary (credited/debited quantities, amounts, and history)' })
  async getAdjustmentSummary(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const scope = requireBranchScope(user);
    return this.salesService.getAdjustmentSummary(id, user.businessId, scope.isHeadOffice ? undefined : scope.activeBranchId);
  }

  @Post('invoices/:id/settle-credit')
  @RequireSalesPermissions('adjustment_process')
  @ApiOperation({ summary: 'Settle a posted sales credit note via outstanding adjustment, cash/bank refund, or credit balance' })
  async settleCreditNote(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: SettleCreditNoteDto,
  ) {
    const scope = requireBranchScope(user);
    return this.salesService.settleCreditNote(id, user.businessId, scope.isHeadOffice ? undefined : scope.activeBranchId, dto, user.id);
  }

  @Post('invoices/:id/cancel')
  @RequireSalesPermissions('document_cancel')
  @ApiOperation({ summary: 'Cancel invoice and reverse stock and accounting entries' })
  async cancel(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CancelInvoiceDto,
  ) {
    const scope = requireBranchScope(user);
    return this.salesService.cancelInvoice(id, user.businessId, scope.isHeadOffice ? undefined : scope.activeBranchId, user.id, dto.reason);
  }
}
