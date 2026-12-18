import { AccountGroup, BusinessType, IndustryType, PrismaClient as TenantPrismaClient } from '@prisma/tenant-client';

export const PERMISSION_RESOURCES = [
  'business', 'branch', 'user', 'role', 'customer', 'supplier', 'product', 'inventory',
  'sales_invoice', 'quotation', 'sales_order', 'credit_note', 'purchase_invoice',
  'purchase_order', 'debit_note', 'payment', 'expense', 'accounting', 'journal_entry',
  'financial_period', 'stock_adjustment', 'pos', 'gst_report', 'report',
  'settings', 'subscription',
];

export const PERMISSION_ACTIONS = [
  'view', 'create', 'edit', 'delete', 'approve', 'cancel', 'export', 'print', 'access_reports',
];

export const MODULE_FEATURE_PERMISSIONS: Record<string, { label: string; features: string[] }> = {
  pos: {
    label: 'POS',
    features: [
      'access_terminal', 'checkout', 'hold_bill', 'customer_create', 'barcode_scan',
      'print_receipt', 'sales_history', 'process_return', 'manage_shift', 'manage_settings',
    ],
  },
  accounting: {
    label: 'Accounting',
    features: [
      'access_accounting', 'export_print', 'account_create', 'financial_year_create',
      'opening_balance_manage', 'entry_create', 'payables_pay', 'entry_edit',
      'entry_delete', 'entry_reverse', 'entry_approve',
    ],
  },
  inventory: {
    label: 'Inventory',
    features: [
      'access_inventory', 'product_create', 'product_edit', 'product_delete',
      'stock_adjust', 'stock_transfer', 'stock_import_export',
    ],
  },
  sales: {
    label: 'Sales & Billing',
    features: [
      'access_sales_billing', 'document_create', 'document_edit', 'document_cancel',
      'payment_record', 'adjustment_process', 'print_export',
    ],
  },
  partners: {
    label: 'Customers & Vendors',
    features: ['access_customers_vendors', 'customers', 'vendors', 'edit', 'delete'],
  },
  purchases: {
    label: 'Purchases & GRN',
    features: [
      'access_purchases', 'direct_purchase_invoice', 'purchase_request', 'purchase_order',
      'goods_received', 'purchase_invoice', 'print_export', 'edit', 'cancel', 'reverse',
    ],
  },
  settings: {
    label: 'Settings',
    features: ['access_settings', 'measurement_units', 'additional_charges', 'invoice_templates'],
  },
  team: {
    label: 'Team Members',
    features: ['access_team_members', 'member_create', 'member_edit', 'member_delete'],
  },
  business_profile: {
    label: 'Business Profile',
    features: ['access_business_profile', 'profile_edit', 'branch_create', 'branch_edit'],
  },
  roles_access: {
    label: 'Roles & Access',
    features: ['access_roles', 'role_create', 'role_edit', 'permission_manage', 'role_delete'],
  },
};

