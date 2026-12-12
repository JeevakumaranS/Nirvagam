import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, UserRoleName } from '@nirvagam/shared';
import { ForbiddenException } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions, RequireAccountingPermissions } from '../../common/decorators/permissions.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { TenantResolverGuard } from '../../tenancy/tenant-resolver.guard';
import { BooksService } from './books.service';

@ApiTags('Accounting Books & Vouchers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantResolverGuard, PermissionsGuard)
@Controller('books')
export class BooksController {
  constructor(private readonly booksService: BooksService) {}

  private assertAccountingFeature(user: AuthUser, feature: string) {
    if (
      user.roles.includes(UserRoleName.SUPER_ADMIN) ||
      user.roles.includes(UserRoleName.BUSINESS_OWNER) ||
      (user.permissions.includes('accounting:access_accounting') && user.permissions.includes(`accounting:${feature}`))
    ) return;
    throw new ForbiddenException(`Missing required accounting permission: ${feature}`);
  }

  @Get('receipts')
  @RequirePermissions('accounting:view')
  @ApiOperation({ summary: 'List money-in receipt vouchers' })
  async listReceipts(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.booksService.listReceipts(user.businessId, user.branchId, query);
  }

  @Post('receipts')
  @RequireAccountingPermissions('entry_create')
  @ApiOperation({ summary: 'Create a money-in receipt voucher' })
  async createReceipt(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.booksService.createReceipt(user.businessId, user.branchId, user.id, body);
  }

  @Get('payments')
  @RequirePermissions('accounting:view')
  @ApiOperation({ summary: 'List money-out payment & transfer vouchers' })
  async listPayments(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.booksService.listPayments(user.businessId, user.branchId, query);
  }

  @Post('payments')
  @ApiOperation({ summary: 'Create a money-out payment or fund transfer voucher' })
  async createPayment(@CurrentUser() user: AuthUser, @Body() body: any) {
    this.assertAccountingFeature(user, body?.paymentType === 'SUPPLIER_PAYMENT' ? 'payables_pay' : 'entry_create');
    return this.booksService.createPayment(user.businessId, user.branchId, user.id, body);
  }

  @Post('vouchers/:id/reverse')
  @RequireAccountingPermissions('entry_reverse')
  @ApiOperation({ summary: 'Reverse a posted voucher without deleting it' })
  async reverseVoucher(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.booksService.reverseVoucher(user.businessId, user.branchId, user.id, id);
  }

  @Get('vouchers/:id')
  @RequirePermissions('accounting:view')
  @ApiOperation({ summary: 'Get voucher details with ledger lines' })
  async getVoucher(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.booksService.getVoucherById(user.businessId, id);
  }

  @Get('open-invoices')
  @RequirePermissions('accounting:view')
  async getOpenInvoices(@CurrentUser() user: AuthUser, @Query('customerId') customerId?: string) {
    return this.booksService.getOpenInvoices(user.businessId, customerId);
  }

  @Get('open-bills')
  @RequirePermissions('accounting:view')
  async getOpenBills(@CurrentUser() user: AuthUser, @Query('supplierId') supplierId?: string) {
    return this.booksService.getOpenBills(user.businessId, supplierId);
  }
}
