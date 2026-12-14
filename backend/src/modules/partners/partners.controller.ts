import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiResponse } from '@nestjs/swagger';
import { PartnersService } from './partners.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { TenantResolverGuard } from '../../tenancy/tenant-resolver.guard';
import { BusinessContextGuard } from '../../common/guards/business-context.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { AuthUser, PaginationParams } from '@nirvagam/shared';
import { PermissionsGuard } from '../../common/guards/permissions.guard';
import { RequirePermissions, RequirePosPermissions, RequirePartnersPermissions } from '../../common/decorators/permissions.decorator';

@ApiTags('Customers & Suppliers')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantResolverGuard, BusinessContextGuard, PermissionsGuard)
@Controller()
export class PartnersController {
  constructor(private readonly partnersService: PartnersService) {}

  @Get('customers')
  @RequirePartnersPermissions('customers')
  @ApiOperation({ summary: 'List customers with receivables and outstanding balances' })
  async findCustomers(@CurrentUser() user: AuthUser, @Query() query: PaginationParams) {
    return this.partnersService.findCustomers(user.businessId, query);
  }

  @Get('customers/pos')
  @RequirePosPermissions('access_terminal')
  async findPosCustomers(@CurrentUser() user: AuthUser, @Query() query: PaginationParams) {
    return this.partnersService.findCustomers(user.businessId, query);
  }

  @Post('customers')
  @RequirePartnersPermissions('customers')
  @ApiOperation({ summary: 'Register a new customer' })
  async createCustomer(@CurrentUser() user: AuthUser, @Body() dto: CreateCustomerDto) {
    return this.partnersService.createCustomer(user.businessId, dto);
  }

  @Post('customers/pos')
  @RequirePosPermissions('customer_create')
  async createPosCustomer(@CurrentUser() user: AuthUser, @Body() dto: CreateCustomerDto) {
    return this.partnersService.createCustomer(user.businessId, dto);
  }

  @Patch('customers/:id')
  @RequirePartnersPermissions('edit')
  @ApiOperation({ summary: 'Update a customer' })
  async updateCustomer(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCustomerDto,
  ) {
    return this.partnersService.updateCustomer(user.businessId, id, dto);
  }

  @Delete('customers/:id')
  @RequirePartnersPermissions('delete')
  @ApiOperation({ summary: 'Deactivate a customer' })
  async deleteCustomer(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.partnersService.deleteCustomer(user.businessId, id);
  }

  @Get('suppliers')
  @RequirePartnersPermissions('vendors')
  @ApiOperation({ summary: 'List suppliers with payables and outstanding balances' })
  async findSuppliers(@CurrentUser() user: AuthUser, @Query() query: PaginationParams) {
    return this.partnersService.findSuppliers(user.businessId, query);
  }

  @Post('suppliers')
  @RequirePartnersPermissions('vendors')
  @ApiOperation({ summary: 'Register a new vendor/supplier' })
  async createSupplier(@CurrentUser() user: AuthUser, @Body() dto: CreateSupplierDto) {
    return this.partnersService.createSupplier(user.businessId, dto);
  }

  @Patch('suppliers/:id')
  @RequirePartnersPermissions('edit')
  @ApiOperation({ summary: 'Update a supplier' })
  async updateSupplier(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
  ) {
    return this.partnersService.updateSupplier(user.businessId, id, dto);
  }

  @Delete('suppliers/:id')
  @RequirePartnersPermissions('delete')
  @ApiOperation({ summary: 'Deactivate a supplier' })
  async deleteSupplier(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.partnersService.deleteSupplier(user.businessId, id);
  }
}