export const DEFAULT_SYSTEM_COA: Array<{
  code: string;
  name: string;
  group: AccountGroup;
  subGroup: string;
  systemKey: string | null;
  isCash: boolean;
  isBank: boolean;
}> = [
  { code: '1000', name: 'Business Bank', group: 'ASSET', subGroup: 'Bank', systemKey: 'BANK_DEFAULT', isCash: false, isBank: true },
  { code: '1010', name: 'Cash on Hand', group: 'ASSET', subGroup: 'Cash', systemKey: 'CASH_DEFAULT', isCash: true, isBank: false },
  { code: '1020', name: 'Inventory', group: 'ASSET', subGroup: 'Inventory', systemKey: 'INVENTORY', isCash: false, isBank: false },
  { code: '1030', name: 'Accounts Receivable', group: 'ASSET', subGroup: 'AR', systemKey: 'AR_CONTROL', isCash: false, isBank: false },
  { code: '1051', name: 'Input CGST', group: 'ASSET', subGroup: 'Input GST', systemKey: 'INPUT_CGST', isCash: false, isBank: false },
  { code: '1052', name: 'Input SGST', group: 'ASSET', subGroup: 'Input GST', systemKey: 'INPUT_SGST', isCash: false, isBank: false },
  { code: '1053', name: 'Input IGST', group: 'ASSET', subGroup: 'Input GST', systemKey: 'INPUT_IGST', isCash: false, isBank: false },
  { code: '2010', name: 'Accounts Payable', group: 'LIABILITY', subGroup: 'AP', systemKey: 'AP_CONTROL', isCash: false, isBank: false },
  { code: '2015', name: 'GRN Clearing / Accrual', group: 'LIABILITY', subGroup: 'GRN Clearing', systemKey: 'GRN_CLEARING', isCash: false, isBank: false },
  { code: '2020', name: 'Supplier Advances', group: 'ASSET', subGroup: 'Advances', systemKey: 'SUPPLIER_ADVANCE', isCash: false, isBank: false },
  { code: '2021', name: 'Output CGST', group: 'LIABILITY', subGroup: 'GST Payable', systemKey: 'OUTPUT_CGST', isCash: false, isBank: false },
  { code: '2022', name: 'Output SGST', group: 'LIABILITY', subGroup: 'GST Payable', systemKey: 'OUTPUT_SGST', isCash: false, isBank: false },
  { code: '2023', name: 'Output IGST', group: 'LIABILITY', subGroup: 'GST Payable', systemKey: 'OUTPUT_IGST', isCash: false, isBank: false },
  { code: '3010', name: "Owner's Capital", group: 'EQUITY', subGroup: 'Capital', systemKey: 'OWNER_CAPITAL', isCash: false, isBank: false },
  { code: '3020', name: 'Retained Earnings', group: 'EQUITY', subGroup: 'Retained Earnings', systemKey: 'RETAINED_EARNINGS', isCash: false, isBank: false },
  { code: '3030', name: 'Owner Drawings', group: 'EQUITY', subGroup: 'Drawings', systemKey: 'OWNER_DRAWINGS', isCash: false, isBank: false },
  { code: '3040', name: 'Current Year Profit / Loss', group: 'EQUITY', subGroup: 'Current Year', systemKey: 'CURRENT_YEAR_PROFIT_LOSS', isCash: false, isBank: false },
  { code: '4010', name: 'Sales Revenue', group: 'INCOME', subGroup: 'Sales', systemKey: 'SALES_REVENUE', isCash: false, isBank: false },
  { code: '4015', name: 'Sales Returns', group: 'INCOME', subGroup: 'Sales', systemKey: 'SALES_RETURN', isCash: false, isBank: false },
  { code: '4020', name: 'Service Income', group: 'INCOME', subGroup: 'Service Income', systemKey: 'SERVICE_INCOME', isCash: false, isBank: false },
  { code: '4030', name: 'Freight Charges', group: 'INCOME', subGroup: 'Other Income', systemKey: 'FREIGHT_CHARGES', isCash: false, isBank: false },
  { code: '5010', name: 'Cost of Goods Sold (COGS)', group: 'EXPENSE', subGroup: 'COGS', systemKey: 'COGS', isCash: false, isBank: false },
  { code: '5020', name: 'Purchase Expenses', group: 'EXPENSE', subGroup: 'Purchases', systemKey: 'PURCHASES', isCash: false, isBank: false },
  { code: '5025', name: 'Purchase Price Variance', group: 'EXPENSE', subGroup: 'Purchases', systemKey: 'PURCHASE_VARIANCE', isCash: false, isBank: false },
  { code: '5030', name: 'Purchase Discounts', group: 'INCOME', subGroup: 'Other Income', systemKey: 'DISCOUNT_RECEIVED', isCash: false, isBank: false },
  { code: '5040', name: 'Freight Inward', group: 'EXPENSE', subGroup: 'Transport', systemKey: 'FREIGHT_INWARD', isCash: false, isBank: false },
  { code: '5050', name: 'Electricity Charges', group: 'EXPENSE', subGroup: 'Electricity', systemKey: 'ELECTRICITY', isCash: false, isBank: false },
  { code: '5045', name: 'Freight Outward', group: 'EXPENSE', subGroup: 'Indirect Expense', systemKey: null, isCash: false, isBank: false },
  { code: '5060', name: 'Inventory Write-Off', group: 'EXPENSE', subGroup: 'Inventory', systemKey: 'INVENTORY_WRITE_OFF', isCash: false, isBank: false },
  { code: '5090', name: 'Round-off Account', group: 'EXPENSE', subGroup: 'Other Expenses', systemKey: 'ROUNDING', isCash: false, isBank: false },
  { code: 'SYS_PURCHASE_RETURN', name: 'Purchase Return', group: 'EXPENSE', subGroup: 'Direct Expense', systemKey: 'PURCHASE_RETURN', isCash: false, isBank: false },
];

