import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantResolverGuard } from '../../tenancy/tenant-resolver.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '@nirvagam/shared';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';

@ApiTags('Business Analytics & Statutory Reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantResolverGuard, PermissionsGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('dashboard')
  @ApiOperation({ summary: 'Real-time financial dashboard KPIs, charts, and operational insights' })
  @ApiQuery({ name: 'period', required: false })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  @ApiQuery({ name: 'granularity', required: false, enum: ['daily', 'weekly', 'monthly'] })
  async getDashboardKpis(
    @CurrentUser() user: AuthUser,
    @Query('period') period?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('granularity') granularity?: string,
  ) {
    const isBusinessOwner = user.roles?.some((role) =>
      ['BUSINESS_OWNER', 'SUPER_ADMIN'].includes(role),
    );
    return this.reportsService.getDashboardKpis(user.businessId, user.branchId, {
      period,
      startDate,
      endDate,
      granularity,
    }, isBusinessOwner ? undefined : user.id);
  }

  @Get('dataset')
  @RequirePermissions('report:view', 'report:access_reports')
  @ApiOperation({ summary: 'Live tenant data used by operational reports' })
  async getReportDataset(@CurrentUser() user: AuthUser) {
    const isBusinessOwner = user.roles?.some((role) =>
      ['BUSINESS_OWNER', 'SUPER_ADMIN'].includes(role),
    );
    return this.reportsService.getReportDataset(
      user.businessId,
      isBusinessOwner ? undefined : user.branchId,
    );
  }

  @Get('alerts')
  @ApiOperation({ summary: 'Live operational alerts: out of stock, low stock, supplier payables, customer credit dues' })
  async getOperationalAlerts(@CurrentUser() user: AuthUser) {
    return this.reportsService.getOperationalAlerts(user.businessId, user.branchId);
  }

  @Get('gst')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'GSTR-1 and GSTR-3B tax data breakdown' })
  async getGstReport(@CurrentUser() user: AuthUser) {
    return this.reportsService.getGstReport(user.businessId, user.branchId);
  }

  @Get('gstr1')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'GSTR-1 data preparation tables, validation checks, and JSON payload' })
  @ApiQuery({ name: 'month', required: false, description: 'YYYY-MM period (default current month)' })
  @ApiQuery({ name: 'branchId', required: false, description: 'Optional branch ID filter' })
  async getGstr1Data(
    @CurrentUser() user: AuthUser,
    @Query('month') month?: string,
    @Query('branchId') branchId?: string,
  ) {
    const isBusinessOwner = user.roles?.some((role) =>
      ['BUSINESS_OWNER', 'SUPER_ADMIN'].includes(role),
    );
    return this.reportsService.getGstr1Data(user.businessId, {
      month,
      branchId: isBusinessOwner ? branchId || undefined : user.branchId,
    });
  }

  @Get('gstr3b')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'GSTR-3B summary, ITC eligibility, Rule 88A tax set-off, and JSON payload' })
  @ApiQuery({ name: 'month', required: false, description: 'YYYY-MM period (default current month)' })
  @ApiQuery({ name: 'branchId', required: false, description: 'Optional branch ID filter' })
  async getGstr3bData(
    @CurrentUser() user: AuthUser,
    @Query('month') month?: string,
    @Query('branchId') branchId?: string,
  ) {
    const isBusinessOwner = user.roles?.some((role) =>
      ['BUSINESS_OWNER', 'SUPER_ADMIN'].includes(role),
    );
    return this.reportsService.getGstr3bData(user.businessId, {
      month,
      branchId: isBusinessOwner ? branchId || undefined : user.branchId,
    });
  }

  @Get('e-compliance')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'E-Invoice (IRN) and E-Way Bill compliance register for a return period' })
  async getEComplianceList(
    @CurrentUser() user: AuthUser,
    @Query('month') month?: string,
    @Query('branchId') branchId?: string,
  ) {
    const isBusinessOwner = user.roles?.some((role) =>
      ['BUSINESS_OWNER', 'SUPER_ADMIN'].includes(role),
    );
    return this.reportsService.getEComplianceList(user.businessId, {
      month,
      branchId: isBusinessOwner ? branchId || undefined : user.branchId,
    });
  }

  @Post('e-compliance/:invoiceId/irn')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'Generate or record NIC E-Invoice IRN for a posted sales document' })
  async generateIrn(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
    @Body() body: { irn?: string; ackNo?: string },
  ) {
    return this.reportsService.generateEInvoiceIrn(user.businessId, invoiceId, body);
  }

  @Post('e-compliance/:invoiceId/irn/cancel')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'Cancel generated E-Invoice IRN' })
  async cancelIrn(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
    @Body() body: { reason?: string },
  ) {
    return this.reportsService.cancelEInvoiceIrn(user.businessId, invoiceId, body?.reason);
  }

  @Post('e-compliance/:invoiceId/eway-bill')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'Generate or record E-Way Bill for a posted sales document' })
  async generateEwayBill(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
    @Body()
    body: {
      transportMode?: string;
      distanceKm?: number;
      vehicleNumber?: string;
      transporterId?: string;
      transporterName?: string;
      ewayBillNo?: string;
    },
  ) {
    return this.reportsService.generateEwayBill(user.businessId, invoiceId, body);
  }

  @Post('e-compliance/:invoiceId/eway-bill/cancel')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'Cancel generated E-Way Bill' })
  async cancelEwayBill(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
    @Body() body: { reason?: string },
  ) {
    return this.reportsService.cancelEwayBill(user.businessId, invoiceId, body?.reason);
  }
}
