import { Controller, Get, Param, Post, Body, Query, UploadedFile, UseGuards, UseInterceptors, Res, BadRequestException } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantResolverGuard } from '../../tenancy/tenant-resolver.guard';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions, RequireInventoryPermissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '@nirvagam/shared';
import { ImportExportService } from './import-export.service';

@UseGuards(JwtAuthGuard, TenantResolverGuard, PermissionsGuard)
@Controller('import-export')
export class ImportExportController {
  constructor(private readonly service: ImportExportService) {}

  @Get('adapters')
  @RequireInventoryPermissions('access_inventory')
  adapters() { return this.service.adapters(); }

  @Get('templates/:operation')
  @RequireInventoryPermissions('access_inventory')
  template(@CurrentUser() user: AuthUser, @Param('operation') operation: string, @Res() response: Response) {
    const result = this.service.template(user, operation);
    return result.then((file) => {
      response.setHeader('Content-Type', file.contentType);
      response.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
      return response.send(file.body);
    });
  }

  @Post('inventory/catalog/validate')
  @RequireInventoryPermissions('stock_import_export')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  validateCatalog(@CurrentUser() user: AuthUser, @UploadedFile() file: { originalname: string; size: number; buffer: Buffer }) {
    return this.validateFile(user, 'catalog', file);
  }

  @Post('inventory/movements/validate')
  @RequireInventoryPermissions('stock_import_export')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  validateMovements(@CurrentUser() user: AuthUser, @UploadedFile() file: { originalname: string; size: number; buffer: Buffer }) {
    return this.validateFile(user, 'movements', file);
  }

  @Post('inventory/transfers/validate')
  @RequireInventoryPermissions('stock_import_export')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024, files: 1 } }))
  validateTransfers(@CurrentUser() user: AuthUser, @UploadedFile() file: { originalname: string; size: number; buffer: Buffer }) {
    return this.validateFile(user, 'transfers', file);
  }

  private validateFile(user: AuthUser, operation: string, file: { originalname: string; size: number; buffer: Buffer }) {
    if (!file) throw new BadRequestException('An Excel (.xlsx) file is required');
    return this.service.validate(user, operation, file);
  }

  @Post(':id/confirm')
  @RequireInventoryPermissions('stock_import_export')
  confirm(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { mode?: string; allowPartial?: boolean }) {
    return this.service.confirm(user, id, body);
  }

  @Post(':id/cancel')
  @RequireInventoryPermissions('stock_import_export')
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) { return this.service.cancel(user, id); }

  @Post(':id/retry')
  @RequireInventoryPermissions('stock_import_export')
  retry(@CurrentUser() user: AuthUser, @Param('id') id: string) { return this.service.retry(user, id); }

  @Get('jobs')
  @RequireInventoryPermissions('access_inventory')
  jobs(@CurrentUser() user: AuthUser, @Query('page') page?: string, @Query('limit') limit?: string) { return this.service.jobs(user, Number(page) || 1, Number(limit) || 20); }

  @Get('jobs/:id')
  @RequireInventoryPermissions('access_inventory')
  job(@CurrentUser() user: AuthUser, @Param('id') id: string) { return this.service.job(user, id); }

  @Get('jobs/:id/errors')
  @RequireInventoryPermissions('access_inventory')
  errors(@CurrentUser() user: AuthUser, @Param('id') id: string, @Res() response: Response) {
    return this.service.errorReport(user, id).then((result) => {
      response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      response.setHeader('Content-Disposition', `attachment; filename="import-errors-${id}.xlsx"`);
      return response.send(result);
    });
  }

}
