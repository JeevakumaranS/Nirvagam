import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService } from '../accounting/accounting.service';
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
  constructor(
    private prisma: PrismaService,
    @Optional() private readonly accountingService?: AccountingService,
  ) {}

  private runInTx<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    if (typeof (this.prisma as any).$transaction === 'function') {
      return (this.prisma as any).$transaction(fn);
    }
    return fn(this.prisma);
  }

  private assertAccountingAccessForOpeningBalance(user?: AuthUser) {
    if (!user) return;
    const roles = user.roles || [];
    const perms = user.permissions || [];
    const hasRole = roles.some((r) =>
      ['SUPER_ADMIN', 'BUSINESS_OWNER', 'BUSINESS_ADMIN', 'ACCOUNTANT'].includes(r),
    );
    const hasPerm = perms.some(
      (p) =>
        p === '*:*' ||
        p.startsWith('accounting:') ||
        p.startsWith('books:') ||
        p === 'partner:opening_balance',
    );
    if (!hasRole && !hasPerm) {
      throw new ForbiddenException(
        'Only users with accounting access can set or edit opening balances',
      );
    }
  }

  private resolveSignedOpeningBalance(
    rawAmount: unknown,
    rawType: unknown,
    partyType: 'CUSTOMER' | 'SUPPLIER',
  ): number {
    if (rawAmount === undefined || rawAmount === null || rawAmount === '') return 0;
    const num = Number(rawAmount);
    if (!Number.isFinite(num) || num < 0) {
      throw new BadRequestException('Opening balance must be a non-negative number');
    }
    if (num > 999999999999.99) {
      throw new BadRequestException('Opening balance exceeds maximum allowed limit');
    }
    if (Math.abs(Math.round(num * 100) - num * 100) > 1e-6) {
      throw new BadRequestException('Opening balance can have at most 2 decimal places');
    }
    const rounded = Number(num.toFixed(2));
    if (rounded === 0) return 0;
    const typeUpper = String(rawType || 'DUE').toUpperCase();
    const isAdvance =
      typeUpper === 'ADVANCE' ||
      (partyType === 'CUSTOMER' && typeUpper === 'CR') ||
      (partyType === 'SUPPLIER' && typeUpper === 'DR');
    return isAdvance ? -rounded : rounded;
  }

  private resolveOpeningBalanceDate(rawDate?: string): Date {
    if (!rawDate) {
      const now = new Date();
      return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    }
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException('Invalid opening balance as-of date');
    }
    return parsed;
  }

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
          payments: {
            where: { type: 'CUSTOMER_RECEIPT' },
            select: { amount: true, allocations: { select: { amount: true } } },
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
      const unallocatedReceipts = (c.payments || []).reduce((sum, p) => {
        const alloc = (p.allocations || []).reduce((s, a) => s + Number(a.amount || 0), 0);
        return sum + Math.max(0, Number(p.amount || 0) - alloc);
      }, 0);
      const outstandingBalance =
        Number(c.openingBalance || 0) + (totalBilled - totalPaid) - unallocatedReceipts;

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

    const signedOpening = this.resolveSignedOpeningBalance(
      dto.openingBalance,
      dto.openingBalanceType,
      'CUSTOMER',
    );
    if (signedOpening !== 0) {
      this.assertAccountingAccessForOpeningBalance(user);
    }
    const openingDate = this.resolveOpeningBalanceDate(dto.openingBalanceDate);

    return this.runInTx(async (tx) => {
      const created = await tx.customer.create({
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
          openingBalance: signedOpening,
        },
      });
      if (signedOpening !== 0 && this.accountingService?.syncPartnerOpeningBalanceJournal) {
        await this.accountingService.syncPartnerOpeningBalanceJournal(tx, {
          businessId,
          branchId: created.branchId,
          partyType: 'CUSTOMER',
          partyId: created.id,
          partyName: created.name,
          signedAmount: signedOpening,
          asOfDate: openingDate,
          actorId: user?.id,
        });
      }
      return created;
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

    const hasOpeningChange =
      dto.openingBalance !== undefined ||
      dto.openingBalanceType !== undefined ||
      dto.openingBalanceDate !== undefined;
    const nextSignedOpening =
      dto.openingBalance !== undefined
        ? this.resolveSignedOpeningBalance(
            dto.openingBalance,
            dto.openingBalanceType,
            'CUSTOMER',
          )
        : Number(customer.openingBalance || 0);
    if (
      hasOpeningChange &&
      Math.abs(nextSignedOpening - Number(customer.openingBalance || 0)) > 0.005
    ) {
      this.assertAccountingAccessForOpeningBalance(user);
    }
    const openingDate = this.resolveOpeningBalanceDate(dto.openingBalanceDate);

    return this.runInTx(async (tx) => {
      const updated = await tx.customer.update({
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
          ...(dto.openingBalance !== undefined ? { openingBalance: nextSignedOpening } : {}),
        },
      });
      if (hasOpeningChange && this.accountingService?.syncPartnerOpeningBalanceJournal) {
        await this.accountingService.syncPartnerOpeningBalanceJournal(tx, {
          businessId,
          branchId: updated.branchId,
          partyType: 'CUSTOMER',
          partyId: updated.id,
          partyName: updated.name,
          signedAmount: nextSignedOpening,
          asOfDate: openingDate,
          actorId: user?.id,
        });
      }
      return updated;
    });
  }

  async deleteCustomer(businessId: string, id: string, user?: AuthUser) {
    const existing = await this.prisma.customer.findFirst({
      where: { id, businessId, isActive: true },
    });
    if (!existing) throw new NotFoundException('Customer not found');
    if (user) {
      assertRecordBranchAccess(user, (existing as any).branchId, 'Customer');
    }
    if (Math.abs(Number(existing.openingBalance || 0)) > 0.005) {
      throw new BadRequestException('Cannot delete customer with a non-zero opening balance');
    }
    const [invoiceCount, paymentCount] = await Promise.all([
      this.prisma.salesInvoice.count({ where: { customerId: id } }),
      this.prisma.payment.count({ where: { customerId: id } }),
    ]);
    if (invoiceCount > 0 || paymentCount > 0) {
      throw new BadRequestException('Cannot delete customer with existing invoices or payments');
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
          purchasePayments: {
            where: { status: 'POSTED', isDeleted: false },
            select: { amount: true, allocations: { select: { amount: true } } },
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
      const unallocatedPayments = (s.purchasePayments || []).reduce((sum, p) => {
        const alloc = (p.allocations || []).reduce((s2, a) => s2 + Number(a.amount || 0), 0);
        return sum + Math.max(0, Number(p.amount || 0) - alloc);
      }, 0);
      const outstandingBalance =
        Number(s.openingBalance || 0) + (totalBilled - totalPaid) - unallocatedPayments;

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

    const signedOpening = this.resolveSignedOpeningBalance(
      dto.openingBalance,
      dto.openingBalanceType,
      'SUPPLIER',
    );
    if (signedOpening !== 0) {
      this.assertAccountingAccessForOpeningBalance(user);
    }
    const openingDate = this.resolveOpeningBalanceDate(dto.openingBalanceDate);

    return this.runInTx(async (tx) => {
      const created = await tx.supplier.create({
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
          openingBalance: signedOpening,
        },
      });
      if (signedOpening !== 0 && this.accountingService?.syncPartnerOpeningBalanceJournal) {
        await this.accountingService.syncPartnerOpeningBalanceJournal(tx, {
          businessId,
          branchId: created.branchId,
          partyType: 'SUPPLIER',
          partyId: created.id,
          partyName: created.name,
          signedAmount: signedOpening,
          asOfDate: openingDate,
          actorId: user?.id,
        });
      }
      return created;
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

    const hasOpeningChange =
      dto.openingBalance !== undefined ||
      dto.openingBalanceType !== undefined ||
      dto.openingBalanceDate !== undefined;
    const nextSignedOpening =
      dto.openingBalance !== undefined
        ? this.resolveSignedOpeningBalance(
            dto.openingBalance,
            dto.openingBalanceType,
            'SUPPLIER',
          )
        : Number(supplier.openingBalance || 0);
    if (
      hasOpeningChange &&
      Math.abs(nextSignedOpening - Number(supplier.openingBalance || 0)) > 0.005
    ) {
      this.assertAccountingAccessForOpeningBalance(user);
    }
    const openingDate = this.resolveOpeningBalanceDate(dto.openingBalanceDate);

    return this.runInTx(async (tx) => {
      const updated = await tx.supplier.update({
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
          ...(dto.openingBalance !== undefined ? { openingBalance: nextSignedOpening } : {}),
        },
      });
      if (hasOpeningChange && this.accountingService?.syncPartnerOpeningBalanceJournal) {
        await this.accountingService.syncPartnerOpeningBalanceJournal(tx, {
          businessId,
          branchId: updated.branchId,
          partyType: 'SUPPLIER',
          partyId: updated.id,
          partyName: updated.name,
          signedAmount: nextSignedOpening,
          asOfDate: openingDate,
          actorId: user?.id,
        });
      }
      return updated;
    });
  }

  async deleteSupplier(businessId: string, id: string, user?: AuthUser) {
    const existing = await this.prisma.supplier.findFirst({
      where: { id, businessId, isActive: true },
    });
    if (!existing) throw new NotFoundException('Supplier not found');
    if (user) {
      assertRecordBranchAccess(user, (existing as any).branchId, 'Supplier');
    }
    if (Math.abs(Number(existing.openingBalance || 0)) > 0.005) {
      throw new BadRequestException('Cannot delete supplier with a non-zero opening balance');
    }
    const [invoiceCount, paymentCount] = await Promise.all([
      this.prisma.purchaseInvoice.count({ where: { supplierId: id } }),
      this.prisma.purchasePayment.count({ where: { supplierId: id, isDeleted: false } }),
    ]);
    if (invoiceCount > 0 || paymentCount > 0) {
      throw new BadRequestException('Cannot delete supplier with existing purchase bills or payments');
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
