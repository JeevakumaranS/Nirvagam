import { Controller, ForbiddenException, Get, Post, Body, Query, UseGuards, Patch, Delete, Param } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { ProductsService } from './products.service';
import { CreateProductDto } from './dto/create-product.dto';
import { CreateUnitDto, UpdateUnitDto } from './dto/create-unit.dto';
import { CreateTaxRateDto, UpdateTaxRateDto } from './dto/tax-rate.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantResolverGuard } from '../../tenancy/tenant-resolver.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  assertRecordBranchAccess,
  resolveBranchScope,
} from '../../common/utils/branch-scope.util';
import { AuthUser, PaginationParams, UserRoleName } from '@nirvagam/shared';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequireAnyPermissions, RequirePermissions, RequirePosPermissions, RequireInventoryPermissions } from '../../common/decorators/permissions.decorator';

@ApiTags('Products & Inventory')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantResolverGuard, PermissionsGuard)
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @RequireInventoryPermissions('access_inventory')
  @ApiOperation({ summary: 'List all products with stock balances and valuation' })
  @ApiResponse({ status: 200, description: 'Paginated product list' })
  async findAll(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationParams & { sortBy?: string; sortOrder?: 'asc' | 'desc'; branchId?: string },
  ) {
    return this.productsService.findAll(user.businessId, query, undefined, user);
  }

  private resolveScopedBranchId(user: AuthUser, requestedBranchId?: string): string | undefined {
    const scope = resolveBranchScope(user, requestedBranchId);
    if (scope.hasNoBranchAccess) {
      throw new ForbiddenException('No branch is assigned to your account. Contact your administrator.');
    }
    if (scope.isHeadOffice) {
      return scope.allowedBranchIds.length === 1 ? scope.allowedBranchIds[0] : undefined;
    }
    return scope.activeBranchId;
  }

  @Get('pos-catalog')
  @RequirePosPermissions('access_terminal')
  async posCatalog(@CurrentUser() user: AuthUser, @Query() query: PaginationParams & { branchId?: string }) {
    const branchId = this.resolveScopedBranchId(user, query.branchId);
    return this.productsService.findAll(user.businessId, query, branchId, user);
  }

  @Get(':id/last-purchase')
  @RequireAnyPermissions('inventory:access_inventory', 'purchases:access_purchases', 'purchases:invoice_create')
  @ApiOperation({ summary: 'Get last purchase rate, date, supplier, qty, unit and GST % for a product or variant' })
  async getLastPurchase(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('supplierId') supplierId?: string,
  ) {
    return this.productsService.getLastPurchase(user.businessId, id, supplierId, user);
  }

  @Get(':id')
  @RequireInventoryPermissions('access_inventory')
  @ApiOperation({ summary: 'Get a single product by ID' })
  async findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.productsService.findOne(user.businessId, id, user);
  }

  @Post()
  @RequireInventoryPermissions('product_create')
  @ApiOperation({ summary: 'Create product, default variant and opening stock' })
  @ApiResponse({ status: 201, description: 'Product created' })
  async create(@CurrentUser() user: AuthUser, @Body() dto: CreateProductDto) {
    if (
      dto.openingStock &&
      dto.openingStock > 0 &&
      !user.roles.includes(UserRoleName.SUPER_ADMIN)
    ) {
      const requiredPermissions = ['inventory:stock_adjust'];
      const userPermissions = user.permissions || [];
      const missingPermissions = requiredPermissions.filter(
        (permission) => !userPermissions.includes(permission)
      );
      if (missingPermissions.length > 0) {
        throw new ForbiddenException(
          `Missing required permissions: ${missingPermissions.join(', ')}`
        );
      }
    }

    return this.productsService.create(user.businessId, user.branchId, dto, user);
  }

  @Patch(':id')
  @RequireInventoryPermissions('product_edit')
  async update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: Partial<CreateProductDto>) {
    return this.productsService.updateProduct(user.businessId, id, dto, user);
  }

  @Delete(':id')
  @RequireInventoryPermissions('product_delete')
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.productsService.removeProduct(user.businessId, id, user);
  }

  @Get('meta/units')
  @RequireAnyPermissions('inventory:access_inventory', 'settings:measurement_units')
  @ApiOperation({ summary: 'Get measurement units' })
  async getUnits(@CurrentUser() user: AuthUser, @Query('activeOnly') activeOnly?: string) {
    return this.productsService.getUnits(user.businessId, activeOnly === 'true');
  }

  @Get('meta/categories')
  @RequireInventoryPermissions('access_inventory')
  @ApiOperation({ summary: 'Get product categories' })
  async getCategories(@CurrentUser() user: AuthUser) {
    return this.productsService.getCategories(user.businessId);
  }

  @Post('meta/categories')
  @RequireInventoryPermissions('product_create')
  async createCategory(@CurrentUser() user: AuthUser, @Body() dto: any) { return this.productsService.createCategory(user.businessId, dto); }

  @Post('meta/units')
  @RequireAnyPermissions('inventory:product_create', 'settings:measurement_units')
  async createUnit(@CurrentUser() user: AuthUser, @Body() dto: CreateUnitDto) {
    return this.productsService.createUnit(user.businessId, dto);
  }

  @Patch('meta/units/:id')
  @RequireAnyPermissions('inventory:product_edit', 'settings:measurement_units')
  async updateUnit(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateUnitDto) {
    return this.productsService.updateUnit(user.businessId, id, dto);
  }

  @Delete('meta/units/:id')
  @RequireAnyPermissions('inventory:product_delete', 'settings:measurement_units')
  async deleteUnit(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.productsService.deleteUnit(user.businessId, id);
  }

  @Patch('meta/units/:id/toggle')
  @RequireAnyPermissions('inventory:product_edit', 'settings:measurement_units')
  @ApiOperation({ summary: 'Enable or disable a measurement unit for the tenant' })
  async toggleUnit(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: { isActive: boolean }) {
    return this.productsService.toggleUnit(user.businessId, id, Boolean(dto.isActive));
  }

  @Get('meta/tax-rates')
  @RequireInventoryPermissions('access_inventory')
  @ApiOperation({ summary: 'Get configured tax rates' })
  async getTaxRates(@CurrentUser() user: AuthUser, @Query('activeOnly') activeOnly?: string) {
    return this.productsService.getTaxRates(user.businessId, activeOnly !== 'false');
  }

  @Get('inventory/overview')
  @RequireInventoryPermissions('access_inventory')
  async overview(@CurrentUser() user: AuthUser, @Query('branchId') requestedBranchId?: string) {
    const branchId = this.resolveScopedBranchId(user, requestedBranchId);
    return this.productsService.overview(user.businessId, branchId);
  }

  @Get('inventory/branches')
  @RequireInventoryPermissions('access_inventory')
  async inventoryBranches(@CurrentUser() user: AuthUser) {
    return this.productsService.branches(user.businessId, user);
  }

  @Get('inventory/variants')
  @RequireInventoryPermissions('access_inventory')
  async inventoryVariants(@CurrentUser() user: AuthUser, @Query('branchId') requestedBranchId?: string) {
    const branchId = this.resolveScopedBranchId(user, requestedBranchId);
    return this.productsService.inventoryVariants(user.businessId, branchId);
  }

  @Get('inventory/balances')
  @RequireInventoryPermissions('access_inventory')
  async balances(@CurrentUser() user: AuthUser, @Query() query: PaginationParams & { branchId?: string }) {
    const branchId = this.resolveScopedBranchId(user, query.branchId);
    return this.productsService.balancesPage(user.businessId, query, branchId);
  }

  @Get('inventory/movements')
  @RequireInventoryPermissions('access_inventory')
  async movements(
    @CurrentUser() user: AuthUser,
    @Query() query: PaginationParams & { branchId?: string },
    @Query('transfersOnly') transfersOnly?: string,
  ) {
    const branchId = this.resolveScopedBranchId(user, query.branchId);
    return this.productsService.movementsPage(user.businessId, query, transfersOnly === 'true', branchId);
  }

  @Post('inventory/operations')
  @RequireInventoryPermissions('stock_adjust')
  async operation(@CurrentUser() user: AuthUser, @Body() dto: any) { return this.productsService.stockOperation(user.businessId, user.id, dto, user); }

  @Post('inventory/transfers')
  @RequireInventoryPermissions('stock_transfer')
  async transfer(@CurrentUser() user: AuthUser, @Body() dto: any) {
    const scope = resolveBranchScope(user);
    if (!scope.isHeadOffice) {
      throw new ForbiddenException('Only Head Office users can initiate inter-branch stock transfers');
    }
    return this.productsService.transfer(user.businessId, user.id, dto, user);
  }
}
