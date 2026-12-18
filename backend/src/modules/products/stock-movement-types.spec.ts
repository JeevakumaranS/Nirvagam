import { ProductsService } from './products.service';

describe('StockMovementType & Quantity Sign Invariants', () => {
  const user = {
    id: 'user-1',
    businessId: 'biz-1',
    branchId: 'branch-1',
    branchIds: ['branch-1'],
    isHeadOffice: false,
    roleKeys: ['MANAGER'],
  } as any;

  it('writes MANUAL_IN with positive quantity for opening stock on product creation', async () => {
    const stockMovements: any[] = [];
    const tx = {
      branch: {
        findMany: jest.fn().mockResolvedValue([{ id: 'branch-1', isActive: true }]),
      },
      taxRate: {
        findFirst: jest.fn().mockResolvedValue({ id: 't-1' }),
      },
      product: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'prod-1', name: 'Item A', sku: 'SKU-1' }),
        findUnique: jest.fn().mockResolvedValue({
          id: 'prod-1',
          name: 'Item A',
          sku: 'SKU-1',
          unit: { id: 'u-1', symbol: 'PCS', name: 'Pieces' },
          category: null,
          taxRate: { id: 't-1', rate: 18 },
          variants: [],
        }),
      },
      productVariant: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'var-1', sku: 'SKU-1' }),
      },
      stockBalance: {
        create: jest.fn().mockResolvedValue({ id: 'sb-1', quantity: 5 }),
      },
      stockMovement: {
        create: jest.fn().mockImplementation(async (args: any) => {
          stockMovements.push(args.data);
          return { id: 'sm-1', ...args.data };
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
      branch: { findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', isActive: true }) },
      product: { findFirst: jest.fn().mockResolvedValue(null) },
      productVariant: { findFirst: jest.fn().mockResolvedValue(null) },
      unit: {
        findFirst: jest.fn().mockResolvedValue({ id: 'u-1', businessId: 'biz-1' }),
        count: jest.fn().mockResolvedValue(1),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      taxRate: {
        findFirst: jest.fn().mockResolvedValue({ id: 't-1', businessId: 'biz-1' }),
        count: jest.fn().mockResolvedValue(1),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };

    const service = new ProductsService(prisma as any);
    await service.create(
      'biz-1',
      'branch-1',
      {
        name: 'Item A',
        sku: 'SKU-1',
        unitId: 'u-1',
        taxRateId: 't-1',
        purchasePrice: 100,
        mrp: 150,
        retailPrice: 140,
        openingStock: 5,
      } as any,
      user,
    );

    expect(stockMovements).toHaveLength(1);
    expect(stockMovements[0].type).toBe('MANUAL_IN');
    expect(stockMovements[0].quantity).toBe(5);
    expect(stockMovements[0].quantity).toBeGreaterThan(0);
  });

  it('writes MANUAL_IN with positive quantity for stock adjustment increase', async () => {
    const stockMovements: any[] = [];
    const tx = {
      branch: { findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', businessId: 'biz-1' }) },
      productVariant: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'var-1',
          branchId: 'branch-1',
          purchasePrice: 100,
          product: { branchId: 'branch-1', unit: { quantityType: 'WHOLE', decimalPlaces: 0 } },
        }),
      },
      stockBalance: {
        findUnique: jest.fn().mockResolvedValue({ quantity: 10, averageCost: 100 }),
        upsert: jest.fn().mockResolvedValue({ quantity: 14 }),
      },
      stockMovement: {
        create: jest.fn().mockImplementation(async (args: any) => {
          stockMovements.push(args.data);
          return { id: 'sm-inc', ...args.data };
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    };

    const service = new ProductsService(prisma as any);
    await service.stockOperation(
      'biz-1',
      'user-1',
      { variantId: 'var-1', branchId: 'branch-1', type: 'IN', quantity: 4, reason: 'Count fix' },
      user,
    );

    expect(stockMovements).toHaveLength(1);
    expect(stockMovements[0].type).toBe('MANUAL_IN');
    expect(stockMovements[0].quantity).toBe(4);
    expect(stockMovements[0].quantity).toBeGreaterThan(0);
  });

  it('writes MANUAL_OUT with positive quantity and decrements stockBalance for stock adjustment decrease', async () => {
    const stockMovements: any[] = [];
    let balanceUpdateArgs: any = null;
    const tx = {
      branch: { findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', businessId: 'biz-1' }) },
      productVariant: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'var-1',
          branchId: 'branch-1',
          purchasePrice: 100,
          product: { branchId: 'branch-1', unit: { quantityType: 'WHOLE', decimalPlaces: 0 } },
        }),
      },
      stockBalance: {
        findUnique: jest.fn().mockResolvedValue({ quantity: 10, averageCost: 100 }),
        updateMany: jest.fn().mockImplementation(async (args: any) => {
          balanceUpdateArgs = args;
          return { count: 1 };
        }),
      },
      stockMovement: {
        create: jest.fn().mockImplementation(async (args: any) => {
          stockMovements.push(args.data);
          return { id: 'sm-dec', ...args.data };
        }),
      },
    };
    const prisma = {
      $transaction: jest.fn(async (cb: any) => cb(tx)),
    };

    const service = new ProductsService(prisma as any);
    await service.stockOperation(
      'biz-1',
      'user-1',
      { variantId: 'var-1', branchId: 'branch-1', type: 'OUT', quantity: 3, reason: 'Damage' },
      user,
    );

    expect(stockMovements).toHaveLength(1);
    expect(stockMovements[0].type).toBe('MANUAL_OUT');
    expect(stockMovements[0].quantity).toBe(3);
    expect(stockMovements[0].quantity).toBeGreaterThan(0);
    expect(balanceUpdateArgs.data.quantity).toEqual({ decrement: 3 });
  });
});
