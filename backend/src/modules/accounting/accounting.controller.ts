import { Controller, Get, Post, Body, Query, UseGuards, Param, Patch, Delete, UploadedFile, UseInterceptors, BadRequestException, ForbiddenException, Res } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { AccountingService } from './accounting.service';
import { CreateJournalDto } from './dto/create-journal.dto';
import { CreateAccountDto, CreateExpenseCategoryDto, CreateIncomeCategoryDto, UpdateAccountDto, UpdateCategoryNameDto } from './dto/account.dto';
import { CreateFiscalPeriodDto } from './dto/fiscal-period.dto';
import { ImportBankStatementDto } from './dto/bank-reconciliation.dto';
import { UpdateAccountingSettingsDto } from './dto/accounting-settings.dto';
import { CreateOpeningBalanceDto } from './dto/opening-balance.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantResolverGuard } from '../../tenancy/tenant-resolver.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser, PaginationParams, UserRoleName } from '@nirvagam/shared';
import { requireBranchScope, resolveWriteBranchId } from '../../common/utils/branch-scope.util';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions, RequireAccountingPermissions } from '../../common/decorators/permissions.decorator';

@ApiTags('Accounting')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantResolverGuard, PermissionsGuard)
@Controller('accounting')
export class AccountingController {
  constructor(private readonly accountingService: AccountingService) {}

  private branchScopedQuery(user: AuthUser, query: any = {}) {
    const scope = requireBranchScope(user, query?.branchId);
    if (scope.isHeadOffice) {
      return {
        ...query,
        branchId: scope.allowedBranchIds.length === 1 ? scope.allowedBranchIds[0] : undefined,
      };
    }
    return { ...query, branchId: scope.activeBranchId };
  }

  private assertCanEditManualTransactions(user: AuthUser) {
    if (
      user.roles.includes(UserRoleName.SUPER_ADMIN) ||
      user.roles.includes(UserRoleName.BUSINESS_OWNER) ||
      user.permissions.includes('accounting:entry_edit') || user.permissions.includes('accounting:edit')
    ) {
      return;
    }
    throw new ForbiddenException('Missing required permissions: accounting:edit');
  }

  private assertCanDeleteCategories(user: AuthUser): boolean {
    if (
      user.roles.includes(UserRoleName.SUPER_ADMIN) ||
      user.permissions.includes('accounting:entry_delete') || user.permissions.includes('accounting:delete')
    ) {
      return false;
    }
    if (user.roles.includes(UserRoleName.BUSINESS_OWNER)) {
      return true;
    }
    throw new ForbiddenException('Missing required permissions: accounting:edit');
  }

  private assertCanCreateCategories(user: AuthUser) {
    if (
      user.roles.includes(UserRoleName.SUPER_ADMIN) ||
      user.roles.includes(UserRoleName.BUSINESS_OWNER) ||
      user.permissions.includes('accounting:account_create') || user.permissions.includes('accounting:create')
    ) {
      return;
    }
    throw new ForbiddenException('Missing required permissions: accounting:create');
  }

  private assertCanEditCategories(user: AuthUser) {
    if (
      user.roles.includes(UserRoleName.SUPER_ADMIN) ||
      user.roles.includes(UserRoleName.BUSINESS_OWNER) ||
      user.permissions.includes('accounting:entry_edit') || user.permissions.includes('accounting:edit')
    ) {
      return;
    }
    throw new ForbiddenException('Missing required permissions: accounting:edit');
  }