export const DEFAULT_TAX_RATES = [
  { name: 'GST 0%', rate: 0, cgst: 0, sgst: 0, igst: 0, isDefault: false },
  { name: 'GST 5%', rate: 5, cgst: 2.5, sgst: 2.5, igst: 5, isDefault: false },
  { name: 'GST 12%', rate: 12, cgst: 6, sgst: 6, igst: 12, isDefault: false },
  { name: 'GST 18%', rate: 18, cgst: 9, sgst: 9, igst: 18, isDefault: true },
  { name: 'GST 28%', rate: 28, cgst: 14, sgst: 14, igst: 28, isDefault: false },
];

export const DEFAULT_UNITS = [
  { name: 'Pieces', symbol: 'PCS', quantityType: 'WHOLE', decimalPlaces: 0, isDefault: true, showInQuickSelect: true },
  { name: 'Numbers', symbol: 'NOS', quantityType: 'WHOLE', decimalPlaces: 0, isDefault: false, showInQuickSelect: true },
  { name: 'Kilograms', symbol: 'KG', quantityType: 'DECIMAL', decimalPlaces: 3, isDefault: false, showInQuickSelect: false },
  { name: 'Grams', symbol: 'GM', quantityType: 'DECIMAL', decimalPlaces: 3, isDefault: false, showInQuickSelect: false },
  { name: 'Litres', symbol: 'LTR', quantityType: 'DECIMAL', decimalPlaces: 3, isDefault: false, showInQuickSelect: true },
  { name: 'Millilitres', symbol: 'ML', quantityType: 'DECIMAL', decimalPlaces: 2, isDefault: false, showInQuickSelect: false },
  { name: 'Metres', symbol: 'MTR', quantityType: 'DECIMAL', decimalPlaces: 3, isDefault: false, showInQuickSelect: true },
  { name: 'Box', symbol: 'BOX', quantityType: 'WHOLE', decimalPlaces: 0, isDefault: false, showInQuickSelect: true },
  { name: 'Bundle', symbol: 'BDL', quantityType: 'WHOLE', decimalPlaces: 0, isDefault: false, showInQuickSelect: false },
  { name: 'Pairs', symbol: 'PRS', quantityType: 'WHOLE', decimalPlaces: 0, isDefault: false, showInQuickSelect: false },
];

export const DEFAULT_DOCUMENT_SERIES = [
  { documentType: 'TAX_INVOICE', prefix: 'INV-' },
  { documentType: 'CREDIT_NOTE', prefix: 'CN-' },
  { documentType: 'DEBIT_NOTE', prefix: 'DN-' },
  { documentType: 'QUOTATION', prefix: 'QUO-' },
  { documentType: 'SALES_ORDER', prefix: 'SO-' },
  { documentType: 'DELIVERY_CHALLAN', prefix: 'DC-' },
  { documentType: 'PO', prefix: 'PO-' },
  { documentType: 'GRN', prefix: 'GRN-' },
  { documentType: 'PI', prefix: 'PI-' },
  { documentType: 'PR', prefix: 'PR-' },
  { documentType: 'PAYMENT', prefix: 'PAY-' },
];

export const DEFAULT_ADDITIONAL_CHARGES = ['Freight Charges', 'Packing Charges', 'Loading & Unloading', 'Insurance'];

export interface TenantSeedBranchInput {
  code: string;
  name: string;
  isHeadOffice: boolean;
  gstin?: string | null;
  pan?: string | null;
  email?: string | null;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  district?: string | null;
  state: string;
  stateCode: string;
  pincode: string;
}

export interface TenantSeedInput {
  tenantId: string;
  legalName: string;
  tradeName: string;
  businessType: BusinessType;
  industry: IndustryType;
  cin?: string | null;
  pan?: string | null;
  gstin?: string | null;
  logoUrl?: string | null;
  digitalSignatureUrl?: string | null;
  currency?: string;
  addressLine1: string;
  addressLine2?: string | null;
  city: string;
  district?: string | null;
  state: string;
  stateCode: string;
  jurisdiction?: string | null;
  pincode: string;
  invoicePrefix?: string;
  enabledModules?: unknown[];
  taxSettings?: Record<string, unknown>;
  branches: TenantSeedBranchInput[];
  ownerEmail: string;
  ownerPasswordHash: string;
  ownerFirstName: string;
  ownerLastName: string;
  requirePasswordChange?: boolean;
}

export interface TenantSeedResult {
  businessId: string;
  defaultBranchId: string;
  ownerUserId: string;
  rolesSeeded: number;
  permissionsSeeded: number;
  coaAccountsSeeded: number;
}

