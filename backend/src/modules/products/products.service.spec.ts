import { PrismaService } from '../../prisma/prisma.service';
import { ProductsService } from './products.service';

describe('ProductsService branch inventory', () => {
  it('scopes non-head-office users to their active branch', async () => {
    const prisma = {
      branch: {
        findFirst: jest.fn().mockResolvedValue({ isHeadOffice: false }),
      },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(service.getBranchScope('business-id', 'branch-id')).resolves.toBe(
      'branch-id',
    );
    expect(prisma.branch.findFirst).toHaveBeenCalledWith({
      where: { id: 'branch-id', businessId: 'business-id', isActive: true },
      select: { isHeadOffice: true },
    });
  });

  it('leaves head-office users unscoped', async () => {
    const prisma = {
      branch: {
        findFirst: jest.fn().mockResolvedValue({ isHeadOffice: true }),
      },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(
      service.getBranchScope('business-id', 'head-office-id'),
    ).resolves.toBeUndefined();
  });

  it('counts low and out-of-stock inventory by active SKU', async () => {
    const products = [
      {
        hasVariants: true,
        minStockLevel: 4,
        unit: { symbol: 'PCS', decimalPlaces: 0, quantityType: 'WHOLE' },
        variants: [
          { isActive: true, minStockLevel: null, stockBalances: [{ quantity: 0, averageCost: 1 }] },
          { isActive: true, minStockLevel: null, stockBalances: [{ quantity: 2, averageCost: 1 }] },
          { isActive: true, minStockLevel: 4, stockBalances: [{ quantity: 8, averageCost: 1 }] },
          { isActive: false, minStockLevel: 4, stockBalances: [{ quantity: 0, averageCost: 1 }] },
        ],
      },
      {
        hasVariants: false,
        minStockLevel: 2,
        unit: { symbol: 'PCS', decimalPlaces: 0, quantityType: 'WHOLE' },
        variants: [
          { isActive: true, minStockLevel: null, stockBalances: [{ quantity: 0, averageCost: 1 }] },
        ],
      },
    ];
    const prisma = {
      product: { findMany: jest.fn().mockResolvedValue(products) },
      stockMovement: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    const result = await service.overview('business-id');

    expect(result).toEqual(expect.objectContaining({
      totalVariants: 4,
      inStockSkus: 1,
      lowStockSkus: 1,
      outOfStockSkus: 2,
    }));
  });

  it('omits the legacy warehouse column when listing branch stock', async () => {
    const product = {
      id: 'product-id',
      hasVariants: false,
      minStockLevel: 0,
      variants: [{
        id: 'variant-id',
        isActive: true,
        minStockLevel: 0,
        stockBalances: [{ id: 'balance-id', branchId: 'branch-id', variantId: 'variant-id', quantity: 3, averageCost: 10, updatedAt: new Date(), branch: { id: 'branch-id' } }],
      }],
    };
    const prisma = {
      product: {
        count: jest.fn().mockResolvedValue(1),
        findMany: jest.fn().mockResolvedValue([product]),
      },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await service.findAll('business-id', {});

    expect(prisma.product.findMany).toHaveBeenCalledWith(expect.objectContaining({
      include: expect.objectContaining({
        variants: {
          include: {
            taxRate: true,
            stockBalances: { include: { branch: true } },
          },
        },
      }),
    }));
  });

  it('filters listed products by the resolved branch scope', async () => {
    const prisma = {
      product: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await service.findAll('business-id', {}, 'branch-id');

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          variants: {
            some: { stockBalances: { some: { branchId: 'branch-id' } } },
          },
        }),
      }),
    );
  });

  it('limits computed-sort product queries to the requested page', async () => {
    const pageProduct = {
      id: 'page-product-id',
      hasVariants: false,
      minStockLevel: 0,
      variants: [],
    };
    const prisma = {
      product: {
        count: jest.fn().mockResolvedValue(21),
        findMany: jest.fn().mockResolvedValue([pageProduct]),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: pageProduct.id }]),
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    const result = await service.findAll('business-id', {
      page: 2,
      limit: 10,
      sortBy: 'totalStock',
    });

    expect(result.meta).toEqual(expect.objectContaining({
      total: 21,
      page: 2,
      limit: 10,
      totalPages: 3,
    }));
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const pageQuery = prisma.$queryRaw.mock.calls[0][0];
    expect(pageQuery.sql).toContain('LIMIT');
    expect(pageQuery.sql).toContain('OFFSET');
    expect(pageQuery.values).toEqual(expect.arrayContaining([10]));
    expect(prisma.product.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: { in: [pageProduct.id] } }),
    }));
  });

  it('updates product details and its standard inventory variant together', async () => {
    const updatedProduct = { id: 'product-id', sku: 'NEW-SKU' };
    const tx = {
      product: { update: jest.fn().mockResolvedValue(updatedProduct) },
      productVariant: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = {
      product: {
        findFirst: jest.fn()
          .mockResolvedValueOnce({ id: 'product-id', sku: 'OLD-SKU' })
          .mockResolvedValueOnce(null),
      },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(service.updateProduct('business-id', 'product-id', {
      sku: ' NEW-SKU ',
      retailPrice: 25,
      isTaxInclusive: true,
    })).resolves.toBe(updatedProduct);

    expect(tx.product.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'product-id' },
      data: expect.objectContaining({ sku: 'NEW-SKU', retailPrice: 25, isTaxInclusive: true }),
    }));
    expect(tx.productVariant.updateMany).toHaveBeenCalledWith({
      where: { productId: 'product-id', name: 'Standard' },
      data: expect.objectContaining({ sku: 'NEW-SKU' }),
    });
  });

  it('creates dynamic variants with normalized attribute combinations', async () => {
    const tx = {
      product: { create: jest.fn().mockResolvedValue({
        id: 'product-id',
        sku: 'SHIRT',
        hasVariants: true,
        purchasePrice: 10,
        mrp: 20,
        retailPrice: 18,
        minStockLevel: 0,
        taxRateId: 'tax-id',
        isTaxInclusive: false,
      }), findFirst: jest.fn().mockResolvedValue(null) },
      productVariant: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'variant-id', sku: 'SHIRT-RED-S' }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      taxRate: { findFirst: jest.fn().mockResolvedValue({ id: 'tax-id' }) },
    };
    const prisma = {
      product: { findFirst: jest.fn().mockResolvedValue(null) },
      unit: {
        createMany: jest.fn(),
        findFirst: jest.fn().mockResolvedValue({ id: 'unit-id' }),
      },
      taxRate: {
        count: jest.fn().mockResolvedValue(1),
        findFirst: jest.fn().mockResolvedValue({ id: 'tax-id' }),
      },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await service.create('business-id', 'branch-id', {
      name: 'Shirt',
      sku: 'SHIRT',
      unitId: 'unit-id',
      taxRateId: 'tax-id',
      purchasePrice: 10,
      hasVariants: true,
      variants: [{
        sku: 'SHIRT-RED-S',
        attributes: { Colour: 'Red', Size: 'S' },
        taxRateId: 'tax-id',
        isTaxInclusive: true,
      }],
    });

    expect(tx.productVariant.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: 'product-id',
        name: 'Red / S',
        combinationKey: 'colour=red&size=s',
        attributeSearch: 'Colour: Red Size: S',
        taxRateId: 'tax-id',
        isTaxInclusive: true,
      }),
    });
  });

  it('creates a standard variant with variant-level prices and GST', async () => {
    const tx = {
      product: {
        create: jest.fn().mockResolvedValue({
          id: 'product-id',
          sku: 'TEA',
          hasVariants: false,
          taxRateId: 'tax-id',
          isTaxInclusive: false,
          purchasePrice: 0,
          mrp: 0,
          retailPrice: 0,
          minStockLevel: 0,
        }),
      },
      productVariant: {
        create: jest.fn().mockResolvedValue({ id: 'standard-id', sku: 'TEA' }),
      },
      taxRate: { findFirst: jest.fn().mockResolvedValue({ id: 'tax-id' }) },
    };
    const prisma = {
      product: { findFirst: jest.fn().mockResolvedValue(null) },
      unit: {
        createMany: jest.fn(),
        findFirst: jest.fn().mockResolvedValue({ id: 'unit-id' }),
      },
      taxRate: {
        count: jest.fn().mockResolvedValue(1),
        findFirst: jest.fn().mockResolvedValue({ id: 'tax-id' }),
      },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await service.create('business-id', 'branch-id', {
      name: 'Tea',
      sku: 'TEA',
      unitId: 'unit-id',
      taxRateId: 'tax-id',
      hasVariants: false,
      variants: [{
        attributes: {},
        purchasePrice: 20,
        mrp: 30,
        retailPrice: 28,
        taxRateId: 'tax-id',
        isTaxInclusive: true,
      }],
    });

    expect(tx.productVariant.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: 'product-id',
        name: 'Standard',
        purchasePrice: 20,
        mrp: 30,
        retailPrice: 28,
        taxRateId: 'tax-id',
        isTaxInclusive: true,
      }),
    });
  });

  it('creates custom units with quantity and UQC metadata', async () => {
    const createdUnit = { id: 'unit-id', symbol: 'CASE' };
    const prisma = {
      unit: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(createdUnit),
      },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(service.createUnit('business-id', {
      name: 'Case',
      symbol: 'case',
      quantityType: 'DECIMAL',
      uqcCode: 'BOX',
    })).resolves.toBe(createdUnit);
    expect(prisma.unit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: 'business-id',
        name: 'Case',
        symbol: 'CASE',
        quantityType: 'DECIMAL',
        decimalPlaces: 3,
        uqcCode: 'BOX',
      }),
    });
  });

  it('updates a unit within its business and recalculates quantity precision', async () => {
    const updatedUnit = { id: 'unit-id', name: 'Kilogram', symbol: 'KG' };
    const prisma = {
      unit: {
        findFirst: jest.fn()
          .mockResolvedValueOnce({ id: 'unit-id', quantityType: 'WHOLE' })
          .mockResolvedValueOnce(null),
        update: jest.fn().mockResolvedValue(updatedUnit),
      },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(service.updateUnit('business-id', 'unit-id', {
      name: ' Kilogram ',
      symbol: 'kg',
      quantityType: 'DECIMAL',
      uqcCode: 'kgs',
    })).resolves.toBe(updatedUnit);

    expect(prisma.unit.findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: 'unit-id', businessId: 'business-id' },
    });
    expect(prisma.unit.update).toHaveBeenCalledWith({
      where: { id: 'unit-id' },
      data: {
        name: 'Kilogram',
        symbol: 'KG',
        quantityType: 'DECIMAL',
        decimalPlaces: 3,
        uqcCode: 'KGS',
      },
    });
  });

  it('prevents a unit update from duplicating another unit name or code', async () => {
    const prisma = {
      unit: {
        findFirst: jest.fn()
          .mockResolvedValueOnce({ id: 'unit-id' })
          .mockResolvedValueOnce({ id: 'other-unit-id' }),
        update: jest.fn(),
      },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(service.updateUnit('business-id', 'unit-id', {
      symbol: 'PCS',
    })).rejects.toThrow('A unit with this name or code already exists');
    expect(prisma.unit.update).not.toHaveBeenCalled();
  });

  it('prevents deleting custom units referenced by products', async () => {
    const prisma = {
      unit: {
        findFirst: jest.fn().mockResolvedValue({ id: 'unit-id', isStandard: false }),
        delete: jest.fn(),
      },
      product: { count: jest.fn().mockResolvedValue(1) },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(service.deleteUnit('business-id', 'unit-id')).rejects.toThrow('assigned to existing products');
    expect(prisma.unit.delete).not.toHaveBeenCalled();
  });

  it('deletes an unreferenced standard unit', async () => {
    const deletedUnit = { id: 'unit-id', isStandard: true };
    const prisma = {
      unit: {
        findFirst: jest.fn().mockResolvedValue(deletedUnit),
        delete: jest.fn().mockResolvedValue(deletedUnit),
      },
      product: { count: jest.fn().mockResolvedValue(0) },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(service.deleteUnit('business-id', 'unit-id')).resolves.toBe(deletedUnit);
    expect(prisma.unit.delete).toHaveBeenCalledWith({ where: { id: 'unit-id' } });
  });

  it('creates tax rates with calculated GST component rates', async () => {
    const createdRate = { id: 'tax-rate-id', name: 'GST 5%', rate: 5 };
    const prisma = {
      taxRate: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(createdRate),
      },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(service.createTaxRate('business-id', {
      name: ' GST 5% ',
      rate: 5,
    })).resolves.toBe(createdRate);
    expect(prisma.taxRate.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: 'business-id',
        name: 'GST 5%',
        rate: 5,
        cgstRate: 2.5,
        sgstRate: 2.5,
        igstRate: 5,
        isActive: true,
      }),
    });
  });

  it('prevents deleting tax rates used by products', async () => {
    const prisma = {
      taxRate: { findFirst: jest.fn().mockResolvedValue({ id: 'tax-rate-id', isActive: true }) },
      product: { count: jest.fn().mockResolvedValue(1) },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(service.deleteTaxRate('business-id', 'tax-rate-id')).rejects.toThrow(
      'assigned to existing products',
    );
  });

  it('moves legacy stock into variants without removing movement history', async () => {
    const tx = {
      product: {
        update: jest.fn().mockResolvedValue({ id: 'product-id' }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      productVariant: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'variant-id', sku: 'SHIRT-RED' }),
        findMany: jest.fn().mockResolvedValue([{ id: 'standard-id', name: 'Standard' }]),
        update: jest.fn(),
      },
      stockBalance: {
        findMany: jest.fn().mockResolvedValue([{ quantity: 5 }]),
        upsert: jest.fn(),
        updateMany: jest.fn(),
      },
      stockMovement: {
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn(),
      },
      branch: { findFirst: jest.fn().mockResolvedValue({ id: 'branch-id' }) },
      taxRate: { findFirst: jest.fn().mockResolvedValue({ id: 'tax-id' }) },
    };
    const product = {
      id: 'product-id',
      sku: 'SHIRT',
      hasVariants: false,
      taxRateId: 'tax-id',
      isTaxInclusive: false,
      purchasePrice: 10,
      mrp: 20,
      retailPrice: 18,
      minStockLevel: 0,
      variants: [{
        id: 'standard-id',
        name: 'Standard',
        stockBalances: [{ branchId: 'branch-id', quantity: 5, averageCost: 10 }],
      }],
    };
    const prisma = {
      product: { findFirst: jest.fn().mockResolvedValue(product) },
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await service.updateProduct('business-id', 'product-id', {
      hasVariants: true,
      variants: [{ sku: 'SHIRT-RED', attributes: { Colour: 'Red' } }],
      stockAllocations: [{ branchId: 'branch-id', sku: 'SHIRT-RED', quantity: 5 }],
    });

    expect(tx.stockBalance.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ branchId: 'branch-id', variantId: 'variant-id', quantity: 5 }),
    }));
    expect(tx.stockBalance.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { branchId: 'branch-id', variantId: 'standard-id' },
      data: { quantity: 0 },
    }));
    expect(tx.stockMovement.create).toHaveBeenCalledTimes(2);
    expect(tx.productVariant.update).toHaveBeenCalledWith({
      where: { id: 'standard-id' },
      data: { isActive: false },
    });
  });

  it('paginates stock balances and preserves the product search filter', async () => {
    const rows = [{ id: 'balance-id' }];
    const prisma = {
      stockBalance: {
        count: jest.fn().mockResolvedValue(21),
        findMany: jest.fn().mockResolvedValue(rows),
      },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(service.balancesPage('business-id', {
      page: '2',
      limit: '10',
      search: 'tea',
    })).resolves.toEqual({
      data: rows,
      meta: {
        total: 21,
        page: 2,
        limit: 10,
        totalPages: 3,
        hasNextPage: true,
        hasPrevPage: true,
      },
    });

    expect(prisma.stockBalance.findMany).toHaveBeenCalledWith(expect.objectContaining({
      skip: 10,
      take: 10,
      where: expect.objectContaining({
        branch: { businessId: 'business-id' },
        OR: expect.arrayContaining([
          expect.objectContaining({
            variant: expect.objectContaining({
              OR: expect.arrayContaining([
                { sku: { contains: 'tea', mode: 'insensitive' } },
                expect.objectContaining({
                  product: expect.objectContaining({
                    OR: expect.arrayContaining([
                      { name: { contains: 'tea', mode: 'insensitive' } },
                      { sku: { contains: 'tea', mode: 'insensitive' } },
                    ]),
                  }),
                }),
              ]),
            }),
          }),
        ]),
      }),
    }));
  });

  it('paginates transfer movements separately from other movements', async () => {
    const rows = [{ id: 'movement-id' }];
    const prisma = {
      stockMovement: {
        count: jest.fn().mockResolvedValue(12),
        findMany: jest.fn().mockResolvedValue(rows),
      },
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(service.movementsPage('business-id', { page: 2, limit: 10 }, true)).resolves.toEqual({
      data: rows,
      meta: {
        total: 12,
        page: 2,
        limit: 10,
        totalPages: 2,
        hasNextPage: false,
        hasPrevPage: true,
      },
    });

    expect(prisma.stockMovement.findMany).toHaveBeenCalledWith(expect.objectContaining({
      skip: 10,
      take: 10,
      where: expect.objectContaining({
        branch: { businessId: 'business-id' },
        type: { in: ['IN_TRANSFER', 'OUT_TRANSFER'] },
      }),
    }));
  });

  it('records stock operations against the selected branch', async () => {
    const tx = {
      branch: { findFirst: jest.fn().mockResolvedValue({ id: 'branch-id' }) },
      productVariant: { findFirst: jest.fn().mockResolvedValue({
        purchasePrice: 10,
        combinationKey: null,
        product: { hasVariants: false, unit: { quantityType: 'WHOLE' } },
      }) },
      stockBalance: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn(),
      },
      stockMovement: { create: jest.fn().mockResolvedValue({ id: 'movement-id' }) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await service.stockOperation('business-id', 'user-id', {
      branchId: 'branch-id',
      variantId: 'variant-id',
      type: 'IN',
      quantity: 5,
      unitCost: 10,
    });

    expect(tx.stockBalance.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { branchId_variantId: { branchId: 'branch-id', variantId: 'variant-id' } },
      create: expect.objectContaining({ branchId: 'branch-id', variantId: 'variant-id', quantity: 5 }),
    }));
    expect(tx.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        branchId: 'branch-id',
        variantId: 'variant-id',
        type: 'MANUAL_IN',
      }),
    });
  });

  it('rejects unsupported stock operations', async () => {
    const prisma = { $transaction: jest.fn() };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(service.stockOperation('business-id', 'user-id', {
      branchId: 'branch-id',
      variantId: 'variant-id',
      type: 'UNSUPPORTED',
      quantity: 5,
    })).rejects.toThrow('Unsupported stock operation');
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('moves stock between branches', async () => {
    const tx = {
      branch: {
        findFirst: jest.fn()
          .mockResolvedValueOnce({ id: 'from-branch' })
          .mockResolvedValueOnce({ id: 'to-branch' }),
      },
      productVariant: {
        findFirst: jest.fn().mockResolvedValue({
          combinationKey: null,
          product: { hasVariants: false, unit: { quantityType: 'WHOLE' } },
        }),
      },
      stockBalance: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'balance-id',
          quantity: 8,
          averageCost: 12,
        }),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn(),
      },
      stockMovement: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await service.transfer('business-id', 'user-id', {
      fromBranchId: 'from-branch',
      toBranchId: 'to-branch',
      variantId: 'variant-id',
      quantity: 3,
    });

    expect(tx.stockBalance.updateMany).toHaveBeenCalledWith({
      where: { id: 'balance-id', quantity: { gte: 3 } },
      data: { quantity: { decrement: 3 } },
    });
    expect(tx.stockBalance.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { branchId_variantId: { branchId: 'to-branch', variantId: 'variant-id' } },
    }));
    expect(tx.stockMovement.create).toHaveBeenNthCalledWith(1, {
      data: expect.objectContaining({ branchId: 'from-branch', type: 'OUT_TRANSFER' }),
    });
    expect(tx.stockMovement.create).toHaveBeenNthCalledWith(2, {
      data: expect.objectContaining({ branchId: 'to-branch', type: 'IN_TRANSFER' }),
    });
  });

  it('rejects quantities with more than 3 decimal places on decimal units and handles 0.5 KG movements accurately', async () => {
    const tx = {
      branch: { findFirst: jest.fn().mockResolvedValue({ id: 'branch-id' }) },
      productVariant: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'variant-kg',
          combinationKey: null,
          purchasePrice: 100,
          product: {
            hasVariants: false,
            unit: { decimalPlaces: 3, quantityType: 'DECIMAL' },
          },
        }),
      },
      stockBalance: {
        findUnique: jest.fn().mockResolvedValue({ id: 'bal-1', quantity: 1.0, averageCost: 100 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn(),
      },
      stockMovement: { create: jest.fn().mockResolvedValue({ id: 'mov-1' }) },
    };
    const prisma = {
      $transaction: jest.fn((callback: (transaction: typeof tx) => unknown) => callback(tx)),
    };
    const service = new ProductsService(prisma as unknown as PrismaService);

    await expect(
      service.stockOperation('business-id', 'user-id', {
        branchId: 'branch-id',
        variantId: 'variant-kg',
        type: 'IN',
        quantity: 1.2345,
      }),
    ).rejects.toThrow('Quantity supports at most 3 decimal places for this unit');

    await service.stockOperation('business-id', 'user-id', {
      branchId: 'branch-id',
      variantId: 'variant-kg',
      type: 'OUT',
      quantity: 0.5,
    });
    expect(tx.stockBalance.updateMany).toHaveBeenCalledWith({
      where: { branchId: 'branch-id', variantId: 'variant-kg', quantity: { gte: 0.5 } },
      data: { quantity: { decrement: 0.5 } },
    });
    expect(tx.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ quantity: 0.5, type: 'MANUAL_OUT' }),
    });
  });

});