  @Get('chart-of-accounts')
  @RequirePermissions('accounting:view')
  @ApiOperation({ summary: 'Get Chart of Accounts with real-time net balances' })
  async getChartOfAccounts(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getChartOfAccounts(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('income-categories')
  @RequirePermissions('accounting:view')
  async getIncomeCategories(@CurrentUser() user: AuthUser) {
    return this.accountingService.getIncomeCategories(user.businessId);
  }

  @Post('income-categories/ensure-defaults')
  @RequireAccountingPermissions('account_create')
  async ensureDefaultIncomeCategories(@CurrentUser() user: AuthUser) {
    return this.accountingService.ensureDefaultIncomeCategories(user.businessId, user.id);
  }

  @Post('income-categories')
  async createIncomeCategory(@CurrentUser() user: AuthUser, @Body() dto: CreateIncomeCategoryDto) {
    this.assertCanCreateCategories(user);
    return this.accountingService.createIncomeCategory(user.businessId, dto.name, user.id, dto.description);
  }

  @Get('income-invoices/:id/payments')
  @RequirePermissions('sales_invoice:view')
  async getIncomeInvoicePayments(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const scope = requireBranchScope(user);
    return this.accountingService.getIncomeInvoicePayments(user.businessId, id, scope.isHeadOffice ? undefined : scope.activeBranchId);
  }

  @Post('chart-of-accounts')
  @RequireAccountingPermissions('account_create')
  async createAccount(@CurrentUser() user: AuthUser, @Body() dto: CreateAccountDto) {
    return this.accountingService.createAccount(user.businessId, dto, user.id);
  }

  @Post('expense-categories')
  async createExpenseCategory(@CurrentUser() user: AuthUser, @Body() dto: CreateExpenseCategoryDto) {
    this.assertCanCreateCategories(user);
    return this.accountingService.createExpenseCategory(user.businessId, dto.name, user.id, dto.description);
  }

  @Patch('chart-of-accounts/:id')
  @RequireAccountingPermissions('entry_edit')
  async updateAccount(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateAccountDto) {
    return this.accountingService.updateAccount(user.businessId, id, dto, user.id);
  }

  @Patch('categories/:id')
  async updateCategoryName(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateCategoryNameDto,
  ) {
    this.assertCanEditCategories(user);
    return this.accountingService.updateCategoryName(
      user.businessId,
      id,
      dto.name,
      user.id,
    );
  }

  @Delete('chart-of-accounts/:id')
  async deleteAccount(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const categoryOnly = this.assertCanDeleteCategories(user);
    return this.accountingService.deleteAccount(
      user.businessId,
      id,
      user.id,
      categoryOnly,
    );
  }

  @Delete('categories/:id')
  async deleteCategory(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    this.assertCanDeleteCategories(user);
    return this.accountingService.deleteAccount(
      user.businessId,
      id,
      user.id,
      true,
    );
  }

  @Post('chart-of-accounts/:id/deactivate')
  @RequireAccountingPermissions('entry_edit')
  async deactivateAccount(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.accountingService.setAccountActive(user.businessId, id, false, user.id);
  }

  @Post('chart-of-accounts/:id/activate')
  @RequirePermissions('accounting:edit')
  async activateAccount(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.accountingService.setAccountActive(user.businessId, id, true, user.id);
  }

  @Get('journals')
  @RequirePermissions('accounting:view')
  @ApiOperation({ summary: 'List posted journal entries with debits and credits' })
  async getJournals(@CurrentUser() user: AuthUser, @Query() query: PaginationParams) {
    return this.accountingService.getJournals(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('journals/:id')
  @RequirePermissions('accounting:view')
  async getJournal(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const scope = requireBranchScope(user);
    return this.accountingService.getJournal(user.businessId, id, scope.isHeadOffice ? undefined : scope.activeBranchId);
  }

  @Get('audit-history')
  @RequirePermissions('accounting:view')
  async getAuditHistory(@CurrentUser() user: AuthUser, @Query() query: { entityType?: string; entityId?: string; page?: string; limit?: string }) {
    return this.accountingService.getAuditHistory(user.businessId, query);
  }

  @Patch('journals/:id')
  @RequirePermissions('accounting:edit')
  async updateDraftJournal(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: CreateJournalDto) {
    const scope = requireBranchScope(user);
    const requestedStatus = dto.status || 'DRAFT';
    const canApprove = user.permissions.includes('accounting:entry_approve') || user.permissions.includes('accounting:approve') || user.roles.includes('SUPER_ADMIN');
    const settings = await this.accountingService.getAccountingSettings(user.businessId);
    const effectiveDto = requestedStatus === 'POSTED' && settings.approvalRequired && !canApprove
      ? { ...dto, status: 'PENDING_APPROVAL' as const }
      : dto;
    return this.accountingService.updateDraftJournal(user.businessId, id, effectiveDto, user.id, scope.isHeadOffice ? undefined : scope.activeBranchId);
  }

  @Delete('journals/:id')
  @RequireAccountingPermissions('entry_edit')
  async deleteDraftJournal(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const scope = requireBranchScope(user);
    return this.accountingService.deleteDraftJournal(user.businessId, id, user.id, scope.isHeadOffice ? undefined : scope.activeBranchId);
  }

  @Post('journals')
  @RequireAccountingPermissions('entry_create')
  @ApiOperation({ summary: 'Post manual double-entry journal (enforces Sum(Dr) == Sum(Cr))' })
  async createJournal(@CurrentUser() user: AuthUser, @Body() dto: CreateJournalDto) {
    const requestedStatus = dto.status || 'POSTED';
    const canApprove = user.permissions.includes('accounting:entry_approve') || user.permissions.includes('accounting:approve') || user.roles.includes('SUPER_ADMIN');
    const settings = await this.accountingService.getAccountingSettings(user.businessId);
    const branchId = resolveWriteBranchId(user, dto.branchId);
    const branchScopedDto = { ...dto, branchId };
    const effectiveDto = requestedStatus === 'POSTED' && settings.approvalRequired && !canApprove
      ? { ...branchScopedDto, status: 'PENDING_APPROVAL' as const }
      : branchScopedDto;
    return this.accountingService.createJournal(user.businessId, effectiveDto, user.id);
  }

  @Post('journals/:id/approve')
  @RequireAccountingPermissions('entry_approve')
  async approveJournal(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const scope = requireBranchScope(user);
    return this.accountingService.approveJournal(user.businessId, id, user.id, scope.isHeadOffice ? undefined : scope.activeBranchId);
  }

  @Post('journals/:id/reverse')
  @RequireAccountingPermissions('entry_reverse')
  async reverseJournal(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { reason: string }) {
    const scope = requireBranchScope(user);
    return this.accountingService.reverseJournalById(user.businessId, id, body?.reason || 'Authorized correction', user.id, scope.isHeadOffice ? undefined : scope.activeBranchId);
  }

  @Get('trial-balance')
  @RequirePermissions('report:view', 'report:access_reports')
  @ApiOperation({ summary: 'Compute Trial Balance with balanced check' })
  async getTrialBalance(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getTrialBalance(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('profit-loss')
  @RequirePermissions('report:view', 'report:access_reports')
  @ApiOperation({ summary: 'Compute Profit & Loss statement' })
  async getProfitLoss(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getProfitLoss(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('general-ledger')
  @RequirePermissions('accounting:view')
  @ApiOperation({ summary: 'Get posted account ledger with running balance' })
  async getGeneralLedger(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getGeneralLedger(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('cash-book')
  @RequirePermissions('accounting:view')
  async getCashBook(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getCashBook(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('bank-book')
  @RequirePermissions('accounting:view')
  async getBankBook(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getBankBook(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('receivables')
  @RequirePermissions('accounting:view')
  async getReceivables(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getReceivables(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('payables')
  @RequirePermissions('accounting:view')
  async getPayables(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getPayables(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('purchase-reconciliation')
  @RequirePermissions('accounting:view')
  async getPurchaseReconciliation(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getPurchaseReconciliation(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('party-ledger')
  @RequirePermissions('accounting:view')
  async getPartyLedger(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getPartyLedger(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('balance-sheet')
  @RequirePermissions('report:view', 'report:access_reports')
  async getBalanceSheet(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getBalanceSheet(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('cash-flow')
  @RequirePermissions('report:view', 'report:access_reports')
  async getCashFlow(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getCashFlow(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('bank-reconciliation')
  @RequirePermissions('accounting:view')
  async getBankReconciliation(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getBankReconciliation(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('reconciliation-health')
  @RequirePermissions('report:view', 'report:access_reports')
  async getReconciliationHealth(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getReconciliationHealth(user.businessId, this.branchScopedQuery(user, query));
  }

  @Get('health-check')
  @RequirePermissions('report:view', 'report:access_reports')
  async getAccountingHealthCheck(@CurrentUser() user: AuthUser, @Query() query: any) {
    return this.accountingService.getAccountingHealthCheck(user.businessId, this.branchScopedQuery(user, query));
  }

  @Post('bank-statements')
  @RequirePermissions('accounting:edit')
  async importBankStatement(@CurrentUser() user: AuthUser, @Body() dto: ImportBankStatementDto) {
    const branchId = resolveWriteBranchId(user, dto.branchId);
    return this.accountingService.importBankStatement(user.businessId, { ...dto, branchId }, user.id);
  }

  @Get('bank-statements/template')
  @RequirePermissions('accounting:view')
  async bankStatementTemplate(@Res() response: Response) {
    const file = await this.accountingService.downloadBankStatementTemplate();
    response.setHeader('Content-Type', file.contentType);
    response.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    return response.send(file.body);
  }

  @Post('bank-statements/validate-file')
  @RequirePermissions('accounting:edit')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  async validateBankStatementFile(@CurrentUser() user: AuthUser, @UploadedFile() file: { originalname: string; size: number; buffer: Buffer }, @Body() body: { branchId: string; bankAccountId: string; openingBalance?: string; closingBalance?: string; statementStart?: string; statementEnd?: string }) {
    if (!file) throw new BadRequestException('An .xlsx bank statement file is required');
    const branchId = resolveWriteBranchId(user, body?.branchId);
    return this.accountingService.validateBankStatementFile(user.businessId, file, { ...body, branchId });
  }

  @Post('bank-statements/import-file')
  @RequirePermissions('accounting:edit')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  async importBankStatementFile(@CurrentUser() user: AuthUser, @UploadedFile() file: { originalname: string; size: number; buffer: Buffer }, @Body() body: { branchId: string; bankAccountId: string; openingBalance?: string; closingBalance?: string; mapping?: string; statementStart?: string; statementEnd?: string }) {
    if (!file) throw new BadRequestException('An Excel bank statement file is required');
    const branchId = resolveWriteBranchId(user, body?.branchId);
    return this.accountingService.importBankStatementFile(user.businessId, file, { ...body, branchId }, user.id);
  }

  @Post('bank-statement-lines/:id/match')
  @RequirePermissions('accounting:edit')
  async matchBankStatementLine(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { journalEntryId: string }) {
    return this.accountingService.matchBankStatementLine(user.businessId, id, body.journalEntryId, user.id, user.branchId);
  }

  @Post('bank-statement-lines/:id/unmatch')
  @RequirePermissions('accounting:edit')
  async unmatchBankStatementLine(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.accountingService.unmatchBankStatementLine(user.businessId, id, user.id, user.branchId);
  }

  @Post('bank-statements/:id/finalize')
  @RequirePermissions('accounting:approve')
  async finalizeBankStatement(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.accountingService.setBankStatementStatus(user.businessId, id, 'FINALIZED', user.id, user.branchId);
  }

  @Post('bank-statements/:id/reopen')
  @RequirePermissions('accounting:approve')
  async reopenBankStatement(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.accountingService.setBankStatementStatus(user.businessId, id, 'REOPENED', user.id, user.branchId);
  }

  @Get('fiscal-periods')
  @RequirePermissions('accounting:view')
  async getFiscalPeriods(@CurrentUser() user: AuthUser) {
    return this.accountingService.getFiscalPeriods(user.businessId);
  }

  @Get('context')
  @RequirePermissions('accounting:view')
  async getAccountingContext(@CurrentUser() user: AuthUser) {
    return this.accountingService.getAccountingContext(user.businessId);
  }

  @Get('settings')
  @RequirePermissions('accounting:view')
  async getAccountingSettings(@CurrentUser() user: AuthUser) {
    return this.accountingService.getAccountingSettings(user.businessId);
  }

  @Patch('settings')
  @RequirePermissions('accounting:edit')
  async updateAccountingSettings(@CurrentUser() user: AuthUser, @Body() dto: UpdateAccountingSettingsDto) {
    return this.accountingService.updateAccountingSettings(user.businessId, dto, user.id);
  }

  @Post('fiscal-periods')
  @RequireAccountingPermissions('financial_year_create')
  async createFiscalPeriod(@CurrentUser() user: AuthUser, @Body() dto: CreateFiscalPeriodDto) {
    return this.accountingService.createFiscalPeriod(user.businessId, dto, user.id);
  }

  @Post('fiscal-periods/:id/lock')
  @RequirePermissions('accounting:edit')
  async lockFiscalPeriod(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { reason?: string }) {
    return this.accountingService.setFiscalPeriodLock(user.businessId, id, true, user.id, body?.reason);
  }

  @Post('fiscal-periods/:id/close')
  @RequirePermissions('accounting:edit')
  async closeFiscalYear(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { reason?: string }) {
    return this.accountingService.closeFiscalYear(user.businessId, id, user.id, body?.reason);
  }

  @Post('fiscal-periods/:id/reopen')
  @RequirePermissions('accounting:edit')
  async reopenFiscalPeriod(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { reason?: string }) {
    return this.accountingService.setFiscalPeriodLock(user.businessId, id, false, user.id, body?.reason);
  }

  @Post('financial-years/:id/reopen')
  @RequirePermissions('accounting:approve')
  async reopenFinancialYear(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { reason?: string }) {
    return this.accountingService.reopenFiscalYear(user.businessId, id, user.id, body?.reason);
  }

  @Delete('financial-years/:id')
  @RequirePermissions('accounting:edit')
  async deleteFinancialYear(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.accountingService.deleteFinancialYear(user.businessId, id, user.id);
  }

  @Get('opening-balances')
  @RequireAccountingPermissions('opening_balance_manage')
  async getOpeningBalances(@CurrentUser() user: AuthUser) {
    return this.accountingService.getOpeningBalanceBatches(user.businessId);
  }

  @Post('opening-balances')
  @RequireAccountingPermissions('opening_balance_manage')
  async createOpeningBalance(@CurrentUser() user: AuthUser, @Body() dto: CreateOpeningBalanceDto) {
    return this.accountingService.createOpeningBalance(user.businessId, dto, user.id);
  }

  @Post('opening-balances/:id/finalize')
  @RequireAccountingPermissions('opening_balance_manage')
  async finalizeOpeningBalance(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.accountingService.finalizeOpeningBalance(user.businessId, id, user.id);
  }

  @Patch('expense-transactions/:id')
  async updateExpenseTransaction(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateJournalDto,
  ) {
    this.assertCanEditManualTransactions(user);
    const scope = requireBranchScope(user);
    return this.accountingService.updateExpenseTransaction(user.businessId, id, dto, user.id, scope.isHeadOffice ? undefined : scope.activeBranchId);
  }

  @Delete('expense-transactions/:id')
  async deleteExpenseTransaction(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    this.assertCanEditManualTransactions(user);
    const scope = requireBranchScope(user);
    return this.accountingService.deleteExpenseTransaction(user.businessId, id, user.id, scope.isHeadOffice ? undefined : scope.activeBranchId);
  }

  @Patch('income-transactions/:id')
  async updateIncomeTransaction(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateJournalDto,
  ) {
    this.assertCanEditManualTransactions(user);
    const scope = requireBranchScope(user);
    return this.accountingService.updateIncomeTransaction(user.businessId, id, dto, user.id, scope.isHeadOffice ? undefined : scope.activeBranchId);
  }

  @Delete('income-transactions/:id')
  async deleteIncomeTransaction(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    this.assertCanEditManualTransactions(user);
    const scope = requireBranchScope(user);
    return this.accountingService.deleteIncomeTransaction(user.businessId, id, user.id, scope.isHeadOffice ? undefined : scope.activeBranchId);
  }

  @Get('recurring-incomes')
  @RequirePermissions('accounting:view')
  async getRecurringIncomes(@CurrentUser() user: AuthUser) {
    return this.accountingService.getRecurringIncomes(user.businessId);
  }

  @Post('recurring-incomes')
  @RequirePermissions('accounting:create')
  async createRecurringIncome(@CurrentUser() user: AuthUser, @Body() body: any) {
    return this.accountingService.createRecurringIncome(user.businessId, body, user.id);
  }

  @Patch('recurring-incomes/:id')
  @RequirePermissions('accounting:edit')
  async updateRecurringIncome(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() body: any,
  ) {
    return this.accountingService.updateRecurringIncome(user.businessId, id, body, user.id);
  }

  @Post('recurring-incomes/:id/toggle')
  @RequirePermissions('accounting:edit')
  async toggleRecurringIncome(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.accountingService.toggleRecurringIncome(user.businessId, id, user.id);
  }

  @Delete('recurring-incomes/:id')
  @RequirePermissions('accounting:edit')
  async deleteRecurringIncome(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.accountingService.deleteRecurringIncome(user.businessId, id, user.id);
  }

  @Post('recurring-incomes/:id/generate')
  @RequirePermissions('accounting:create')
  async generateRecurringIncome(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.accountingService.generateRecurringIncome(user.businessId, id, user.id);
  }
}