function currentFinancialYearRange(fiscalYearStartMonth = 4) {
  const now = new Date();
  const startMonthIdx = Math.max(0, Math.min(11, fiscalYearStartMonth - 1));
  const startYear =
    now.getUTCMonth() >= startMonthIdx ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const start = new Date(Date.UTC(startYear, startMonthIdx, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(startYear, startMonthIdx + 12, 0, 23, 59, 59, 999));
  const endYear = end.getUTCFullYear();
  const name = startYear === endYear ? `FY ${startYear}` : `FY ${startYear}-${endYear}`;
  return { name, start, end, startMonthIdx };
}

/**
 * Idempotent tenant seed using TenantPrismaClient.
 * Seeds ONLY operational defaults (business, branches, roles/permissions, COA,
 * GST tax rates, units, fiscal year, document series, default settings).
 * Never copies pothys business data (customers, products, invoices, etc.).
 */
export async function seedTenantData(
  prisma: TenantPrismaClient,
  input: TenantSeedInput,
): Promise<TenantSeedResult> {
  const configuredFyMonth = Number(
    (input.taxSettings as Record<string, unknown> | undefined)?.fiscalYearStartMonth ?? 4,
  );
  const fy = currentFinancialYearRange(
    Number.isInteger(configuredFyMonth) && configuredFyMonth >= 1 && configuredFyMonth <= 12
      ? configuredFyMonth
      : 4,
  );

  let business = await prisma.business.findFirst({ where: { tenantId: input.tenantId } });
  if (!business) {
    business = await prisma.business.create({
      data: {
        tenantId: input.tenantId,
        legalName: input.legalName.trim(),
        tradeName: input.tradeName.trim(),
        businessType: input.businessType,
        industry: input.industry,
        cin: input.cin?.trim().toUpperCase() || null,
        pan: input.pan?.trim().toUpperCase() || null,
        logoUrl: input.logoUrl || null,
        signatureUrl: input.digitalSignatureUrl || null,
        currency: input.currency?.trim().toUpperCase() || 'INR',
        addressLine1: input.addressLine1.trim(),
        addressLine2: input.addressLine2?.trim() || null,
        city: input.city.trim(),
        district: input.district?.trim() || null,
        state: input.state.trim(),
        stateCode: input.stateCode.trim(),
        jurisdiction: input.jurisdiction?.trim() || null,
        pincode: input.pincode.trim(),
        enabledModules: (input.enabledModules || []) as any,
        taxSettings: (input.taxSettings || {}) as any,
        isActive: true,
      },
    });
  }

  // Upsert branches (Head Office first)
  const orderedBranches = [...input.branches].sort((a, b) => Number(b.isHeadOffice) - Number(a.isHeadOffice));
  let defaultBranchId = '';
  const createdBranchIds: string[] = [];

  for (const b of orderedBranches) {
    const code = b.code.trim().toUpperCase();
    const branch = await prisma.branch.upsert({
      where: { businessId_code: { businessId: business.id, code } },
      update: { updatedAt: new Date() },
      create: {
        businessId: business.id,
        name: b.name.trim(),
        code,
        isHeadOffice: b.isHeadOffice,
        gstin: b.gstin?.trim().toUpperCase() || null,
        pan: b.pan?.trim().toUpperCase() || null,
        email: b.email?.trim().toLowerCase() || null,
        addressLine1: b.addressLine1.trim(),
        addressLine2: b.addressLine2?.trim() || null,
        city: b.city.trim(),
        district: b.district?.trim() || null,
        state: b.state.trim(),
        stateCode: b.stateCode.trim(),
        pincode: b.pincode.trim(),
      },
    });
    createdBranchIds.push(branch.id);
    if (!defaultBranchId || b.isHeadOffice) {
      defaultBranchId = branch.id;
    }

    // Seed Chart of Accounts per branch
    for (const acc of DEFAULT_SYSTEM_COA) {
      await prisma.chartOfAccount.upsert({
        where: { branchId_code: { branchId: branch.id, code: acc.code } },
        update: { systemKey: acc.systemKey, isSystem: true, isActive: true },
        create: {
          businessId: business.id,
          branchId: branch.id,
          code: acc.code,
          name: acc.name,
          group: acc.group,
          subGroup: acc.subGroup,
          systemKey: acc.systemKey,
          isCash: acc.isCash,
          isBank: acc.isBank,
          description: 'System account provisioned for accounting mappings',
          isSystem: true,
          isActive: true,
        },
      });
    }

    // Seed DocumentSequence & DocumentNumberSeries per branch
    await prisma.documentSequence.upsert({
      where: {
        businessId_branchId_documentType: {
          businessId: business.id,
          branchId: branch.id,
          documentType: 'TAX_INVOICE',
        },
      },
      update: {},
      create: {
        businessId: business.id,
        branchId: branch.id,
        documentType: 'TAX_INVOICE',
        prefix: input.invoicePrefix?.trim() || 'INV-',
        nextNumber: 1001,
        padding: 4,
      },
    });

    for (const series of DEFAULT_DOCUMENT_SERIES) {
      const prefix =
        series.documentType === 'TAX_INVOICE' && input.invoicePrefix?.trim()
          ? input.invoicePrefix.trim()
          : series.prefix;
      await prisma.documentNumberSeries.upsert({
        where: {
          businessId_branchId_documentType: {
            businessId: business.id,
            branchId: branch.id,
            documentType: series.documentType,
          },
        },
        update: {},
        create: {
          businessId: business.id,
          branchId: branch.id,
          documentType: series.documentType,
          prefix,
          currentNumber: 1,
          padding: 4,
          resetPeriod: 'YEAR',
        },
      });
    }
  }

  // Seed AccountingSettings (pointing to Head Office system accounts)
  const hoCoas = await prisma.chartOfAccount.findMany({
    where: { businessId: business.id, branchId: defaultBranchId, isActive: true },
    select: { id: true, systemKey: true },
  });
  const accountMappings: Record<string, string> = {};
  const mappingKeys = new Set([
    'AR_CONTROL', 'AP_CONTROL', 'INVENTORY', 'SALES_REVENUE', 'SERVICE_INCOME',
    'COGS', 'PURCHASES', 'INPUT_CGST', 'INPUT_SGST', 'INPUT_IGST',
    'OUTPUT_CGST', 'OUTPUT_SGST', 'OUTPUT_IGST', 'RETAINED_EARNINGS',
  ]);
  for (const c of hoCoas) {
    if (c.systemKey && mappingKeys.has(c.systemKey)) {
      accountMappings[c.systemKey] = c.id;
    }
  }
  await prisma.accountingSettings.upsert({
    where: { businessId: business.id },
    update: {},
    create: {
      businessId: business.id,
      accountMappings: accountMappings as any,
      defaultCashAccountId: hoCoas.find((c) => c.systemKey === 'CASH_DEFAULT')?.id || null,
      defaultBankAccountId: hoCoas.find((c) => c.systemKey === 'BANK_DEFAULT')?.id || null,
    },
  });

  await prisma.purchaseSettings.upsert({
    where: { businessId: business.id },
    update: {},
    create: { businessId: business.id },
  });

  // FiscalPeriods (12 monthly periods) & FinancialYear
  let financialYear = await prisma.financialYear.findFirst({
    where: { businessId: business.id, name: fy.name },
  });
  if (!financialYear) {
    financialYear = await prisma.financialYear.create({
      data: {
        businessId: business.id,
        name: fy.name,
        startDate: fy.start,
        endDate: fy.end,
        isActive: true,
      },
    });
  }
  const fyStartYear = fy.start.getUTCFullYear();
  for (let i = 0; i < 12; i++) {
    const mDate = new Date(Date.UTC(fyStartYear, fy.startMonthIdx + i, 1));
    const mEnd = new Date(Date.UTC(fyStartYear, fy.startMonthIdx + i + 1, 0, 23, 59, 59, 999));
    const monthLabel = mDate.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    await prisma.fiscalPeriod.upsert({
      where: { businessId_name: { businessId: business.id, name: monthLabel } },
      update: {},
      create: {
        businessId: business.id,
        financialYearId: financialYear.id,
        name: monthLabel,
        startDate: mDate,
        endDate: mEnd,
        isLocked: false,
        isActive: true,
      },
    });
  }

  // GST registration (if provided)
  if (input.gstin?.trim()) {
    const gstin = input.gstin.trim().toUpperCase();
    const existingGst = await prisma.gstRegistration.findFirst({
      where: { businessId: business.id, gstin },
    });
    if (!existingGst) {
      await prisma.gstRegistration.create({
        data: {
          businessId: business.id,
          gstin,
          legalName: input.legalName.trim(),
          state: input.state.trim(),
          stateCode: input.stateCode.trim(),
          isDefault: true,
        },
      });
    }
  }

  // Tax Rates (idempotent by businessId + name)
  for (const tr of DEFAULT_TAX_RATES) {
    const existing = await prisma.taxRate.findFirst({
      where: { businessId: business.id, name: tr.name },
    });
    if (!existing) {
      await prisma.taxRate.create({
        data: {
          businessId: business.id,
          name: tr.name,
          rate: tr.rate,
          cgstRate: tr.cgst,
          sgstRate: tr.sgst,
          igstRate: tr.igst,
          isDefault: tr.isDefault,
          isActive: true,
        },
      });
    }
  }

  // Units (idempotent by businessId + symbol)
  for (const u of DEFAULT_UNITS) {
    await prisma.unit.upsert({
      where: { businessId_symbol: { businessId: business.id, symbol: u.symbol } },
      update: {},
      create: {
        businessId: business.id,
        name: u.name,
        symbol: u.symbol,
        quantityType: u.quantityType,
        decimalPlaces: u.decimalPlaces,
        isDefault: u.isDefault,
        isQuickSelect: u.showInQuickSelect,
        isSystem: true,
        isActive: true,
      },
    });
  }

  // Additional Charges
  for (const chargeName of DEFAULT_ADDITIONAL_CHARGES) {
    await prisma.purchaseAdditionalCharge.upsert({
      where: { businessId_name: { businessId: business.id, name: chargeName } },
      update: {},
      create: { businessId: business.id, name: chargeName, isActive: true },
    });
  }

  // Permissions (resource x action + module feature permissions)
  const permissionIds: string[] = [];
  for (const resource of PERMISSION_RESOURCES) {
    for (const action of PERMISSION_ACTIONS) {
      const p = await prisma.permission.upsert({
        where: { resource_action: { resource, action } },
        update: { description: `Permission to ${action} ${resource}` },
        create: { resource, action, description: `Permission to ${action} ${resource}` },
      });
      permissionIds.push(p.id);
    }
  }
  for (const [resource, cfg] of Object.entries(MODULE_FEATURE_PERMISSIONS)) {
    for (const feature of cfg.features) {
      const p = await prisma.permission.upsert({
        where: { resource_action: { resource, action: feature } },
        update: { description: `${cfg.label}: ${feature.replace(/_/g, ' ')}` },
        create: { resource, action: feature, description: `${cfg.label}: ${feature.replace(/_/g, ' ')}` },
      });
      permissionIds.push(p.id);
    }
  }

  // Roles (BUSINESS_OWNER gets all permissions)
  let ownerRole = await prisma.role.findFirst({
    where: { businessId: null, name: 'BUSINESS_OWNER' },
  });
  if (!ownerRole) {
    ownerRole = await prisma.role.create({
      data: {
        businessId: null,
        name: 'BUSINESS_OWNER',
        description: 'Tenant business owner',
        isSystem: true,
      },
    });
  }
  for (const permissionId of permissionIds) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: ownerRole.id, permissionId } },
      update: {},
      create: { roleId: ownerRole.id, permissionId },
    });
  }

  // Owner user
  const email = input.ownerEmail.trim().toLowerCase();
  let ownerUser = await prisma.user.findUnique({ where: { email } });
  if (!ownerUser) {
    ownerUser = await prisma.user.create({
      data: {
        tenantId: input.tenantId,
        email,
        passwordHash: input.ownerPasswordHash,
        mustChangePassword: input.requirePasswordChange ?? true,
        firstName: input.ownerFirstName,
        lastName: input.ownerLastName,
        isActive: true,
        memberType: 'BUSINESS_OWNER',
        status: 'ACTIVE',
      },
    });
  }

  await prisma.branch.update({
    where: { id: defaultBranchId },
    data: { ownerId: ownerUser.id },
  });

  await prisma.userBranchAssignment.upsert({
    where: { userId_branchId: { userId: ownerUser.id, branchId: defaultBranchId } },
    update: { isDefault: true },
    create: { userId: ownerUser.id, branchId: defaultBranchId, isDefault: true },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: ownerUser.id, roleId: ownerRole.id } },
    update: {},
    create: { userId: ownerUser.id, roleId: ownerRole.id },
  });

  return {
    businessId: business.id,
    defaultBranchId,
    ownerUserId: ownerUser.id,
    rolesSeeded: 1,
    permissionsSeeded: permissionIds.length,
    coaAccountsSeeded: DEFAULT_SYSTEM_COA.length * createdBranchIds.length,
  };
}
