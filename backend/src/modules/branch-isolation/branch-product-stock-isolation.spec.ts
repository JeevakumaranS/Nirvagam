import * as fs from 'fs';
import * as path from 'path';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { AuthUser } from '@nirvagam/shared';
import { ProductsController } from '../products/products.controller';
import { ProductsService } from '../products/products.service';

describe('Branch-Scoped Product & Stock Isolation (Cases 1 - 13)', () => {
  const BUSINESS_ID = 'biz-0001';
  const TENANT_ID = 'ten-0001';
  const BRANCH_A = 'branch-aaaa-0001';
  const BRANCH_B = 'branch-bbbb-0002';
  const BRANCH_HO = 'branch-hooo-0000';

  const userA: AuthUser = {
    id: 'user-a',
    email: 'a@test.local',
    firstName: 'Branch',
    lastName: 'A',
    tenantId: TENANT_ID,
    businessId: BUSINESS_ID,
    branchId: BRANCH_A,
    allowedBranchIds: [BRANCH_A],
    isHeadOffice: false,
    roles: ['BRANCH_MANAGER'],
    permissions: ['*:*', 'inventory:stock_adjust'],
  };

  const userB: AuthUser = {
    id: 'user-b',
    email: 'b@test.local',
    firstName: 'Branch',
    lastName: 'B',
    tenantId: TENANT_ID,
    businessId: BUSINESS_ID,
    branchId: BRANCH_B,
    allowedBranchIds: [BRANCH_B],
    isHeadOffice: false,
    roles: ['BRANCH_MANAGER'],
    permissions: ['*:*', 'inventory:stock_adjust'],
  };

  const headOfficeUser: AuthUser = {
    id: 'user-ho',
    email: 'ho@test.local',
    firstName: 'Head',
    lastName: 'Office',
    tenantId: TENANT_ID,
    businessId: BUSINESS_ID,
    branchId: BRANCH_HO,
    allowedBranchIds: [BRANCH_HO, BRANCH_A, BRANCH_B],
    isHeadOffice: true,
    roles: ['BUSINESS_OWNER'],
    permissions: ['*:*', 'inventory:stock_adjust'],
  };

  function createStatefulHarness() {
    const products: any[] = [];
    const variants: any[] = [];
    const stockBalances: any[] = [];
    const stockMovements: any[] = [];
    const journalCalls: any[] = [];

    const unit = {
      id: 'unit-pcs',
      businessId: BUSINESS_ID,
      name: 'Pieces',
      symbol: 'PCS',
      isDefault: true,
      isActive: true,
      decimalPlaces: 0,
      quantityType: 'WHOLE',
    };
    const taxRate = {
      id: 'tax-18',
      businessId: BUSINESS_ID,
      name: 'GST 18%',
      rate: 18,
      isDefault: true,
      isActive: true,
    };
    const branches = [
      { id: BRANCH_A, businessId: BUSINESS_ID, name: 'Branch A', code: 'BRA', isHeadOffice: false, isActive: true },
      { id: BRANCH_B, businessId: BUSINESS_ID, name: 'Branch B', code: 'BRB', isHeadOffice: false, isActive: true },
      { id: BRANCH_HO, businessId: BUSINESS_ID, name: 'Head Office', code: 'HO', isHeadOffice: true, isActive: true },
    ];

    const matchesFilter = (row: any, where: any): boolean => {
      if (!where) return true;
      if (where.id !== undefined && row.id !== where.id) return false;
      if (where.NOT?.id && row.id === where.NOT.id) return false;
      if (where.businessId && row.businessId !== where.businessId) return false;
      if (where.branchId !== undefined) {
        if (typeof where.branchId === 'string' && row.branchId !== where.branchId) return false;
        if (typeof where.branchId === 'object' && Array.isArray(where.branchId.in)) {
          if (!where.branchId.in.includes(row.branchId)) return false;
        }
      }
      if (where.isActive !== undefined && row.isActive !== where.isActive) return false;
      if (where.sku) {
        const expected = typeof where.sku === 'string' ? where.sku : where.sku.equals;
        if (String(row.sku || '').toUpperCase() !== String(expected || '').toUpperCase()) return false;
      }
      if (where.barcode && row.barcode !== where.barcode) return false;
      if (where.product) {
        const p = products.find((prod) => prod.id === row.productId);
        if (!p || !matchesFilter(p, where.product)) return false;
      }
      if (where.branch) {
        const b = branches.find((br) => br.id === row.branchId);
        if (!b || !matchesFilter(b, where.branch)) return false;
      }
      if (where.variants?.some) {
        const productVariants = variants.filter((v) => v.productId === row.id);
        const anyVariantMatch = productVariants.some((v) => {
          if (!matchesFilter(v, where.variants.some)) return false;
          if (where.variants.some.stockBalances?.some) {
            const vBalances = stockBalances.filter((sb) => sb.variantId === v.id);
            return vBalances.some((sb) => matchesFilter(sb, where.variants.some.stockBalances.some));
          }
          return true;
        });
        if (!anyVariantMatch) return false;
      }
      if (where.OR && Array.isArray(where.OR)) {
        const anyMatch = where.OR.some((clause: any) => {
          if (clause.branchId !== undefined) {
            return matchesFilter(row, { branchId: clause.branchId });
          }
          if (clause.variants?.some) {
            return matchesFilter(row, { variants: clause.variants });
          }
          if (clause.stockBalances?.some) {
            const vBalances = stockBalances.filter((sb) => sb.variantId === row.id);
            return vBalances.some((sb) => matchesFilter(sb, clause.stockBalances.some));
          }
          if (clause.name?.contains) {
            return String(row.name || '').toLowerCase().includes(clause.name.contains.toLowerCase());
          }
          if (clause.sku?.contains) {
            return String(row.sku || '').toLowerCase().includes(clause.sku.contains.toLowerCase());
          }
          if (clause.barcode?.contains) {
            return String(row.barcode || '').toLowerCase().includes(clause.barcode.contains.toLowerCase());
          }
          return false;
        });
        if (!anyMatch) return false;
      }
      return true;
    };

    const hydrateProduct = (p: any) => ({
      ...p,
      unit,
      taxRate,
      category: null,
      brand: null,
      variants: variants
        .filter((v) => v.productId === p.id && v.isActive !== false)
        .map((v) => ({
          ...v,
          taxRate,
          stockBalances: stockBalances
            .filter((sb) => sb.variantId === v.id)
            .map((sb) => ({
              ...sb,
              branch: branches.find((b) => b.id === sb.branchId),
            })),
        })),
    });

    const prisma: any = {
      branch: {
        findFirst: jest.fn(async ({ where }: any) => branches.find((b) => matchesFilter(b, where)) || null),
        findMany: jest.fn(async ({ where }: any) => branches.filter((b) => matchesFilter(b, where))),
      },
      unit: {
        findFirst: jest.fn(async () => unit),
        findMany: jest.fn(async () => [unit]),
        count: jest.fn(async () => 1),
        createMany: jest.fn(async () => ({ count: 0 })),
      },
      taxRate: {
        findFirst: jest.fn(async () => taxRate),
        findMany: jest.fn(async () => [taxRate]),
        count: jest.fn(async () => 1),
        createMany: jest.fn(async () => ({ count: 0 })),
      },
      category: { findMany: jest.fn(async () => []) },
      product: {
        count: jest.fn(async ({ where }: any) => products.filter((p) => matchesFilter(p, where)).length),
        findMany: jest.fn(async ({ where }: any) =>
          products.filter((p) => matchesFilter(p, where)).map(hydrateProduct),
        ),
        findFirst: jest.fn(async ({ where }: any) => {
          const found = products.find((p) => matchesFilter(p, where));
          return found ? hydrateProduct(found) : null;
        }),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `prod-${products.length + 1}`, createdAt: new Date(), ...data };
          products.push(created);
          return created;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const idx = products.findIndex((p) => p.id === where.id);
          if (idx >= 0) products[idx] = { ...products[idx], ...data };
          return hydrateProduct(products[idx]);
        }),
      },
      productVariant: {
        findFirst: jest.fn(async ({ where }: any) => {
          const found = variants.find((v) => matchesFilter(v, where));
          if (!found) return null;
          return {
            ...found,
            product: { ...products.find((p) => p.id === found.productId), unit },
          };
        }),
        findMany: jest.fn(async ({ where }: any) =>
          variants
            .filter((v) => matchesFilter(v, where))
            .map((v) => ({
              ...v,
              product: { ...products.find((p) => p.id === v.productId), unit },
            })),
        ),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `var-${variants.length + 1}`, isActive: true, ...data };
          variants.push(created);
          return created;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const idx = variants.findIndex((v) => v.id === where.id);
          if (idx >= 0) variants[idx] = { ...variants[idx], ...data };
          return variants[idx];
        }),
      },
      stockBalance: {
        count: jest.fn(async ({ where }: any) => stockBalances.filter((sb) => matchesFilter(sb, where)).length),
        findUnique: jest.fn(async ({ where }: any) => {
          if (where.branchId_variantId) {
            return (
              stockBalances.find(
                (sb) =>
                  sb.branchId === where.branchId_variantId.branchId &&
                  sb.variantId === where.branchId_variantId.variantId,
              ) || null
            );
          }
          return null;
        }),
        findMany: jest.fn(async ({ where }: any) =>
          stockBalances
            .filter((sb) => matchesFilter(sb, where))
            .map((sb) => ({
              ...sb,
              branch: branches.find((b) => b.id === sb.branchId),
              variant: {
                ...variants.find((v) => v.id === sb.variantId),
                product: { ...products.find((p) => p.id === variants.find((v) => v.id === sb.variantId)?.productId), unit },
              },
            })),
        ),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `sb-${stockBalances.length + 1}`, updatedAt: new Date(), ...data };
          stockBalances.push(created);
          return created;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const idx = stockBalances.findIndex((sb) => sb.id === where.id);
          if (idx >= 0) stockBalances[idx] = { ...stockBalances[idx], ...data };
          return stockBalances[idx];
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          let count = 0;
          stockBalances.forEach((sb, idx) => {
            if (sb.branchId === where.branchId && sb.variantId === where.variantId) {
              const nextQty =
                data?.quantity?.decrement !== undefined
                  ? Number(sb.quantity) - Number(data.quantity.decrement)
                  : data?.quantity ?? sb.quantity;
              stockBalances[idx] = { ...sb, ...data, quantity: nextQty };
              count += 1;
            }
          });
          return { count };
        }),
      },
      stockMovement: {
        count: jest.fn(async ({ where }: any) => stockMovements.filter((sm) => matchesFilter(sm, where)).length),
        findUnique: jest.fn(async () => null),
        findMany: jest.fn(async ({ where }: any) => stockMovements.filter((sm) => matchesFilter(sm, where))),
        create: jest.fn(async ({ data }: any) => {
          const created = { id: `sm-${stockMovements.length + 1}`, createdAt: new Date(), ...data };
          stockMovements.push(created);
          return created;
        }),
      },
      $transaction: async (cb: any) => cb(prisma),
    };

    const accounting: any = {
      postOpeningStockJournal: jest.fn(async (_tx: any, payload: any) => {
        journalCalls.push(payload);
      }),
      postInventoryAdjustmentJournal: jest.fn(async (_tx: any, payload: any) => {
        journalCalls.push(payload);
      }),
    };

    const service = new ProductsService(prisma, accounting);
    const controller = new ProductsController(service);

    return {
      controller,
      service,
      prisma,
      products,
      variants,
      stockBalances,
      stockMovements,
      journalCalls,
    };
  }

  it('1-4 & 9: Branch A creates P1 (stock 50, ignoring tampered branch_id=B); Branch B cannot list, lookup, GET (404), edit, or delete P1', async () => {
    const { controller, products, stockBalances, stockMovements, journalCalls } =
      createStatefulHarness();

    // Case 1 & 4: Branch A sends branchId = BRANCH_B in body -> server forces BRANCH_A
    const created: any = await controller.create(userA, {
      name: 'P1',
      sku: 'SKU-P1',
      barcode: '8901234567893',
      purchasePrice: 100,
      mrp: 150,
      retailPrice: 140,
      openingStock: 50,
      branchId: BRANCH_B,
      branchIds: [BRANCH_B],
    } as any);

    expect(created.branchId).toBe(BRANCH_A);
    expect(products).toHaveLength(1);
    expect(stockBalances).toHaveLength(1);
    expect(stockBalances[0].branchId).toBe(BRANCH_A);
    expect(Number(stockBalances[0].quantity)).toBe(50);
    expect(stockMovements[0].branchId).toBe(BRANCH_A);
    expect(journalCalls[0].branchId).toBe(BRANCH_A);

    // Case 2: Branch B lists, inventory balances, billing/POS dropdown, search -> P1 does NOT appear
    const listB = await controller.findAll(userB, { search: 'P1' });
    expect(listB.data).toHaveLength(0);

    const balancesB = await controller.balances(userB, {});
    expect(balancesB.data).toHaveLength(0);

    const variantsB = await controller.inventoryVariants(userB);
    expect(variantsB).toHaveLength(0);

    const posB = await controller.posCatalog(userB, { search: '8901234567893' });
    expect(posB.data).toHaveLength(0);

    // Case 3 & 9: Branch B GET/PATCH/DELETE P1 -> 404 NotFoundException
    await expect(controller.findOne(userB, created.id)).rejects.toThrow(NotFoundException);
    await expect(controller.update(userB, created.id, { name: 'Stolen' })).rejects.toThrow(NotFoundException);
    await expect(controller.remove(userB, created.id)).rejects.toThrow(NotFoundException);
  });

  it('5: Same SKU succeeds across Branch A and Branch B, but duplicate SKU in Branch A is rejected', async () => {
    const { controller } = createStatefulHarness();

    const pA: any = await controller.create(userA, {
      name: 'Item Shared',
      sku: 'SKU-SHARED-1',
      barcode: '8900000000018',
      purchasePrice: 50,
      retailPrice: 80,
    } as any);
    expect(pA.branchId).toBe(BRANCH_A);

    // Same SKU in Branch B succeeds
    const pB: any = await controller.create(userB, {
      name: 'Item Shared',
      sku: 'SKU-SHARED-1',
      barcode: '8900000000018',
      purchasePrice: 55,
      retailPrice: 85,
    } as any);
    expect(pB.branchId).toBe(BRANCH_B);

    // Same SKU twice in Branch A rejected
    await expect(
      controller.create(userA, {
        name: 'Item Duplicate',
        sku: 'SKU-SHARED-1',
        purchasePrice: 50,
        retailPrice: 80,
      } as any),
    ).rejects.toThrow(ConflictException);
  });

  it('6 & 8 & 10: Stock deduction/adjustment in Branch A affects only A stock, accounting, and overview/valuation', async () => {
    const { controller, variants, stockBalances, journalCalls } = createStatefulHarness();

    const pA: any = await controller.create(userA, {
      name: 'P1',
      sku: 'SKU-P1',
      purchasePrice: 100,
      retailPrice: 150,
      openingStock: 50,
    } as any);
    const varA = variants.find((v) => v.productId === pA.id);

    // Sell / adjust OUT 10 units in Branch A (even if body tries to pass branchId = BRANCH_B)
    await controller.operation(userA, {
      variantId: varA.id,
      branchId: BRANCH_B,
      type: 'OUT',
      quantity: 10,
      unitCost: 100,
      reason: 'Sale / Adjustment',
    });

    expect(Number(stockBalances[0].quantity)).toBe(40);
    expect(stockBalances.filter((s) => s.branchId === BRANCH_B)).toHaveLength(0);
    expect(journalCalls.every((j) => j.branchId === BRANCH_A)).toBe(true);

    const overviewA: any = await controller.overview(userA);
    const overviewB: any = await controller.overview(userB);
    expect(overviewA.totalProducts).toBe(1);
    expect(overviewB.totalProducts).toBe(0);
  });

  it('7: Bulk creating/importing 20 products as Branch A saves all 20 strictly under branch_id = A', async () => {
    const { controller, products } = createStatefulHarness();

    for (let i = 1; i <= 20; i += 1) {
      await controller.create(userA, {
        name: `Bulk Item ${i}`,
        sku: `BULK-A-${i}`,
        purchasePrice: 10,
        retailPrice: 20,
        openingStock: 5,
      } as any);
    }

    expect(products).toHaveLength(20);
    expect(products.every((p) => p.branchId === BRANCH_A)).toBe(true);
    const listB = await controller.findAll(userB, {});
    expect(listB.data).toHaveLength(0);
  });

  it('11 & 12: Head Office requires explicit branch(es), creates independent rows per branch, sees consolidated A+B, and edits normally', async () => {
    const { controller, products, stockBalances } = createStatefulHarness();

    // Head Office must explicitly select at least one branch (never global)
    await expect(
      controller.create(headOfficeUser, {
        name: 'Global Forbidden',
        sku: 'SKU-NO-BRANCH',
        purchasePrice: 10,
        retailPrice: 20,
      } as any),
    ).rejects.toThrow(BadRequestException);

    // Head Office selects both Branch A and Branch B -> creates 2 independent product rows & stock rows
    const multiRes: any = await controller.create(headOfficeUser, {
      name: 'HO Multi Product',
      sku: 'SKU-MULTI-1',
      purchasePrice: 100,
      retailPrice: 150,
      openingStock: 10,
      branchIds: [BRANCH_A, BRANCH_B],
    } as any);

    expect(multiRes.createdCount).toBe(2);
    expect(products.map((p) => p.branchId)).toEqual([BRANCH_A, BRANCH_B]);
    expect(stockBalances.map((s) => s.branchId)).toEqual([BRANCH_A, BRANCH_B]);

    // Head Office lists all branches & consolidated stock = 10 + 10 = 20
    const allForHo = await controller.findAll(headOfficeUser, {});
    expect(allForHo.data).toHaveLength(2);
    const overviewHo: any = await controller.overview(headOfficeUser);
    expect(overviewHo.totalProducts).toBe(2);
    expect(overviewHo.totalStockQuantity).toBe(20);

    // Head Office can edit Branch A's product
    const updated = await controller.update(headOfficeUser, products[0].id, {
      name: 'HO Updated Name',
    });
    expect(updated.name).toBe('HO Updated Name');
  });

  it('13: Migration backfills product_variants.branch_id, flags unresolvable rows, and enforces branch-scoped unique(branch_id, sku)', () => {
    const migrationPath = path.resolve(
      __dirname,
      '../../../prisma/migrations/20261216130000_branch_scoped_variant_sku_barcode/migration.sql',
    );
    const sql = fs.readFileSync(migrationPath, 'utf8');
    expect(sql).toContain('UPDATE "product_variants" pv');
    expect(sql).toContain('RAISE EXCEPTION');
    expect(sql).toContain('ALTER TABLE "product_variants" ALTER COLUMN "branch_id" SET NOT NULL;');
    expect(sql).toContain('ON "product_variants"("branch_id", "sku")');
    expect(sql).toContain('ON "product_variants"("branch_id", "barcode")');
  });
});
