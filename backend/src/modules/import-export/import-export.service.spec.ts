import ExcelJS from 'exceljs';
import * as XLSX from 'xlsx';
import { ImportExportRegistry } from './import-export.registry';
import { ImportExportService } from './import-export.service';

describe('ImportExportService templates and catalog parsing', () => {
  const user: any = { id: 'user-1', businessId: 'business-1' };

  function service() {
    const prisma: any = {
      category: { findMany: jest.fn().mockResolvedValue([{ name: 'Apparel' }, { name: 'Footwear' }]) },
      brand: { findMany: jest.fn().mockResolvedValue([{ name: 'Acme' }]) },
      unit: { findMany: jest.fn().mockResolvedValue([{ id: 'unit-1', name: 'Pieces', symbol: 'PCS', isDefault: true }]) },
      taxRate: { findMany: jest.fn().mockResolvedValue([{ id: 'tax-5', rate: 5, isDefault: true }, { id: 'tax-18', rate: 18, isDefault: false }]) },
      branch: { findMany: jest.fn().mockResolvedValue([{ id: 'branch-1', code: 'HQ' }]) },
      product: { findMany: jest.fn().mockResolvedValue([]) },
      productVariant: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue([
        { tableName: 'categories', columnName: 'is_active' },
        { tableName: 'brands', columnName: 'is_active' },
        { tableName: 'units', columnName: 'is_active' },
        { tableName: 'tax_rates', columnName: 'is_active' },
        { tableName: 'branches', columnName: 'is_active' },
      ]),
      importExportJob: { create: jest.fn().mockImplementation(({ data }) => ({ id: 'job-1', status: data.status })), findUnique: jest.fn().mockResolvedValue(null), findFirst: jest.fn().mockResolvedValue(null) },
    };
    return { instance: new ImportExportService(prisma, {} as any, new ImportExportRegistry()), prisma };
  }

  it('generates products-import.xlsx with required Standard Products columns and 20-row Example sheet', async () => {
    const { instance } = service();
    const result = await instance.template(user, 'catalog');
    expect(result.fileName).toBe('products-import.xlsx');
    const workbook = XLSX.read(result.body, { type: 'buffer' });
    expect(workbook.SheetNames).toEqual([
      'Instructions',
      'Standard Products',
      'Variant Products',
      'Variants',
      'Example - Standard Products',
      'Example - Variant Products',
      'Example - Variants',
    ]);
    const stdHeaders = XLSX.utils.sheet_to_json(workbook.Sheets['Standard Products'], { header: 1 })[0] as string[];
    expect(stdHeaders).toEqual([
      'Product Name *',
      'Product SKU *',
      'Product Barcode *',
      'HSN Code *',
      'Unit *',
      'GST Rate *',
      'GST Inclusive *',
      'Purchase Price *',
      'MRP *',
      'Retail Price *',
      'Minimum Stock Level *',
      'Opening Stock *',
      'Opening Stock Branch Code *',
      'Batch Number',
      'Serial Number',
      'Manufacturing Date',
      'Expiry Date',
    ]);
    const exampleRows = XLSX.utils.sheet_to_json(workbook.Sheets['Example - Standard Products'], { header: 1 });
    expect(exampleRows).toHaveLength(21);
    const exampleVariantProductRows = XLSX.utils.sheet_to_json(workbook.Sheets['Example - Variant Products'], { header: 1 });
    expect(exampleVariantProductRows).toHaveLength(21);
    const exampleVariantRows = XLSX.utils.sheet_to_json(workbook.Sheets['Example - Variants'], { header: 1 });
    expect(exampleVariantRows).toHaveLength(41);
    const varProductHeaders = XLSX.utils.sheet_to_json(workbook.Sheets['Variant Products'], { header: 1 })[0] as string[];
    expect(varProductHeaders).toEqual(['Product Name *', 'Product SKU *', 'HSN Code *', 'Unit *', 'GST Rate *', 'GST Inclusive *']);
    const variantHeaders = XLSX.utils.sheet_to_json(workbook.Sheets['Variants'], { header: 1 })[0] as string[];
    expect(variantHeaders).toEqual([
      'Parent Product SKU *', 'Variant SKU *', 'Variant Barcode *', 'Purchase Price *', 'MRP *', 'Retail Price *',
      'Minimum Stock Level *', 'GST Rate', 'GST Inclusive', 'Opening Stock *', 'Opening Stock Branch Code *',
      'Batch Number', 'Serial Number', 'Manufacturing Date', 'Expiry Date',
      'Attribute 1 Name', 'Attribute 1 Value', 'Attribute 2 Name', 'Attribute 2 Value', 'Attribute 3 Name', 'Attribute 3 Value',
    ]);
  });

  it('generates an Excel-only template with high-contrast header styling', async () => {
    const { instance } = service();
    const res = await instance.template(user, 'catalog');
    expect(res).toEqual(expect.objectContaining({ contentType: expect.stringContaining('spreadsheetml') }));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body as Buffer);
    const cellA1 = wb.getWorksheet('Standard Products')!.getCell('A1');
    expect((cellA1.fill as any)?.fgColor?.argb).toBe('1E3A5F');
    expect(cellA1.font?.color?.argb).toBe('FFFFFF');
    await expect(instance.validate(user, 'catalog', { originalname: 'template.csv', size: 1, buffer: Buffer.from('Product SKU') })).rejects.toThrow('Only Excel');
  });

  it('loads reference data for legacy tenants without is_active columns', async () => {
    const { instance, prisma } = service();
    prisma.$queryRaw.mockResolvedValueOnce([]);
    await expect(instance.template(user, 'catalog')).resolves.toEqual(expect.objectContaining({ contentType: expect.stringContaining('spreadsheetml') }));
  });

  it('parses separate Standard Products, Variant Products, and Variants sheets with leading zeros and dynamic attributes', async () => {
    const { instance, prisma } = service();
    const template = await instance.template(user, 'catalog');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(template.body as Buffer);
    workbook.getWorksheet('Standard Products')!.addRow(['Plain Tee', '000100', '890000100', '6109', 'PCS', 5, 'FALSE', 250, 499, 449, 5, 25, 'MAIN']);
    workbook.getWorksheet('Variant Products')!.addRow(['Cotton Shirt', '000123', '6205', 'PCS', 5, 'TRUE']);
    workbook.getWorksheet('Variants')!.addRow(['000123', '000123-RED', '890000123', 450, '1,299.000', 899, 2, '', '', 10, 'HQ', '', '', '', '', 'Colour', 'Red', 'Size', 'M', '', '']);
    const result = await instance.validate(user, 'catalog', { originalname: 'filled.xlsx', size: 1, buffer: Buffer.from(await workbook.xlsx.writeBuffer()) });
    expect(result.errors).toEqual([]);
    expect(result.validRows).toBe(2);
    expect(prisma.importExportJob.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ validation: expect.objectContaining({ version: 2 }) }) }));
    const rows = prisma.importExportJob.create.mock.calls[0][0].data.validation.rows;
    expect(rows[0]).toEqual(expect.objectContaining({ sku: '000100', hasVariants: 'FALSE' }));
    expect(rows[1]).toEqual(expect.objectContaining({ sku: '000123', hasVariants: 'TRUE' }));
    expect(rows[2]).toEqual(expect.objectContaining({ sku: '000123', variantSku: '000123-RED', variantAttributes: JSON.stringify({ Colour: 'Red', Size: 'M' }) }));

    const dto = await (instance as any).toProductDto('business-1', [
      rows[1],
      rows[2],
      { ...rows[2], variantSku: '000123-BLU', taxRate: '18', isTaxInclusive: 'FALSE' },
    ]);
    expect(dto.variants).toHaveLength(2);
    expect(dto.variants[0]).toEqual(expect.objectContaining({ sku: '000123-RED', taxRateId: 'tax-5', isTaxInclusive: true }));
    expect(dto.variants[1]).toEqual(expect.objectContaining({ sku: '000123-BLU', taxRateId: 'tax-18', isTaxInclusive: false }));
  });

  it('skips duplicate Product SKU and Variant SKU already present in the database and keeps new variants for existing parents', async () => {
    const { instance, prisma } = service();
    prisma.product.findMany.mockResolvedValueOnce([{ sku: '000100' }, { sku: '000123' }]);
    prisma.productVariant.findMany.mockResolvedValueOnce([{ sku: '000123-RED' }]);
    const template = await instance.template(user, 'catalog');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(template.body as Buffer);
    workbook.getWorksheet('Standard Products')!.addRow(['Plain Tee', '000100', '890000100', '6109', 'PCS', 5, 'FALSE', 250, 499, 449, 5, 25, 'MAIN']);
    workbook.getWorksheet('Variant Products')!.addRow(['Cotton Shirt', '000123', '6205', 'PCS', 5, 'TRUE']);
    workbook.getWorksheet('Variants')!.addRow(['000123', '000123-RED', '890000123', 450, 999, 899, 2, '', '', 10, 'HQ', '', '', '', '', 'Colour', 'Red', 'Size', 'M', '', '']);
    workbook.getWorksheet('Variants')!.addRow(['000123', '000123-BLU', '890000124', 450, 999, 899, 2, '', '', 10, 'HQ', '', '', '', '', 'Colour', 'Blue', 'Size', 'L', '', '']);
    const result = await instance.validate(user, 'catalog', { originalname: 'dup.xlsx', size: 1, buffer: Buffer.from(await workbook.xlsx.writeBuffer()) });
    expect(result.errors).toEqual([]);
    expect(result.skippedRows).toBe(2);
    expect(result.validRows).toBe(1);
  });

  it('allows fractional KG stock (75.75, 300.25, 45.5, 30.25, 18) and isolates failing variant errors to their own row', async () => {
    const kgUnit = { id: 'unit-kg', name: 'Kilogram', symbol: 'KG', isDefault: false, decimalPlaces: 3, quantityType: 'DECIMAL' };
    const pcsUnit = { id: 'unit-pcs', name: 'Pieces', symbol: 'PCS', isDefault: true, decimalPlaces: 0, quantityType: 'WHOLE' };
    const prisma: any = {
      category: { findMany: jest.fn().mockResolvedValue([]) },
      brand: { findMany: jest.fn().mockResolvedValue([]) },
      unit: {
        findMany: jest.fn().mockResolvedValue([pcsUnit, kgUnit]),
        findFirst: jest.fn().mockImplementation(({ where }: any) =>
          Promise.resolve(where.id === 'unit-kg' ? kgUnit : pcsUnit),
        ),
      },
      taxRate: { findMany: jest.fn().mockResolvedValue([{ id: 'tax-5', rate: 5, isDefault: true }]) },
      branch: {
        findMany: jest.fn().mockResolvedValue([{ id: 'branch-1', code: 'HQ' }]),
        findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', code: 'HQ' }),
      },
      product: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
      productVariant: {
        findFirst: jest.fn().mockImplementation(({ where }: any) =>
          Promise.resolve({ id: `var-${where.sku}`, sku: where.sku }),
        ),
        findMany: jest.fn().mockResolvedValue([]),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      importExportJob: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'job-kg',
          businessId: 'business-1',
          operation: 'catalog',
          mode: 'CREATE_OR_UPDATE',
          validation: {
            rows: [
              { __row: 4, __sheet: 'Standard Products', __kind: 'standard_product', name: 'Veg', sku: 'STD-VEG-103', unit: 'KG', taxRate: 5, purchasePrice: 50, mrp: 80, retailPrice: 70, minStockLevel: 5, openingStock: 75.75, openingStockBranch: 'HQ' },
              { __row: 15, __sheet: 'Standard Products', __kind: 'standard_product', name: 'Atta', sku: 'STD-ATA-114', unit: 'KG', taxRate: 5, purchasePrice: 40, mrp: 60, retailPrice: 55, minStockLevel: 10, openingStock: 300.25, openingStockBranch: 'HQ' },
              { __row: 20, __sheet: 'Variant Products', __kind: 'variant_product', name: 'Pet Food', sku: 'VP-PET-224', unit: 'KG', taxRate: 5, hasVariants: 'TRUE' },
              { __row: 85, __sheet: 'Variants', __kind: 'variant', sku: 'VP-PET-224', variantSku: 'VP-PET-224-SMALL-CHKN-3', purchasePrice: 100, mrp: 150, retailPrice: 140, minStockLevel: 2, openingStock: 45.5, openingStockBranch: 'HQ' },
              { __row: 86, __sheet: 'Variants', __kind: 'variant', sku: 'VP-PET-224', variantSku: 'VP-PET-224-MED-LAMB-10', purchasePrice: 200, mrp: 300, retailPrice: 280, minStockLevel: 2, openingStock: 30.25, openingStockBranch: 'HQ' },
              { __row: 87, __sheet: 'Variants', __kind: 'variant', sku: 'VP-PET-224', variantSku: 'VP-PET-224-LRG-BEEF-20', purchasePrice: 300, mrp: 450, retailPrice: 420, minStockLevel: 2, openingStock: 18, openingStockBranch: 'HQ' },
              { __row: 90, __sheet: 'Standard Products', __kind: 'standard_product', name: 'Whole Item', sku: 'STD-PCS-001', unit: 'PCS', taxRate: 5, purchasePrice: 10, mrp: 20, retailPrice: 15, minStockLevel: 1, openingStock: 2.5, openingStockBranch: 'HQ' },
              { __row: 91, __sheet: 'Variant Products', __kind: 'variant_product', name: 'Shirt', sku: 'VP-SHT-001', unit: 'PCS', taxRate: 5, hasVariants: 'TRUE' },
              { __row: 92, __sheet: 'Variants', __kind: 'variant', sku: 'VP-SHT-001', variantSku: 'VP-SHT-001-BAD', purchasePrice: 10, mrp: 20, retailPrice: 15, minStockLevel: 1, openingStock: 2.5, openingStockBranch: 'HQ' },
              { __row: 93, __sheet: 'Variants', __kind: 'variant', sku: 'VP-SHT-001', variantSku: 'VP-SHT-001-OK', purchasePrice: 10, mrp: 20, retailPrice: 15, minStockLevel: 1, openingStock: 5, openingStockBranch: 'HQ' },
            ],
          },
        }),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'job-kg', ...data })),
      },
    };
    const productsMock: any = {
      create: jest.fn().mockImplementation((_b: any, _br: any, dto: any) => Promise.resolve({ id: `prod-${dto.sku}`, ...dto })),
      updateProduct: jest.fn(),
      stockOperation: jest.fn().mockResolvedValue({ id: 'mov-1' }),
    };
    const instance = new ImportExportService(prisma, productsMock, new ImportExportRegistry());
    const result: any = await (instance as any).process(user as any, 'job-kg');

    expect(result.successRows).toBe(6);
    expect(result.failedRows).toBe(2);
    expect(result.result.errors).toHaveLength(2);
    expect(result.result.errors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ row: 90, message: 'The selected unit only allows whole-number quantities' }),
        expect.objectContaining({ row: 92, message: 'The selected unit only allows whole-number quantities' }),
      ]),
    );
    expect(productsMock.stockOperation).toHaveBeenCalledWith(
      'business-1',
      'user-1',
      expect.objectContaining({ quantity: 75.75 }),
      expect.anything(),
    );
    expect(productsMock.stockOperation).toHaveBeenCalledWith(
      'business-1',
      'user-1',
      expect.objectContaining({ quantity: 45.5 }),
      expect.anything(),
    );
    expect(productsMock.stockOperation).toHaveBeenCalledWith(
      'business-1',
      'user-1',
      expect.objectContaining({ quantity: 18 }),
      expect.anything(),
    );
  });

  it('posts one consolidated opening stock journal per branch on catalog import without affecting purchases', async () => {
    const pcsUnit = { id: 'unit-1', name: 'Pieces', symbol: 'PCS', isDefault: true, decimalPlaces: 0, quantityType: 'WHOLE' };
    const prisma: any = {
      unit: { findMany: jest.fn().mockResolvedValue([pcsUnit]), findFirst: jest.fn().mockResolvedValue(pcsUnit) },
      category: { findMany: jest.fn().mockResolvedValue([]) },
      brand: { findMany: jest.fn().mockResolvedValue([]) },
      taxRate: { findMany: jest.fn().mockResolvedValue([{ id: 'tax-5', rate: 5, isDefault: true }]) },
      branch: { findMany: jest.fn().mockResolvedValue([{ id: 'branch-1', code: 'HQ' }]), findFirst: jest.fn().mockResolvedValue({ id: 'branch-1', code: 'HQ' }) },
      product: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([]) },
      productVariant: { findFirst: jest.fn().mockResolvedValue({ id: 'var-1', sku: 'SKU-1' }), findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn().mockImplementation(async (cb: any) => cb({ id: 'tx-1' })),
      importExportJob: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'job-open-1',
          businessId: 'business-1',
          fileName: 'opening.xlsx',
          operation: 'catalog',
          mode: 'CREATE_OR_UPDATE',
          validation: {
            rows: [
              { __row: 2, __sheet: 'Standard Products', __kind: 'standard_product', name: 'Item A', sku: 'SKU-A', unit: 'PCS', taxRate: 5, purchasePrice: 50, mrp: 80, retailPrice: 70, minStockLevel: 1, openingStock: 10, openingStockBranch: 'HQ' },
              { __row: 3, __sheet: 'Standard Products', __kind: 'standard_product', name: 'Item B', sku: 'SKU-B', unit: 'PCS', taxRate: 5, purchasePrice: 25, mrp: 40, retailPrice: 35, minStockLevel: 1, openingStock: 4, openingStockBranch: 'HQ' },
            ],
          },
        }),
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 'job-open-1', ...data })),
      },
    };
    const productsMock: any = {
      create: jest.fn().mockImplementation((_b: any, _br: any, dto: any) => Promise.resolve({ id: `prod-${dto.sku}`, ...dto })),
      updateProduct: jest.fn(),
      stockOperation: jest.fn().mockResolvedValue({ id: 'mov-1' }),
    };
    const accountingMock: any = {
      postOpeningStockJournal: jest.fn().mockResolvedValue({ id: 'jrn-open-1' }),
    };
    const instance = new ImportExportService(prisma, productsMock, new ImportExportRegistry(), accountingMock);
    const result: any = await (instance as any).process(user as any, 'job-open-1');

    expect(result.status).toBe('COMPLETED');
    expect(accountingMock.postOpeningStockJournal).toHaveBeenCalledTimes(1);
    expect(accountingMock.postOpeningStockJournal).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        businessId: 'business-1',
        branchId: 'branch-1',
        amount: 600,
        idempotencyKey: 'opening-stock-import:job-open-1:branch-1',
      }),
    );
  });
});
