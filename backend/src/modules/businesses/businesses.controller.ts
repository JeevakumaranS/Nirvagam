import { Controller, Get, Post, Put, Patch, Delete, Body, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { BusinessesService } from './businesses.service';
import { CreateBusinessDto } from './dto/create-business.dto';
import { UpdateBusinessDto } from './dto/update-business.dto';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { UpdateInvoiceTemplateDto } from './dto/update-invoice-template.dto';
import {
  ImportInvoiceTemplateDto,
  PreviewInvoiceTemplateDto,
  UpdateCustomInvoiceTemplateMetadataDto,
} from './dto/import-invoice-template.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantResolverGuard } from '../../tenancy/tenant-resolver.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser } from '@nirvagam/shared';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequireAnyPermissions, RequirePermissions } from '../../common/decorators/permissions.decorator';

@ApiTags('Businesses & Branches')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantResolverGuard, PermissionsGuard)
@Controller('businesses')
export class BusinessesController {
  constructor(private readonly businessesService: BusinessesService) {}

  @Get()
  @RequireAnyPermissions('business:view', 'business_profile:access_business_profile')
  @ApiOperation({ summary: 'List all businesses belonging to current tenant' })
  @ApiResponse({ status: 200, description: 'List of businesses' })
  async findAll(@CurrentUser() user: AuthUser) {
    return this.businessesService.findAll(user.tenantId, user);
  }

  @Post()
  @RequirePermissions('business:create')
  @ApiOperation({ summary: 'Create a new business legal entity' })
  @ApiResponse({ status: 201, description: 'Business created' })
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateBusinessDto) {
    return this.businessesService.create(user.tenantId, dto);
  }

  @Get(':id')
  @RequireAnyPermissions('business:view', 'business_profile:access_business_profile')
  @ApiOperation({ summary: 'Get business details by ID' })
  @ApiResponse({ status: 200, description: 'Business details' })
  async findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.businessesService.findOne(user.tenantId, id, user);
  }

  @Put(':id')
  @RequireAnyPermissions('business:edit', 'business_profile:profile_edit')
  @ApiOperation({ summary: 'Update business details' })
  @ApiResponse({ status: 200, description: 'Business updated' })
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateBusinessDto
  ) {
    return this.businessesService.update(user.tenantId, id, dto, user);
  }

  @Get(':id/invoice-template')
  @RequireAnyPermissions('business:view', 'settings:invoice_templates')
  async getInvoiceTemplate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.businessesService.getInvoiceTemplate(user.tenantId, id);
  }

  @Post(':id/invoice-template/preview')
  @RequireAnyPermissions('business:edit', 'settings:invoice_templates')
  async previewInvoiceTemplate(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: PreviewInvoiceTemplateDto,
  ) {
    return this.businessesService.previewInvoiceTemplate(user.tenantId, id, dto);
  }

  @Post(':id/invoice-template/custom')
  @RequireAnyPermissions('business:edit', 'settings:invoice_templates')
  async importCustomInvoiceTemplate(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: ImportInvoiceTemplateDto,
  ) {
    return this.businessesService.importCustomInvoiceTemplate(user.tenantId, id, dto);
  }

  @Patch(':id/invoice-template/custom/:templateId')
  @RequireAnyPermissions('business:edit', 'settings:invoice_templates')
  async updateCustomInvoiceTemplateMetadata(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('templateId') templateId: string,
    @Body() dto: UpdateCustomInvoiceTemplateMetadataDto,
  ) {
    return this.businessesService.updateCustomInvoiceTemplateMetadata(
      user.tenantId,
      id,
      templateId,
      dto,
    );
  }

  @Delete(':id/invoice-template/custom/:templateId')
  @RequireAnyPermissions('business:edit', 'settings:invoice_templates')
  async deleteCustomInvoiceTemplate(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('templateId') templateId: string,
  ) {
    return this.businessesService.deleteCustomInvoiceTemplate(
      user.tenantId,
      id,
      templateId,
    );
  }

  @Put(':id/invoice-template')
  @RequireAnyPermissions('business:edit', 'settings:invoice_templates')
  async updateInvoiceTemplate(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateInvoiceTemplateDto,
  ) {
    return this.businessesService.updateInvoiceTemplate(user.tenantId, id, dto.templateId);
  }

  @Get(':id/branches')
  @RequireAnyPermissions('branch:view', 'business_profile:access_business_profile')
  @ApiOperation({ summary: 'List all branches for a business' })
  @ApiResponse({ status: 200, description: 'List of branches' })
  async findBranches(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.businessesService.findBranches(user.tenantId, id, user);
  }

  @Post(':id/branches')
  @RequireAnyPermissions('branch:create', 'business_profile:branch_create')
  @ApiOperation({ summary: 'Create a new branch for a business' })
  @ApiResponse({ status: 201, description: 'Branch created' })
  async createBranch(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateBranchDto
  ) {
    return this.businessesService.createBranch(user.tenantId, id, dto, user);
  }

  @Put(':id/branches/:branchId')
  @RequireAnyPermissions('branch:edit', 'business_profile:branch_edit')
  @ApiOperation({ summary: 'Update a branch configuration' })
  @ApiResponse({ status: 200, description: 'Branch updated' })
  async updateBranch(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('branchId') branchId: string,
    @Body() dto: UpdateBranchDto
  ) {
    return this.businessesService.updateBranch(user.tenantId, id, branchId, dto, user);
  }
}
