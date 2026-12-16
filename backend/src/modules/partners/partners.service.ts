import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { AuthUser, DocumentStatus, InvoiceType, PaginationParams } from '@nirvagam/shared';
import {
  assertRecordBranchAccess,
  buildBranchWhereFilter,
  resolveBranchScope,
  resolveWriteBranchId,
} from '../../common/utils/branch-scope.util';

@Injectable()
export class PartnersService {
  constructor(private prisma: PrismaService) {}

  // Customers
  async findCustomers(
    businessId: string,
    params: PaginationParams & { branchId?: string },
    user?: AuthUser,
  ) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 50));
    const skip = (page - 1) * limit;
    const branchWhere = user
      ? buildBranchWhereFilter(resolveBranchScope(user, params.branchId))
      : params.branchId
        ? { branchId: params.branchId }
        : {};

    const where: any = {
      businessId,
      ...branchWhere,
      isActive: true,
      NOT: {
        AND: [{ name: 'Walk-in Customer' }, { phone: '0000000000' }],
      },
      ...(params.search && {
        OR: [
          { name: { contains: params.search, mode: 'insensitive' } },
          { companyName: { contains: params.search, mode: 'insensitive' } },
          { phone: { contains: params.search, mode: 'insensitive' } },
          { gstin: { contains: params.search, mode: 'insensitive' } },
        ],
      }),
    };

    const [total, customers] = await Promise.all([
      this.prisma.customer.count({ where }),
      this.prisma.customer.findMany({
        where,
        skip,
        take: limit,
        include: {
          salesInvoices: {
            where: {
              documentStatus: DocumentStatus.POSTED,
              invoiceType: {
                in: [
                  InvoiceType.TAX_INVOICE,
                  InvoiceType.BILL_OF_SUPPLY,
                  InvoiceType.NON_GST,
                  InvoiceType.POS_RECEIPT,
                  InvoiceType.CREDIT_NOTE,
                  InvoiceType.DEBIT_NOTE,
                  InvoiceType.SALES_RETURN,
                ],
              },
            },
            select: {
              invoiceType: true,
              grandTotal: true,
              paidAmount: true,
              deliveryMetadata: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const formatted = customers.map((c) => {
      let totalBilled = 0;
      let totalPaid = 0;
      c.salesInvoices.forEach((inv) => {
        if (
          inv.invoiceType === InvoiceType.CREDIT_NOTE ||
          inv.invoiceType === InvoiceType.SALES_RETURN
        ) {
          const meta =
            inv.deliveryMetadata && typeof inv.deliveryMetadata === 'object'
              ? (inv.deliveryMetadata as Record<string, any>)
              : {};
          const refunded = Number(meta.refundedAmount ?? meta.refundAmount ?? 0);
          const adjusted = Number(meta.adjustedAmount ?? 0);
          const remainingCredit = Math.max(
            0,
            Math.abs(Number(inv.grandTotal || 0)) - refunded - adjusted,
          );
          totalBilled -= remainingCredit;
        } else {
          totalBilled += Number(inv.grandTotal || 0);
          totalPaid += Number(inv.paidAmount || 0);
        }
      });
      const outstandingBalance = Number(c.openingBalance || 0) + (totalBilled - totalPaid);

      return {
        id: c.id,
        branchId: (c as any).branchId,
        name: c.name,
        companyName: c.companyName,
        phone: c.phone,
        email: c.email,
        gstin: c.gstin,
        pan: c.pan,
        billingStreet: c.billingStreet,
        billingCity: c.billingCity,
        billingState: c.billingState,
        billingStateCode: c.billingStateCode,
        billingPincode: c.billingPincode,
        billingAddresses: c.billingAddresses,
        creditLimit: c.creditLimit,
        creditPeriodDays: c.creditPeriodDays,
        openingBalance: c.openingBalance,
        outstandingBalance,
        invoiceCount: c.salesInvoices.length,
        createdAt: c.createdAt,
      };
    });

    const totalPages = Math.ceil(total / limit);

    return {
      data: formatted,
      meta: { total, page, limit, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
    };
  }

  async findOneCustomer(businessId: string, id: string, user?: AuthUser) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, businessId, isActive: true },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }
    if (user) {
      assertRecordBranchAccess(user, (customer as any).branchId, 'Customer');
    }
    return customer;
  }

  async createCustomer(businessId: string, dto: CreateCustomerDto, user?: AuthUser) {
    const branchId = user
      ? resolveWriteBranchId(user, (dto as any).branchId)
      : (dto as any).branchId;
    const existing = await this.prisma.customer.findFirst({
      where: {
        businessId,
        ...(branchId ? { branchId } : {}),
        isActive: true,
        phone: { contains: dto.phone },
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('A customer with this phone number already exists');
    }

    return this.prisma.customer.create({
      data: {
        businessId,
        ...(branchId ? { branchId } : {}),
        name: dto.name,
        companyName: dto.companyName,
        email: dto.email,
        phone: dto.phone,
        gstin: dto.gstin,
        pan: dto.pan,
        billingStreet: dto.billingStreet || '',
        billingCity: dto.billingCity || '',
        billingState: dto.billingState || '',
        billingStateCode: dto.billingStateCode || '',
        billingPincode: dto.billingPincode || '',
        billingAddresses:
          dto.billingAddresses?.map(({ address, state, stateCode, city, pincode }) => ({
            address,
            state,
            stateCode,
            city: city || '',
            pincode: pincode || '',
          })) || [],
        creditLimit: dto.creditLimit || 0,
        creditPeriodDays: dto.creditPeriodDays || 30,
        openingBalance: dto.openingBalance || 0,
      },
    });
  }

  async updateCustomer(businessId: string, id: string, dto: UpdateCustomerDto, user?: AuthUser) {
    const customer = await this.prisma.customer.findFirst({
      where: { id, businessId, isActive: true },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }
    if (user) {
      assertRecordBranchAccess(user, (customer as any).branchId, 'Customer');
    }

    return this.prisma.customer.update({
      where: { id: customer.id },
      data: {
        name: dto.name,
        companyName: dto.companyName,
        email: dto.email,
        phone: dto.phone,
        gstin: dto.gstin === '' ? null : dto.gstin,
        pan: dto.pan === '' ? null : dto.pan,
        billingStreet: dto.billingStreet,
        billingCity: dto.billingCity,
        billingState: dto.billingState,
        billingStateCode: dto.billingStateCode,
        billingPincode: dto.billingPincode,
        billingAddresses: dto.billingAddresses?.map(({ address, state, stateCode, city, pincode }) => ({
          address,
          state,
          stateCode,
          city: city || '',
          pincode: pincode || '',
        })),
        creditLimit: dto.creditLimit,
        creditPeriodDays: dto.creditPeriodDays,
        openingBalance: dto.openingBalance,
      },
    });
  }

  async deleteCustomer(businessId: string, id: string, user?: AuthUser) {
    if (user) {
      const existing = await this.prisma.customer.findFirst({
        where: { id, businessId, isActive: true },
      });
      if (!existing) throw new NotFoundException('Customer not found');
      assertRecordBranchAccess(user, (existing as any).branchId, 'Customer');
    }
    const result = await this.prisma.customer.updateMany({
      where: { id, businessId, isActive: true },
      data: { isActive: false },
    });
    if (result.count === 0) {
      throw new NotFoundException('Customer not found');
    }
    return { success: true };
  }

  // Suppliers
  async findSuppliers(
    businessId: string,
    params: PaginationParams & { branchId?: string },
    user?: AuthUser,
  ) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 50));
    const skip = (page - 1) * limit;
    const branchWhere = user
      ? buildBranchWhereFilter(resolveBranchScope(user, params.branchId))
      : params.branchId
        ? { branchId: params.branchId }
        : {};

    const where: any = {
      businessId,
      ...branchWhere,
      isActive: true,
      NOT: {
        AND: [{ name: 'Walk-in Customer' }, { phone: '0000000000' }],
      },
      ...(params.search && {
        OR: [
          { name: { contains: params.search, mode: 'insensitive' } },
          { companyName: { contains: params.search, mode: 'insensitive' } },
          { phone: { contains: params.search, mode: 'insensitive' } },
          { gstin: { contains: params.search, mode: 'insensitive' } },
        ],
      }),
    };

    const [total, suppliers] = await Promise.all([
      this.prisma.supplier.count({ where }),
      this.prisma.supplier.findMany({
        where,
        skip,
        take: limit,
        include: {
          purchaseInvoices: {
            where: { status: { not: 'CANCELLED' } },
            select: { grandTotal: true, paidAmount: true },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const formatted = suppliers.map((s) => {
      let totalBilled = 0;
      let totalPaid = 0;
      s.purchaseInvoices.forEach((inv) => {
        totalBilled += Number(inv.grandTotal || 0);
        totalPaid += Number(inv.paidAmount || 0);
      });
      const outstandingBalance = Number(s.openingBalance || 0) + (totalBilled - totalPaid);

      return {
        id: s.id,
        branchId: (s as any).branchId,
        name: s.name,
        companyName: s.companyName,
        phone: s.phone,
        email: s.email,
        gstin: s.gstin,
        pan: s.pan,
        addressStreet: s.addressStreet,
        city: s.city,
        state: s.state || undefined,
        stateCode: s.stateCode || s.gstin?.slice(0, 2) || '',
        pincode: s.pincode,
        openingBalance: s.openingBalance,
        outstandingBalance,
        invoiceCount: s.purchaseInvoices.length,
        createdAt: s.createdAt,
      };
    });

    const totalPages = Math.ceil(total / limit);

    return {
      data: formatted,
      meta: { total, page, limit, totalPages, hasNextPage: page < totalPages, hasPrevPage: page > 1 },
    };
  }

  async findOneSupplier(businessId: string, id: string, user?: AuthUser) {
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, businessId, isActive: true },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }
    if (user) {
      assertRecordBranchAccess(user, (supplier as any).branchId, 'Supplier');
    }
    return supplier;
  }

  async createSupplier(businessId: string, dto: CreateSupplierDto, user?: AuthUser) {
    const branchId = user
      ? resolveWriteBranchId(user, (dto as any).branchId)
      : (dto as any).branchId;
    const gstinStateCode = dto.gstin?.trim().slice(0, 2);
    if (gstinStateCode && gstinStateCode !== dto.stateCode) {
      throw new BadRequestException('Supplier state code must match the first two digits of the GSTIN');
    }
    const existing = await this.prisma.supplier.findFirst({
      where: {
        businessId,
        ...(branchId ? { branchId } : {}),
        isActive: true,
        phone: { contains: dto.phone },
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('A supplier with this phone number already exists');
    }

    return this.prisma.supplier.create({
      data: {
        businessId,
        ...(branchId ? { branchId } : {}),
        name: dto.name,
        companyName: dto.companyName,
        email: dto.email,
        phone: dto.phone,
        gstin: dto.gstin,
        pan: dto.pan,
        addressStreet: dto.addressStreet || '',
        city: dto.city || '',
        state: dto.state,
        stateCode: dto.stateCode,
        pincode: dto.pincode || '',
        openingBalance: dto.openingBalance || 0,
      },
    });
  }

  async updateSupplier(businessId: string, id: string, dto: UpdateSupplierDto, user?: AuthUser) {
    const gstinStateCode = dto.gstin?.trim().slice(0, 2);
    if (gstinStateCode && dto.stateCode && gstinStateCode !== dto.stateCode) {
      throw new BadRequestException('Supplier state code must match the first two digits of the GSTIN');
    }
    const supplier = await this.prisma.supplier.findFirst({
      where: { id, businessId, isActive: true },
    });
    if (!supplier) {
      throw new NotFoundException('Supplier not found');
    }
    if (user) {
      assertRecordBranchAccess(user, (supplier as any).branchId, 'Supplier');
    }

    return this.prisma.supplier.update({
      where: { id: supplier.id },
      data: {
        name: dto.name,
        companyName: dto.companyName,
        email: dto.email,
        phone: dto.phone,
        gstin: dto.gstin === '' ? null : dto.gstin,
        pan: dto.pan === '' ? null : dto.pan,
        addressStreet: dto.addressStreet,
        city: dto.city,
        state: dto.state,
        stateCode: dto.stateCode,
        pincode: dto.pincode,
        openingBalance: dto.openingBalance,
      },
    });
  }

  async deleteSupplier(businessId: string, id: string, user?: AuthUser) {
    if (user) {
      const existing = await this.prisma.supplier.findFirst({
        where: { id, businessId, isActive: true },
      });
      if (!existing) throw new NotFoundException('Supplier not found');
      assertRecordBranchAccess(user, (existing as any).branchId, 'Supplier');
    }
    const result = await this.prisma.supplier.updateMany({
      where: { id, businessId, isActive: true },
      data: { isActive: false },
    });
    if (result.count === 0) {
      throw new NotFoundException('Supplier not found');
    }
    return { success: true };
  }
}
