import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import { ReportsService } from './reports.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantResolverGuard } from '../../tenancy/tenant-resolver.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '@nirvagam/shared';
import { resolveBranchScope, requireBranchScope } from '../../common/utils/branch-scope.util';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';

@ApiTags('Business Analytics & Statutory Reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantResolverGuard, PermissionsGuard)
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  private resolveReportBranchId(user: AuthUser, requestedBranchId?: string): string | undefined {
    const scope = requireBranchScope(user, requestedBranchId);
    if (scope.isHeadOffice) {
      const cleanReq = requestedBranchId?.trim();
      return cleanReq && cleanReq !== 'ALL' ? cleanReq : undefined;
    }
    return scope.activeBranchId;
  }

  @Get('dashboard')
  @ApiOperation({ summary: 'Real-time financial dashboard KPIs, charts, and operational insights' })
  @ApiQuery({ name: 'period', required: false })
  @ApiQuery({ name: 'startDate', required: false })
  @ApiQuery({ name: 'endDate', required: false })
  @ApiQuery({ name: 'granularity', required: false, enum: ['daily', 'weekly', 'monthly'] })
  @ApiQuery({ name: 'branchId', required: false, description: 'Optional branch ID filter (Head Office only)' })
  async getDashboardKpis(
    @CurrentUser() user: AuthUser,
    @Query('period') period?: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('granularity') granularity?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.reportsService.getDashboardKpis(
      user.businessId,
      this.resolveReportBranchId(user, branchId),
      {
        period,
        startDate,
        endDate,
        granularity,
      },
    );
  }

  @Get('dataset')
  @RequirePermissions('report:view', 'report:access_reports')
  @ApiOperation({ summary: 'Live tenant data used by operational reports' })
  async getReportDataset(@CurrentUser() user: AuthUser, @Query('branchId') branchId?: string) {
    return this.reportsService.getReportDataset(
      user.businessId,
      this.resolveReportBranchId(user, branchId),
    );
  }

  @Get('alerts')
  @ApiOperation({ summary: 'Live operational alerts: out of stock, low stock, supplier payables, customer credit dues' })
  async getOperationalAlerts(@CurrentUser() user: AuthUser, @Query('branchId') branchId?: string) {
    return this.reportsService.getOperationalAlerts(
      user.businessId,
      this.resolveReportBranchId(user, branchId),
    );
  }

  @Get('gst')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'GSTR-1 and GSTR-3B tax data breakdown' })
  async getGstReport(@CurrentUser() user: AuthUser, @Query('branchId') branchId?: string) {
    return this.reportsService.getGstReport(
      user.businessId,
      this.resolveReportBranchId(user, branchId),
    );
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
    return this.reportsService.getGstr1Data(user.businessId, {
      month,
      branchId: this.resolveReportBranchId(user, branchId),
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
    return this.reportsService.getGstr3bData(user.businessId, {
      month,
      branchId: this.resolveReportBranchId(user, branchId),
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
    return this.reportsService.getEComplianceList(user.businessId, {
      month,
      branchId: this.resolveReportBranchId(user, branchId),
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
    return this.reportsService.generateEInvoiceIrn(user.businessId, invoiceId, body, this.resolveReportBranchId(user));
  }

  @Post('e-compliance/:invoiceId/irn/cancel')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'Cancel generated E-Invoice IRN' })
  async cancelIrn(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
    @Body() body: { reason?: string },
  ) {
    return this.reportsService.cancelEInvoiceIrn(user.businessId, invoiceId, body?.reason, this.resolveReportBranchId(user));
  }

  @Get('e-compliance/:invoiceId/eway-bills')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'List generated E-Way Bills (including Sample/Mock records) for a document' })
  async getEWayBillsForDocument(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
  ) {
    return this.reportsService.getEWayBillsForDocument(user.businessId, invoiceId, this.resolveReportBranchId(user));
  }

  @Get('e-compliance/eway-bills/:id')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'Get a single E-Way Bill record by ID' })
  async getEWayBillById(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
  ) {
    return this.reportsService.getEWayBillById(user.businessId, id, this.resolveReportBranchId(user));
  }

  @Post('e-compliance/:invoiceId/eway-bill')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'Generate Sample (Mock) or Official E-Way Bill for a posted sales document or delivery challan' })
  async generateEwayBill(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
    @Body()
    body: {
      supplyType?: string;
      subSupplyType?: number;
      fromPincode?: string;
      toPincode?: string;
      transportMode?: string;
      distanceKm?: number;
      vehicleType?: string;
      vehicleNumber?: string;
      transporterId?: string;
      transporterName?: string;
      transDocNo?: string;
      transDocDate?: string;
      generationMode?: 'MOCK' | 'OFFICIAL';
      ewayBillNo?: string;
    },
  ) {
    return this.reportsService.generateEwayBill(user.businessId, invoiceId, body, this.resolveReportBranchId(user));
  }

  @Post('e-compliance/:invoiceId/eway-bill/cancel')
  @RequirePermissions('gst_report:view', 'gst_report:access_reports')
  @ApiOperation({ summary: 'Cancel generated E-Way Bill' })
  async cancelEwayBill(
    @CurrentUser() user: AuthUser,
    @Param('invoiceId') invoiceId: string,
    @Body() body: { reason?: string },
  ) {
    return this.reportsService.cancelEwayBill(user.businessId, invoiceId, body?.reason, this.resolveReportBranchId(user));
  }
}
