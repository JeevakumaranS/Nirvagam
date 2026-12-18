import { BadRequestException, ForbiddenException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { createHash } from 'crypto';
import { Prisma } from '@prisma/tenant-client';
import { PrismaService } from '../../prisma/prisma.service';
import { AccountingService } from '../accounting/accounting.service';
import { ProductsService } from '../products/products.service';
import { AuthUser, roundQuantity, validateUnitQuantity } from '@nirvagam/shared';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import { INVENTORY_CATALOG_FIELDS, INVENTORY_MOVEMENT_FIELDS, INVENTORY_STANDARD_TEMPLATE_FIELDS, INVENTORY_TRANSFER_FIELDS, INVENTORY_VARIANT_PRODUCT_FIELDS, INVENTORY_VARIANT_TEMPLATE_FIELDS, ImportExportRegistry, ImportFieldDefinition } from './import-export.registry';

type Row = { [key: string]: any; __row: number; __sheet?: string };
type UploadedImportFile = { originalname: string; size: number; buffer: Buffer };

function attributePairHeaders(count = 10) {
  return Array.from({ length: count }, (_, index) => [`Attribute ${index + 1} Name`, `Attribute ${index + 1} Value`]).flat();
}

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const headerFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: '1E3A5F' } };
const optionalHeaderFill = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: '334155' } };

function columnLetter(index1Based: number): string {
  let n = index1Based;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out || 'A';
}

function styleEntrySheet(sheet: ExcelJS.Worksheet, fields: ImportFieldDefinition[]) {
  sheet.views = [{ state: 'frozen', ySplit: 1, activeCell: 'A2' }];
  if (fields.length > 0) {
    sheet.autoFilter = { from: 'A1', to: `${columnLetter(fields.length)}1` };
  }
  sheet.getRow(1).height = 28;
  fields.forEach((field, index) => {
    const colIdx = index + 1;
    const cell = sheet.getCell(1, colIdx);
    cell.value = `${field.header}${field.required ? ' *' : ''}`;
    cell.font = { bold: true, size: 11, color: { argb: 'FFFFFF' } };
    cell.fill = field.required ? headerFill : optionalHeaderFill;
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: '1E293B' } },
      bottom: { style: 'medium', color: { argb: '0F172A' } },
      left: { style: 'thin', color: { argb: '475569' } },
      right: { style: 'thin', color: { argb: '475569' } },
    };
    sheet.getColumn(colIdx).width = Math.max(16, Math.min(34, field.header.length + 7));
    if (field.type === 'number') sheet.getColumn(colIdx).numFmt = '#,##0.000';
    if (field.type === 'text') sheet.getColumn(colIdx).numFmt = '@';
  });
}

function addListValidation(sheet: ExcelJS.Worksheet, column: number, range: string) {
  if (column > 0 && range) (sheet as any).dataValidations.add(`${sheet.getColumn(column).letter}2:${sheet.getColumn(column).letter}1000`, { type: 'list', allowBlank: true, formulae: [range], showErrorMessage: true });
}

async function formattedWorkbook(input: {
  references: Record<string, string[]>;
  examples: Record<string, unknown[][]>;
  standardFields?: ImportFieldDefinition[];
  variantProductFields?: ImportFieldDefinition[];
  productFields: ImportFieldDefinition[];
  variantFields: ImportFieldDefinition[];
}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Nirvagam'; workbook.created = new Date();
  const instructions = workbook.addWorksheet('Instructions');
  instructions.columns = [{ width: 24 }, { width: 100 }];
  instructions.addRow(['Nirvagam Inventory Catalog Template', 'Version 2']);
  instructions.addRow(['How to use', 'Fill only the data sheets (Standard Products, Variant Products, and Variants). Do not add stock quantities to catalog updates unless creating opening stock for a new product.']);
  instructions.addRow(['Required fields', 'Headers marked with * (dark navy header) are required.']);
  instructions.addRow(['Standard Products', 'Use the Standard Products sheet for items without variants (single SKU, barcode, price, and optional opening stock).']);
  instructions.addRow(['Variant Products', 'Enter parent items in Variant Products and each size/colour option in Variants using the parent Product SKU.']);
  instructions.addRow(['Barcodes', 'Standard products use Product Barcode. Variant products enter each barcode on its Variant row.']);
  instructions.addRow(['References', 'Use active Units, GST Rates, and Branch Codes configured in Settings. Unknown units, GST rates, and branches are rejected.']);
  instructions.addRow(['Leading zeros', 'SKU, barcode and HSN columns are stored as text. Do not prepend an apostrophe.']);
  instructions.addRow(['Note - More Attributes', 'If you need more attributes on the Variants sheet, create new columns using the same naming pattern: Attribute 4 Name, Attribute 4 Value, Attribute 5 Name, Attribute 5 Value, etc. (up to 20).']);
  instructions.addRow(['Note - Variant GST', 'If a variant row does not have GST Rate or GST Inclusive, it will automatically be inherited from its parent row in Variant Products.']);
  instructions.getRow(1).font = { bold: true, size: 15, color: { argb: 'FFFFFF' } }; instructions.getRow(1).fill = headerFill;
  instructions.getColumn(1).font = { bold: true }; instructions.eachRow((row) => { row.alignment = { wrapText: true, vertical: 'top' }; row.height = 30; });

  const standardSheet = input.standardFields?.length ? workbook.addWorksheet('Standard Products') : null;
  if (standardSheet && input.standardFields) styleEntrySheet(standardSheet, input.standardFields);

  const variantProductSheet = input.variantProductFields?.length ? workbook.addWorksheet('Variant Products') : null;
  if (variantProductSheet && input.variantProductFields) styleEntrySheet(variantProductSheet, input.variantProductFields);

  const products = !standardSheet && !variantProductSheet && input.productFields.length ? workbook.addWorksheet('Products') : null;
  if (products) styleEntrySheet(products, input.productFields);

  const variants = input.variantFields.length ? workbook.addWorksheet('Variants') : null;
  if (variants) styleEntrySheet(variants, input.variantFields);

  const exampleStandardSheet = input.examples.Standard20?.length
    ? workbook.addWorksheet('Example - Standard Products')
    : null;
  if (exampleStandardSheet && input.standardFields?.length && input.examples.Standard20?.length) {
    styleEntrySheet(exampleStandardSheet, input.standardFields);
    input.examples.Standard20.forEach((row) => exampleStandardSheet.addRow(row));
  }

  const exampleVariantProductSheet = input.examples.VariantProducts20?.length
    ? workbook.addWorksheet('Example - Variant Products')
    : null;
  if (exampleVariantProductSheet && input.variantProductFields?.length && input.examples.VariantProducts20?.length) {
    styleEntrySheet(exampleVariantProductSheet, input.variantProductFields);
    input.examples.VariantProducts20.forEach((row) => exampleVariantProductSheet.addRow(row));
  }

  const exampleVariantSheet = input.examples.Variants20?.length
    ? workbook.addWorksheet('Example - Variants')
    : null;
  if (exampleVariantSheet && input.variantFields.length && input.examples.Variants20?.length) {
    styleEntrySheet(exampleVariantSheet, input.variantFields);
    input.examples.Variants20.forEach((row) => exampleVariantSheet.addRow(row));
  }

  const inlineList = (items?: string[]) => {
    const unique = [...new Set((items || []).map((v) => String(v).trim()).filter(Boolean))];
    if (!unique.length) return '';
    const joined = unique.join(',');
    return joined.length <= 250 ? `"${joined}"` : '';
  };

  const applyProductValidations = (sheet: ExcelJS.Worksheet, fields: ImportFieldDefinition[]) => {
    const headers = fields.map((f) => f.header);
    addListValidation(sheet, headers.indexOf('Category') + 1, inlineList(input.references.Categories));
    addListValidation(sheet, headers.indexOf('Brand') + 1, inlineList(input.references.Brands));
    addListValidation(sheet, headers.indexOf('Unit') + 1, inlineList(input.references.Units));
    addListValidation(sheet, headers.indexOf('GST Rate') + 1, inlineList(input.references['GST Rates']));
    addListValidation(sheet, headers.indexOf('GST Inclusive') + 1, '"TRUE,FALSE"');
    addListValidation(sheet, headers.indexOf('Has Variants') + 1, '"TRUE,FALSE"');
    addListValidation(sheet, headers.indexOf('Opening Stock Branch Code') + 1, inlineList(input.references.Branches));
  };

  if (standardSheet && input.standardFields) applyProductValidations(standardSheet, input.standardFields);
  if (variantProductSheet && input.variantProductFields) applyProductValidations(variantProductSheet, input.variantProductFields);
  if (products) applyProductValidations(products, input.productFields);

  if (variants) {
    const variantHeader = input.variantFields.map((field) => field.header);
    addListValidation(variants, variantHeader.indexOf('GST Rate') + 1, inlineList(input.references['GST Rates']));
    addListValidation(variants, variantHeader.indexOf('GST Inclusive') + 1, '"TRUE,FALSE"');
    addListValidation(variants, variantHeader.indexOf('Opening Stock Branch Code') + 1, inlineList(input.references.Branches));
  }
  workbook.views = [{ x: 0, y: 0, width: 1200, height: 800, firstSheet: 1, activeTab: 1, visibility: 'visible' }];
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

async function workbookBuffer(sheets: Record<string, unknown[][]>) {
  const workbook = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) {
    const sheet = workbook.addWorksheet(name);
    rows.forEach((row) => sheet.addRow(row));
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.autoFilter = { from: 'A1', to: `${String.fromCharCode(64 + Math.min((rows[0] || []).length, 26))}1` };
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFF' } };
    sheet.getRow(1).fill = headerFill;
    sheet.columns.forEach((column) => { column.width = 20; });
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

@Injectable()
export class ImportExportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly products: ProductsService,
    private readonly registry: ImportExportRegistry,
    @Optional() private readonly accounting?: AccountingService,
  ) {
    registry.register({ operation: 'catalog', label: 'Inventory catalog', fields: INVENTORY_CATALOG_FIELDS });
    registry.register({ operation: 'movements', label: 'Bulk stock movements', fields: INVENTORY_MOVEMENT_FIELDS });
    registry.register({ operation: 'transfers', label: 'Branch transfers', fields: INVENTORY_TRANSFER_FIELDS });
  }

  adapters() { return this.registry.list(); }

  async template(user: AuthUser, operation: string) {
    const adapter = this.registry.get(operation);
    if (!adapter) throw new NotFoundException('Import template not found');
    if (operation === 'catalog') return this.catalogWorkbook(user);
    const fields = adapter.fields;
    const headers = fields.map((field) => field.header);
    const example = Object.fromEntries(fields.map((field) => [field.header, field.required ? `EXAMPLE_${field.key}` : '']));
    const body = await formattedWorkbook({ references: { Categories: [], Brands: [], Units: [], 'GST Rates': [], Branches: [] }, examples: { Products: [headers, headers.map((header) => example[header])], Variants: [] }, productFields: fields, variantFields: [] });
    return { fileName: `nirvagam-${operation}-template-v2.xlsx`, contentType: XLSX_MIME, body };
  }

  private async catalogWorkbook(user: AuthUser) {
    // Some existing tenant schemas predate the optional is_active columns on
    // categories, brands, and units. Detect those columns instead of making
    // template download depend on every tenant having the latest schema.
    const activeColumns = await this.prisma.$queryRaw<Array<{ tableName: string; columnName: string }>>(Prisma.sql`
      SELECT table_name AS "tableName", column_name AS "columnName"
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name IN ('categories', 'brands', 'units', 'tax_rates', 'branches')
        AND column_name = 'is_active'
    `);
    const hasActive = (tableName: string) => activeColumns.some((column) => column.tableName === tableName && column.columnName === 'is_active');
    const [categories, brands, units, taxes, branches] = await Promise.all([
      this.prisma.category.findMany({ where: { businessId: user.businessId, ...(hasActive('categories') ? { isActive: true } : {}) }, select: { name: true }, orderBy: { name: 'asc' } }),
      this.prisma.brand.findMany({ where: { businessId: user.businessId, ...(hasActive('brands') ? { isActive: true } : {}) }, select: { name: true }, orderBy: { name: 'asc' } }),
      this.prisma.unit.findMany({ where: { businessId: user.businessId, ...(hasActive('units') ? { isActive: true } : {}) }, select: { name: true, symbol: true, isDefault: true }, orderBy: { symbol: 'asc' } }),
      this.prisma.taxRate.findMany({ where: { businessId: user.businessId, ...(hasActive('tax_rates') ? { isActive: true } : {}) }, select: { rate: true, isDefault: true }, orderBy: { rate: 'asc' } }),
      this.prisma.branch.findMany({ where: { businessId: user.businessId, ...(hasActive('branches') ? { isActive: true } : {}) }, select: { code: true }, orderBy: { code: 'asc' } }),
    ]);
    const defaultUnit = units.find((u) => u.isDefault)?.symbol || units[0]?.symbol || 'PCS';
    const defaultTax = Number(taxes.find((t) => t.isDefault)?.rate ?? taxes[0]?.rate ?? 18);
    const defaultBranch = branches[0]?.code || 'MAIN';
    const standardFields = INVENTORY_STANDARD_TEMPLATE_FIELDS;
    const variantProductFields = INVENTORY_VARIANT_PRODUCT_FIELDS;
    const variantFields = INVENTORY_VARIANT_TEMPLATE_FIELDS;
    const sampleStandardItems = [
      ['Basmati Rice 5kg', 'STD-RICE-001', '890100000001', '1006', defaultUnit, defaultTax, 'FALSE', 420, 550, 495, 10, 50, defaultBranch, 'BATCH-RICE-01', 'SN-RICE-001', '2026-01-15', '2027-01-14'],
      ['Sunflower Oil 1L', 'STD-OIL-002', '890100000002', '1512', defaultUnit, defaultTax, 'FALSE', 135, 175, 160, 15, 80, defaultBranch, 'BATCH-OIL-02', 'SN-OIL-002', '2026-02-01', '2027-01-31'],
      ['Organic Toor Dal 1kg', 'STD-DAL-003', '890100000003', '0713', defaultUnit, defaultTax, 'FALSE', 140, 185, 168, 12, 60, defaultBranch, 'BATCH-DAL-03', 'SN-DAL-003', '2026-01-20', '2026-12-31'],
      ['Whole Wheat Atta 10kg', 'STD-ATTA-004', '890100000004', '1101', defaultUnit, defaultTax, 'FALSE', 360, 460, 420, 8, 40, defaultBranch, 'BATCH-ATTA-04', 'SN-ATTA-004', '2026-02-10', '2026-08-10'],
      ['Crystal Sugar 1kg', 'STD-SUG-005', '890100000005', '1701', defaultUnit, defaultTax, 'FALSE', 42, 55, 49, 20, 100, defaultBranch, 'BATCH-SUG-05', 'SN-SUG-005', '2026-01-10', '2028-01-09'],
      ['Iodized Salt 1kg', 'STD-SLT-006', '890100000006', '2501', defaultUnit, defaultTax, 'FALSE', 18, 28, 25, 25, 120, defaultBranch, 'BATCH-SLT-06', 'SN-SLT-006', '2026-01-05', '2029-01-04'],
      ['Masala Tea Powder 250g', 'STD-TEA-007', '890100000007', '0902', defaultUnit, defaultTax, 'FALSE', 110, 150, 135, 10, 45, defaultBranch, 'BATCH-TEA-07', 'SN-TEA-007', '2026-01-05', '2027-01-04'],
      ['Filter Coffee 200g', 'STD-COF-008', '890100000008', '0901', defaultUnit, defaultTax, 'FALSE', 165, 220, 199, 8, 35, defaultBranch, 'BATCH-COF-08', 'SN-COF-008', '2026-01-12', '2027-01-11'],
      ['Turmeric Powder 100g', 'STD-TUR-009', '890100000009', '0910', defaultUnit, defaultTax, 'FALSE', 28, 42, 36, 15, 75, defaultBranch, 'BATCH-TUR-09', 'SN-TUR-009', '2026-02-15', '2027-02-14'],
      ['Red Chilli Powder 100g', 'STD-CHL-010', '890100000010', '0904', defaultUnit, defaultTax, 'FALSE', 35, 50, 44, 15, 70, defaultBranch, 'BATCH-CHL-10', 'SN-CHL-010', '2026-02-15', '2027-02-14'],
      ['Bath Soap 125g', 'STD-SOP-011', '890100000011', '3401', defaultUnit, defaultTax, 'TRUE', 30, 45, 40, 20, 90, defaultBranch, 'BATCH-SOP-11', 'SN-SOP-011', '2026-01-01', '2028-01-01'],
      ['Herbal Shampoo 200ml', 'STD-SHM-012', '890100000012', '3305', defaultUnit, defaultTax, 'TRUE', 120, 175, 155, 10, 50, defaultBranch, 'BATCH-SHM-12', 'SN-SHM-012', '2026-01-18', '2028-01-17'],
      ['Toothpaste 150g', 'STD-PST-013', '890100000013', '3306', defaultUnit, defaultTax, 'TRUE', 68, 95, 85, 15, 65, defaultBranch, 'BATCH-PST-13', 'SN-PST-013', '2026-02-01', '2027-07-31'],
      ['Detergent Powder 1kg', 'STD-DET-014', '890100000014', '3402', defaultUnit, defaultTax, 'TRUE', 95, 135, 120, 12, 55, defaultBranch, 'BATCH-DET-14', 'SN-DET-014', '2026-01-22', '2028-01-21'],
      ['Dishwash Liquid 500ml', 'STD-DSH-015', '890100000015', '3402', defaultUnit, defaultTax, 'TRUE', 82, 115, 105, 10, 48, defaultBranch, 'BATCH-DSH-15', 'SN-DSH-015', '2026-01-28', '2028-01-27'],
      ['LED Bulb 9W', 'STD-LED-016', '890100000016', '8539', defaultUnit, defaultTax, 'TRUE', 55, 99, 85, 15, 100, defaultBranch, 'BATCH-LED-16', 'SN-LED-016', '2026-01-10', '2029-01-09'],
      ['AA Alkaline Battery 4pk', 'STD-BAT-017', '890100000017', '8506', defaultUnit, defaultTax, 'TRUE', 90, 140, 125, 10, 40, defaultBranch, 'BATCH-BAT-17', 'SN-BAT-017', '2026-01-05', '2029-01-04'],
      ['A4 Copier Paper 500sh', 'STD-PPR-018', '890100000018', '4802', defaultUnit, defaultTax, 'FALSE', 210, 280, 250, 10, 30, defaultBranch, 'BATCH-PPR-18', 'SN-PPR-018', '2026-02-05', '2030-02-04'],
      ['Ballpoint Pen Blue Box', 'STD-PEN-019', '890100000019', '9608', defaultUnit, defaultTax, 'FALSE', 75, 120, 100, 12, 60, defaultBranch, 'BATCH-PEN-19', 'SN-PEN-019', '2026-02-08', '2029-02-07'],
      ['Stainless Steel Bottle 1L', 'STD-BTL-020', '890100000020', '7323', defaultUnit, defaultTax, 'TRUE', 240, 399, 349, 8, 25, defaultBranch, 'BATCH-BTL-20', 'SN-BTL-020', '2026-01-25', '2031-01-24'],
    ];
    const sampleVariantProducts = [
      ['Cotton Formal Shirt', 'VAR-SHIRT-001', '6205', defaultUnit, defaultTax, 'FALSE'],
      ['Slim Fit Chino Trouser', 'VAR-PANT-002', '6203', defaultUnit, defaultTax, 'FALSE'],
      ['Running Sports Shoe', 'VAR-SHOE-003', '6404', defaultUnit, defaultTax, 'TRUE'],
      ['Polo Collar T-Shirt', 'VAR-TEE-004', '6109', defaultUnit, defaultTax, 'FALSE'],
      ['Denim Casual Jacket', 'VAR-JKT-005', '6201', defaultUnit, defaultTax, 'FALSE'],
      ['Cotton Kurta Set', 'VAR-KRT-006', '6204', defaultUnit, defaultTax, 'FALSE'],
      ['Leather Formal Belt', 'VAR-BLT-007', '4203', defaultUnit, defaultTax, 'TRUE'],
      ['Canvas Laptop Backpack', 'VAR-BAG-008', '4202', defaultUnit, defaultTax, 'TRUE'],
      ['Wireless Bluetooth Earbuds', 'VAR-EAR-009', '8518', defaultUnit, defaultTax, 'TRUE'],
      ['Smart Fitness Watch', 'VAR-WCH-010', '8517', defaultUnit, defaultTax, 'TRUE'],
      ['Ceramic Coffee Mug', 'VAR-MUG-011', '6912', defaultUnit, defaultTax, 'TRUE'],
      ['Cotton Bed Sheet Queen', 'VAR-BED-012', '6302', defaultUnit, defaultTax, 'FALSE'],
      ['Microfiber Bath Towel', 'VAR-TWL-013', '6302', defaultUnit, defaultTax, 'FALSE'],
      ['Non-Stick Fry Pan', 'VAR-PAN-014', '7615', defaultUnit, defaultTax, 'TRUE'],
      ['Insulated Lunch Box', 'VAR-LNCH-015', '3924', defaultUnit, defaultTax, 'TRUE'],
      ['Yoga Exercise Mat', 'VAR-YOG-016', '9506', defaultUnit, defaultTax, 'TRUE'],
      ['Kids School Shoe', 'VAR-KSH-017', '6403', defaultUnit, defaultTax, 'FALSE'],
      ['Woolen Winter Sweater', 'VAR-SWT-018', '6110', defaultUnit, defaultTax, 'FALSE'],
      ['UV Polarized Sunglasses', 'VAR-SUN-019', '9004', defaultUnit, defaultTax, 'TRUE'],
      ['Travel Hard Trolley Bag', 'VAR-TRL-020', '4202', defaultUnit, defaultTax, 'TRUE'],
    ];
    const sampleVariants = [
      ['VAR-SHIRT-001', 'VAR-SHIRT-001-WHT-M', '890200000001', 550, 999, 899, 5, '', '', 20, defaultBranch, 'BATCH-SHIRT-01', 'SN-SHIRT-001', '2026-01-10', '2028-01-09', 'Colour', 'White', 'Size', 'M', '', ''],
      ['VAR-SHIRT-001', 'VAR-SHIRT-001-BLU-L', '890200000002', 560, 1049, 949, 5, '', '', 18, defaultBranch, 'BATCH-SHIRT-01', 'SN-SHIRT-002', '2026-01-10', '2028-01-09', 'Colour', 'Blue', 'Size', 'L', '', ''],
      ['VAR-PANT-002', 'VAR-PANT-002-KHK-32', '890200000003', 680, 1299, 1149, 4, '', '', 15, defaultBranch, 'BATCH-PANT-02', 'SN-PANT-003', '2026-01-12', '2028-01-11', 'Colour', 'Khaki', 'Waist', '32', '', ''],
      ['VAR-PANT-002', 'VAR-PANT-002-NVY-34', '890200000004', 690, 1349, 1199, 4, '', '', 12, defaultBranch, 'BATCH-PANT-02', 'SN-PANT-004', '2026-01-12', '2028-01-11', 'Colour', 'Navy', 'Waist', '34', '', ''],
      ['VAR-SHOE-003', 'VAR-SHOE-003-BLK-8', '890200000005', 950, 1999, 1799, 3, '', '', 10, defaultBranch, 'BATCH-SHOE-03', 'SN-SHOE-005', '2026-01-14', '2028-01-13', 'Colour', 'Black', 'UK Size', '8', '', ''],
      ['VAR-SHOE-003', 'VAR-SHOE-003-RED-9', '890200000006', 980, 2099, 1899, 3, '', '', 10, defaultBranch, 'BATCH-SHOE-03', 'SN-SHOE-006', '2026-01-14', '2028-01-13', 'Colour', 'Red', 'UK Size', '9', '', ''],
      ['VAR-TEE-004', 'VAR-TEE-004-GRN-S', '890200000007', 280, 599, 499, 8, '', '', 30, defaultBranch, 'BATCH-TEE-04', 'SN-TEE-007', '2026-01-16', '2028-01-15', 'Colour', 'Green', 'Size', 'S', '', ''],
      ['VAR-TEE-004', 'VAR-TEE-004-BLK-M', '890200000008', 290, 649, 549, 8, '', '', 25, defaultBranch, 'BATCH-TEE-04', 'SN-TEE-008', '2026-01-16', '2028-01-15', 'Colour', 'Black', 'Size', 'M', '', ''],
      ['VAR-JKT-005', 'VAR-JKT-005-IND-L', '890200000009', 1100, 2499, 2199, 3, '', '', 8, defaultBranch, 'BATCH-JKT-05', 'SN-JKT-009', '2026-01-18', '2029-01-17', 'Wash', 'Indigo', 'Size', 'L', '', ''],
      ['VAR-JKT-005', 'VAR-JKT-005-BLK-XL', '890200000010', 1150, 2599, 2299, 3, '', '', 6, defaultBranch, 'BATCH-JKT-05', 'SN-JKT-010', '2026-01-18', '2029-01-17', 'Wash', 'Charcoal', 'Size', 'XL', '', ''],
      ['VAR-KRT-006', 'VAR-KRT-006-YEL-M', '890200000011', 620, 1399, 1199, 5, '', '', 14, defaultBranch, 'BATCH-KRT-06', 'SN-KRT-011', '2026-01-20', '2028-01-19', 'Colour', 'Mustard', 'Size', 'M', '', ''],
      ['VAR-KRT-006', 'VAR-KRT-006-PNK-L', '890200000012', 640, 1449, 1249, 5, '', '', 12, defaultBranch, 'BATCH-KRT-06', 'SN-KRT-012', '2026-01-20', '2028-01-19', 'Colour', 'Rose Pink', 'Size', 'L', '', ''],
      ['VAR-BLT-007', 'VAR-BLT-007-BRN-34', '890200000013', 260, 599, 499, 6, '', '', 22, defaultBranch, 'BATCH-BLT-07', 'SN-BLT-013', '2026-01-22', '2029-01-21', 'Colour', 'Brown', 'Size', '34', '', ''],
      ['VAR-BLT-007', 'VAR-BLT-007-BLK-36', '890200000014', 270, 649, 549, 6, '', '', 20, defaultBranch, 'BATCH-BLT-07', 'SN-BLT-014', '2026-01-22', '2029-01-21', 'Colour', 'Black', 'Size', '36', '', ''],
      ['VAR-BAG-008', 'VAR-BAG-008-GRY-15', '890200000015', 740, 1599, 1399, 4, '', '', 16, defaultBranch, 'BATCH-BAG-08', 'SN-BAG-015', '2026-01-25', '2029-01-24', 'Colour', 'Grey', 'Capacity', '15 inch', '', ''],
      ['VAR-BAG-008', 'VAR-BAG-008-BLK-17', '890200000016', 790, 1699, 1499, 4, '', '', 12, defaultBranch, 'BATCH-BAG-08', 'SN-BAG-016', '2026-01-25', '2029-01-24', 'Colour', 'Black', 'Capacity', '17 inch', '', ''],
      ['VAR-EAR-009', 'VAR-EAR-009-BLK', '890200000017', 820, 1999, 1499, 5, defaultTax, 'TRUE', 20, defaultBranch, 'BATCH-EAR-09', 'SN-EAR-017', '2026-02-01', '2028-02-01', 'Colour', 'Matte Black', 'Edition', 'Standard', '', ''],
      ['VAR-EAR-009', 'VAR-EAR-009-WHT', '890200000018', 860, 2199, 1699, 5, defaultTax, 'TRUE', 15, defaultBranch, 'BATCH-EAR-09', 'SN-EAR-018', '2026-02-01', '2028-02-01', 'Colour', 'Pearl White', 'Edition', 'Pro ANC', '', ''],
      ['VAR-WCH-010', 'VAR-WCH-010-SLV-44', '890200000019', 1450, 2999, 2499, 4, defaultTax, 'TRUE', 12, defaultBranch, 'BATCH-WCH-10', 'SN-WCH-019', '2026-02-05', '2028-02-05', 'Finish', 'Silver', 'Dial', '44mm', '', ''],
      ['VAR-WCH-010', 'VAR-WCH-010-BLK-46', '890200000020', 1550, 3299, 2799, 4, defaultTax, 'TRUE', 10, defaultBranch, 'BATCH-WCH-10', 'SN-WCH-020', '2026-02-05', '2028-02-05', 'Finish', 'Graphite', 'Dial', '46mm', '', ''],
      ['VAR-MUG-011', 'VAR-MUG-011-WHT-350', '890200000021', 95, 249, 199, 10, '', '', 40, defaultBranch, 'BATCH-MUG-11', 'SN-MUG-021', '2026-02-06', '2030-02-05', 'Colour', 'White', 'Volume', '350ml', '', ''],
      ['VAR-MUG-011', 'VAR-MUG-011-BLK-450', '890200000022', 115, 299, 249, 10, '', '', 30, defaultBranch, 'BATCH-MUG-11', 'SN-MUG-022', '2026-02-06', '2030-02-05', 'Colour', 'Matte Black', 'Volume', '450ml', '', ''],
      ['VAR-BED-012', 'VAR-BED-012-FLR-QN', '890200000023', 540, 1199, 999, 5, '', '', 18, defaultBranch, 'BATCH-BED-12', 'SN-BED-023', '2026-02-08', '2029-02-07', 'Pattern', 'Floral', 'Size', 'Queen', '', ''],
      ['VAR-BED-012', 'VAR-BED-012-STR-KG', '890200000024', 640, 1399, 1199, 5, '', '', 14, defaultBranch, 'BATCH-BED-12', 'SN-BED-024', '2026-02-08', '2029-02-07', 'Pattern', 'Striped', 'Size', 'King', '', ''],
      ['VAR-TWL-013', 'VAR-TWL-013-SKY-LG', '890200000025', 210, 499, 399, 8, '', '', 35, defaultBranch, 'BATCH-TWL-13', 'SN-TWL-025', '2026-02-10', '2029-02-09', 'Colour', 'Sky Blue', 'Size', 'Large', '', ''],
      ['VAR-TWL-013', 'VAR-TWL-013-WHT-XL', '890200000026', 240, 549, 449, 8, '', '', 28, defaultBranch, 'BATCH-TWL-13', 'SN-TWL-026', '2026-02-10', '2029-02-09', 'Colour', 'Pure White', 'Size', 'XL', '', ''],
      ['VAR-PAN-014', 'VAR-PAN-014-BLK-24', '890200000027', 480, 999, 849, 5, '', '', 14, defaultBranch, 'BATCH-PAN-14', 'SN-PAN-027', '2026-02-12', '2030-02-11', 'Colour', 'Black', 'Diameter', '24cm', '', ''],
      ['VAR-PAN-014', 'VAR-PAN-014-RED-28', '890200000028', 560, 1199, 999, 5, '', '', 10, defaultBranch, 'BATCH-PAN-14', 'SN-PAN-028', '2026-02-12', '2030-02-11', 'Colour', 'Crimson', 'Diameter', '28cm', '', ''],
      ['VAR-LNCH-015', 'VAR-LNCH-015-BLU-3C', '890200000029', 230, 549, 449, 6, '', '', 24, defaultBranch, 'BATCH-LNCH-15', 'SN-LNCH-029', '2026-02-14', '2029-02-13', 'Colour', 'Blue', 'Containers', '3', '', ''],
      ['VAR-LNCH-015', 'VAR-LNCH-015-GRN-4C', '890200000030', 280, 649, 549, 6, '', '', 18, defaultBranch, 'BATCH-LNCH-15', 'SN-LNCH-030', '2026-02-14', '2029-02-13', 'Colour', 'Olive Green', 'Containers', '4', '', ''],
      ['VAR-YOG-016', 'VAR-YOG-016-PRP-6M', '890200000031', 320, 699, 599, 5, '', '', 20, defaultBranch, 'BATCH-YOG-16', 'SN-YOG-031', '2026-02-16', '2029-02-15', 'Colour', 'Purple', 'Thickness', '6mm', '', ''],
      ['VAR-YOG-016', 'VAR-YOG-016-TEL-8M', '890200000032', 380, 799, 699, 5, '', '', 16, defaultBranch, 'BATCH-YOG-16', 'SN-YOG-032', '2026-02-16', '2029-02-15', 'Colour', 'Teal', 'Thickness', '8mm', '', ''],
      ['VAR-KSH-017', 'VAR-KSH-017-BLK-3', '890200000033', 420, 899, 749, 4, '', '', 15, defaultBranch, 'BATCH-KSH-17', 'SN-KSH-033', '2026-02-18', '2028-02-17', 'Colour', 'Black', 'UK Size', '3', '', ''],
      ['VAR-KSH-017', 'VAR-KSH-017-WHT-4', '890200000034', 440, 949, 799, 4, '', '', 14, defaultBranch, 'BATCH-KSH-17', 'SN-KSH-034', '2026-02-18', '2028-02-17', 'Colour', 'White', 'UK Size', '4', '', ''],
      ['VAR-SWT-018', 'VAR-SWT-018-MRN-L', '890200000035', 690, 1499, 1299, 4, '', '', 12, defaultBranch, 'BATCH-SWT-18', 'SN-SWT-035', '2026-02-20', '2028-02-19', 'Colour', 'Maroon', 'Size', 'L', '', ''],
      ['VAR-SWT-018', 'VAR-SWT-018-NVY-M', '890200000036', 670, 1449, 1249, 4, '', '', 15, defaultBranch, 'BATCH-SWT-18', 'SN-SWT-036', '2026-02-20', '2028-02-19', 'Colour', 'Navy', 'Size', 'M', '', ''],
      ['VAR-SUN-019', 'VAR-SUN-019-BLK-AV', '890200000037', 380, 899, 749, 5, '', '', 18, defaultBranch, 'BATCH-SUN-19', 'SN-SUN-037', '2026-02-22', '2029-02-21', 'Frame', 'Black', 'Style', 'Aviator', '', ''],
      ['VAR-SUN-019', 'VAR-SUN-019-GLD-WF', '890200000038', 410, 949, 799, 5, '', '', 14, defaultBranch, 'BATCH-SUN-19', 'SN-SUN-038', '2026-02-22', '2029-02-21', 'Frame', 'Gold', 'Style', 'Wayfarer', '', ''],
      ['VAR-TRL-020', 'VAR-TRL-020-NVY-24', '890200000039', 1850, 3999, 3299, 2, '', '', 6, defaultBranch, 'BATCH-TRL-20', 'SN-TRL-039', '2026-01-20', '2031-01-19', 'Colour', 'Navy', 'Size', '24 inch', 'Material', 'ABS'],
      ['VAR-TRL-020', 'VAR-TRL-020-SLV-28', '890200000040', 2150, 4599, 3899, 2, '', '', 5, defaultBranch, 'BATCH-TRL-20', 'SN-TRL-040', '2026-01-20', '2031-01-19', 'Colour', 'Silver', 'Size', '28 inch', 'Material', 'Polycarbonate'],
    ];
    const body = await formattedWorkbook({
      references: { Units: units.map((row) => row.symbol), 'GST Rates': taxes.map((row) => String(row.rate)), Branches: branches.map((row) => row.code), Categories: categories.map((row) => row.name), Brands: brands.map((row) => row.name) },
      examples: {
        Standard20: sampleStandardItems,
        VariantProducts20: sampleVariantProducts,
        Variants20: sampleVariants,
      },
      standardFields,
      variantProductFields,
      productFields: [],
      variantFields,
    });
    return { fileName: 'products-import.xlsx', contentType: XLSX_MIME, body };
  }

  async validate(user: AuthUser, operation: string, file: UploadedImportFile) {
    const adapter = this.registry.get(operation);
    if (!adapter) throw new NotFoundException('Unsupported import operation');
    if (!file.originalname.toLowerCase().endsWith('.xlsx') || file.size > 10 * 1024 * 1024) throw new BadRequestException('Only Excel (.xlsx) files up to 10 MB are accepted');
    const parsed: Row[] = this.parseWorkbook(file.buffer);
    if (parsed.length > 50000) throw new BadRequestException('The maximum supported file size is 50,000 rows');
    const allFields = operation === 'catalog'
      ? [...adapter.fields, ...INVENTORY_STANDARD_TEMPLATE_FIELDS, ...INVENTORY_VARIANT_PRODUCT_FIELDS, ...INVENTORY_VARIANT_TEMPLATE_FIELDS]
      : adapter.fields;
    const headerMap = new Map(allFields.map((field) => [field.header.toLowerCase(), field.key]));
    const numberKeys = new Set(allFields.filter((field) => field.type === 'number').map((field) => field.key));
    const rows = parsed.map((source, index) => {
      const row: Row = { __row: source.__row || index + 2, __sheet: source.__sheet, __kind: source.__kind };
      for (const [header, value] of Object.entries(source)) {
        if (header.startsWith('__')) continue;
        const key = headerMap.get(header.toLowerCase()) || header;
        row[key] = numberKeys.has(key) && typeof value === 'string' ? value.replace(/,/g, '').trim() : value;
      }
      if (operation === 'catalog') this.normalizeCatalogRow(row);
      return row;
    });
    const errors: any[] = [];
    for (const row of rows) {
      const recordLabel = row.variantSku || row.sku || row.name || `Row ${row.__row}`;
      if (row.__kind === 'example' || /^(example|instructions)$/i.test(String(row['Record Type'] || ''))) {
        errors.push({ row: row.__row, sheet: row.__sheet, record: recordLabel, field: 'Record Type', message: 'Remove template instruction/example rows before importing' });
        continue;
      }
      const fieldsToValidate =
        operation === 'catalog' && row.__kind === 'standard_product'
          ? INVENTORY_STANDARD_TEMPLATE_FIELDS
          : operation === 'catalog' && row.__kind === 'variant_product'
            ? INVENTORY_VARIANT_PRODUCT_FIELDS
            : operation === 'catalog' && row.__kind === 'variant'
              ? INVENTORY_VARIANT_TEMPLATE_FIELDS
              : adapter.fields;
      for (const field of fieldsToValidate) {
        const value = row[field.key];
        if (field.required && !value) errors.push({ row: row.__row, sheet: row.__sheet, record: recordLabel, field: field.key, message: `${field.header} is required` });
        if (value && field.type === 'number' && !Number.isFinite(Number(value))) errors.push({ row: row.__row, sheet: row.__sheet, record: recordLabel, field: field.key, message: `${field.header} must be numeric` });
        if (value && field.type === 'boolean' && !/^(true|false|1|0|yes|no)$/i.test(String(value).trim())) errors.push({ row: row.__row, sheet: row.__sheet, record: recordLabel, field: field.key, message: `${field.header} must be TRUE or FALSE` });
        if (value && field.type === 'json') { try { JSON.parse(value); } catch { errors.push({ row: row.__row, sheet: row.__sheet, record: recordLabel, field: field.key, message: `${field.header} must be valid JSON` }); } }
        if (value && ['manufacturingDate', 'expiryDate'].includes(field.key) && Number.isNaN(Date.parse(String(value).trim()))) {
          errors.push({ row: row.__row, sheet: row.__sheet, record: recordLabel, field: field.key, message: `${field.header} must be a valid date (YYYY-MM-DD)` });
        }
      }
      if (operation === 'catalog' && row.variantSku && !row.name && !row.sku) errors.push({ row: row.__row, sheet: row.__sheet, record: recordLabel, field: 'sku', message: 'Variant rows must include the parent product SKU' });
      if (operation === 'catalog' && row.__attributeError) errors.push({ row: row.__row, sheet: row.__sheet, record: recordLabel, field: 'attributes', message: row.__attributeError });
      if (operation === 'catalog' && row.variantSku && row.barcode) errors.push({ row: row.__row, sheet: row.__sheet, record: recordLabel, field: 'Product Barcode', message: 'Variant rows use Variant Barcode; parent products do not have a barcode' });
      if (operation === 'movements' && row.type && !['IN', 'OUT'].includes(row.type.toUpperCase())) errors.push({ row: row.__row, sheet: row.__sheet, record: recordLabel, field: 'type', message: 'Type must be IN or OUT' });
    }
    if (operation === 'catalog') {
      const [branches, existingProducts, existingVariants] = await Promise.all([
        this.prisma.branch.findMany({ where: { businessId: user.businessId, isActive: true }, select: { id: true, code: true } }),
        this.prisma.product.findMany({ where: { businessId: user.businessId }, select: { sku: true, branchId: true } }),
        this.prisma.productVariant.findMany({ where: { product: { businessId: user.businessId } }, select: { sku: true, branchId: true } }),
      ]);
      const branchByCode = new Map((branches || []).map((b) => [b.code.trim().toUpperCase(), b.id]));
      const resolveRowBranchId = (row: Row): { branchId?: string; error?: string } => {
        const code = String(row.openingStockBranch || '').trim().toUpperCase();
        if (user.isHeadOffice === false) {
          if (!user.branchId) return { error: 'No branch assigned to your account' };
          if (code && branchByCode.size > 0 && branchByCode.get(code) !== user.branchId) {
            return { error: `Branch "${code}" is outside your assigned branch` };
          }
          return { branchId: user.branchId };
        }
        if (code) {
          const matched = branchByCode.get(code);
          if (!matched && user.isHeadOffice === true && branchByCode.size > 0) {
            return { error: `Unknown branch code "${code}"` };
          }
          return { branchId: matched || user.branchId || code };
        }
        return { branchId: user.branchId || branches?.[0]?.id };
      };
      const existingProductSkuSet = new Set(existingProducts.map((item) => `${item.branchId || '*'}:${item.sku.trim().toLowerCase()}`));
      const existingVariantSkuSet = new Set(existingVariants.map((item) => `${item.branchId || '*'}:${item.sku.trim().toLowerCase()}`));
      const hasExistingProductSku = (bId: string, sku: string) =>
        existingProductSkuSet.has(`${bId}:${sku}`) || existingProductSkuSet.has(`*:${sku}`);
      const hasExistingVariantSku = (bId: string, sku: string) =>
        existingVariantSkuSet.has(`${bId}:${sku}`) || existingVariantSkuSet.has(`*:${sku}`);
      const seenParentSkus = new Set<string>();
      const seenVariantSkus = new Set<string>();
      const seenVariantProductTemplates = new Set<string>();
      for (const row of rows) {
        const sku = String(row.sku || '').trim().toLowerCase();
        const variantSku = String(row.variantSku || '').trim().toLowerCase();
        if (row.__kind === 'variant_product') {
          if (sku && seenVariantProductTemplates.has(sku)) {
            row.__skipDuplicate = true;
            row.__skipReason = `Product SKU "${row.sku}" already exists`;
          } else if (sku) {
            seenVariantProductTemplates.add(sku);
          }
          continue;
        }
        const resolved = resolveRowBranchId(row);
        if (resolved.error) {
          errors.push({ row: row.__row, sheet: row.__sheet, record: row.variantSku || row.sku || row.name || `Row ${row.__row}`, field: 'openingStockBranch', message: resolved.error });
          continue;
        }
        const bId = resolved.branchId || '';
        row.__branchId = bId;
        if (row.__kind !== 'variant' && sku) {
          const scopedKey = `${bId}:${sku}`;
          if (hasExistingProductSku(bId, sku) || hasExistingVariantSku(bId, sku) || seenParentSkus.has(scopedKey)) {
            row.__skipDuplicate = true;
            row.__skipReason = `Product SKU "${row.sku}" already exists`;
          } else {
            seenParentSkus.add(scopedKey);
          }
        }
        if (row.__kind === 'variant') {
          const scopedVarKey = `${bId}:${variantSku}`;
          if (variantSku && (hasExistingVariantSku(bId, variantSku) || hasExistingProductSku(bId, variantSku) || seenVariantSkus.has(scopedVarKey))) {
            row.__skipDuplicate = true;
            row.__skipReason = `Variant SKU "${row.variantSku}" already exists`;
          } else if (variantSku) {
            seenVariantSkus.add(scopedVarKey);
          }
        }
      }
      const allVariantParentsInSheet = new Set(rows.filter((row) => row.__kind === 'variant' && row.sku).map((row) => String(row.sku).trim().toLowerCase()));
      const activeVariantParentsInSheet = new Set(rows.filter((row) => row.__kind === 'variant' && !row.__skipDuplicate && row.sku).map((row) => String(row.sku).trim().toLowerCase()));
      for (const row of rows) {
        const skuKey = String(row.sku || '').trim().toLowerCase();
        if (row.__kind === 'variant_product' && !row.__skipDuplicate && skuKey) {
          if (!allVariantParentsInSheet.has(skuKey)) {
            errors.push({ row: row.__row, sheet: row.__sheet, record: row.sku, field: 'sku', message: `Add at least one variant in Variants sheet for "${row.sku}"` });
          } else if (!activeVariantParentsInSheet.has(skuKey)) {
            row.__skipDuplicate = true;
            row.__skipReason = `All variant SKUs for "${row.sku}" already exist`;
          }
        }
      }
    }
    const countableRows = rows.filter((row) => row.__kind !== 'variant_product');
    const skippedRows = countableRows.filter((row) => row.__skipDuplicate).length;
    const skippedDetails = countableRows
      .filter((row) => row.__skipDuplicate)
      .map((row) => ({
        row: row.__row,
        sheet: row.__sheet,
        record: row.variantSku || row.sku || row.name || `Row ${row.__row}`,
        field: row.__kind === 'variant' ? 'variantSku' : 'sku',
        message: row.__skipReason || `Duplicate SKU "${row.variantSku || row.sku}" already exists`,
        status: 'skipped',
      }));
    const errorsWithSheet = errors;
    const validRowsCount =
      countableRows.length -
      skippedRows -
      new Set(
        errorsWithSheet
          .filter((error) => !rows.some((r) => r.__row === error.row && r.__sheet === error.sheet && (r.__skipDuplicate || r.__kind === 'variant_product')))
          .map((error) => `${error.sheet || ''}:${error.row}`),
      ).size;
    const baseIdempotencyKey = createHash('sha256').update(`${user.businessId}:${file.originalname}:${file.size}:`).update(file.buffer).digest('hex');
    const legacyIdempotencyKey = createHash('sha256').update(`${user.businessId}:${file.originalname}:${file.size}:${file.buffer.subarray(0, 1024).toString('hex')}`).digest('hex');
    const existing = await this.prisma.importExportJob.findFirst({ where: { OR: [{ idempotencyKey: baseIdempotencyKey }, { idempotencyKey: legacyIdempotencyKey }] } });
    if (existing && ['QUEUED', 'PROCESSING'].includes(existing.status)) {
      const existingValidation = (existing.validation || {}) as any;
      const existingErrors = existingValidation.errors || [];
      return {
        id: existing.id,
        status: existing.status,
        alreadyProcessed: true,
        totalRows: existing.totalRows,
        validRows: existing.totalRows - new Set(existingErrors.map((error: any) => `${error.sheet || ''}:${error.row}`)).size,
        errors: existingErrors,
        preview: existingValidation.rows?.slice(0, 100) || [],
      };
    }
    const idempotencyKey = existing && existing.status !== 'READY' ? `${baseIdempotencyKey}:retry:${Date.now()}` : baseIdempotencyKey;
    const allSkippedOnly = errorsWithSheet.length === 0 && validRowsCount === 0 && skippedRows > 0;
    const jobStatus = allSkippedOnly ? 'COMPLETED' : 'READY';
    const jobResult = allSkippedOnly ? { errors: skippedDetails } : undefined;
    let job: any;
    try {
      job = existing?.status === 'READY'
        ? await this.prisma.importExportJob.update({
            where: { id: existing.id },
            data: {
              status: jobStatus as any,
              totalRows: countableRows.length,
              processedRows: allSkippedOnly ? countableRows.length : 0,
              skippedRows,
              completedAt: allSkippedOnly ? new Date() : null,
              validation: { rows, errors: errorsWithSheet, skippedRows, skippedDetails, version: 2 },
              ...(jobResult ? { result: jobResult } : {}),
            },
          })
        : await this.prisma.importExportJob.create({
            data: {
              businessId: user.businessId,
              createdById: user.id,
              kind: 'IMPORT',
              operation,
              format: 'xlsx',
              status: jobStatus as any,
              fileName: file.originalname,
              totalRows: countableRows.length,
              processedRows: allSkippedOnly ? countableRows.length : 0,
              skippedRows,
              completedAt: allSkippedOnly ? new Date() : null,
              validation: { rows, errors: errorsWithSheet, skippedRows, skippedDetails, version: 2 },
              ...(jobResult ? { result: jobResult } : {}),
              idempotencyKey,
            },
          } as any);
    } catch (error: any) {
      if (error?.code !== 'P2002') throw error;
      const duplicate = await this.prisma.importExportJob.findUnique({ where: { idempotencyKey } });
      if (!duplicate) throw error;
      const duplicateValidation = (duplicate.validation || {}) as any;
      const duplicateErrors = duplicateValidation.errors || [];
      return { id: duplicate.id, status: duplicate.status, alreadyProcessed: true, totalRows: duplicate.totalRows, skippedRows: duplicate.skippedRows || 0, validRows: duplicate.totalRows - (duplicate.skippedRows || 0) - new Set(duplicateErrors.map((item: any) => `${item.sheet || ''}:${item.row}`)).size, errors: duplicateErrors, preview: duplicateValidation.rows?.slice(0, 100) || [] };
    }
    return { id: job.id, status: job.status, totalRows: countableRows.length, skippedRows, validRows: validRowsCount, errors: errorsWithSheet, preview: rows.slice(0, 100) };
  }

  private parseWorkbook(buffer: Buffer): Row[] {
    let workbook: XLSX.WorkBook;
    try { workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false, raw: false, sheetRows: 50002 }); }
    catch { throw new BadRequestException('The workbook is malformed or unreadable'); }
    const names = workbook.SheetNames.filter((name) => {
      const lower = name.toLowerCase();
      return !['instructions', 'reference data', 'examples', 'edge case guide', 'errors'].includes(lower) && !lower.startsWith('example');
    });
    if (!names.length) throw new BadRequestException('The workbook has no readable data worksheet');
    const rows: Row[] = [];
    for (const sheetName of names) {
      const values = XLSX.utils.sheet_to_json<any[]>(workbook.Sheets[sheetName], { header: 1, defval: '', raw: false });
      if (!values.length) continue;
      const headers = values[0].map((value) => String(value).trim().replace(/\s+\*$/, ''));
      values.slice(1).filter((values) => values.some((value) => String(value).trim() !== '')).forEach((values, index) => {
        const lowerSheet = sheetName.toLowerCase();
        const kind =
          lowerSheet === 'variants'
            ? 'variant'
            : lowerSheet === 'standard products'
              ? 'standard_product'
              : lowerSheet === 'variant products'
                ? 'variant_product'
                : 'product';
        rows.push({ __row: index + 2, __sheet: sheetName, __kind: kind, ...Object.fromEntries(headers.map((header, i) => [header, String(values[i] ?? '').trim()])) });
      });
    }
    return rows;
  }

  private normalizeCatalogRow(row: Row) {
    if (row.__kind === 'standard_product') {
      row.hasVariants = 'FALSE';
    } else if (row.__kind === 'variant_product') {
      row.hasVariants = 'TRUE';
    } else if (row.__kind === 'variant') {
      row.sku = row.sku || row['Parent Product SKU'];
      row.hasVariants = 'TRUE';
      row.variantSku = row.variantSku || row['Variant SKU'];
    }
    const attributes: Record<string, string> = {};
    for (let index = 1; index <= 20; index++) {
      const name = String(row[`attribute${index}Name`] || row[`Attribute ${index} Name`] || '').trim();
      const value = String(row[`attribute${index}Value`] || row[`Attribute ${index} Value`] || '').trim();
      if (name && value) attributes[name] = value;
      if (name && !value) row.__attributeError = `Attribute ${index} Value is required when its name is supplied`;
    }
    if (Object.keys(attributes).length) row.variantAttributes = JSON.stringify(attributes);
  }

  async confirm(user: AuthUser, id: string, body: { mode?: string; allowPartial?: boolean }) {
    const job = await this.ownedJob(user, id);
    if (job.status !== 'READY') throw new BadRequestException(`Job cannot be confirmed from ${job.status}`);
    if (job.kind !== 'IMPORT') throw new BadRequestException('Only imports can be confirmed');
    if (job.operation !== 'catalog' && !user.permissions.includes('inventory:edit') && !user.roles.includes('SUPER_ADMIN')) throw new ForbiddenException('Inventory permission is required for stock imports');
    const mode = body.mode || 'CREATE_OR_UPDATE';
    if (!['CREATE_ONLY', 'UPDATE_ONLY', 'CREATE_OR_UPDATE'].includes(mode)) throw new BadRequestException('Invalid import mode');
    const errors = ((job.validation as any)?.errors || []) as any[];
    if (errors.length && !body.allowPartial) throw new BadRequestException('Correct validation errors or explicitly allow partial processing');
    const queued = await this.prisma.importExportJob.update({ where: { id }, data: { mode, status: 'QUEUED' } });
    setImmediate(() => this.process(user, queued.id).catch(() => undefined));
    return { id: queued.id, status: queued.status };
  }

  async cancel(user: AuthUser, id: string) {
    const job = await this.ownedJob(user, id);
    if (['COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED'].includes(job.status)) return job;
    return this.prisma.importExportJob.update({ where: { id }, data: { status: 'CANCELLED' } });
  }

  async retry(user: AuthUser, id: string) {
    const job = await this.ownedJob(user, id);
    if (!['FAILED', 'PARTIAL'].includes(job.status)) throw new BadRequestException('Only failed or partially completed jobs can be retried');
    const queued = await this.prisma.importExportJob.update({ where: { id }, data: { status: 'QUEUED', errorMessage: null } });
    setImmediate(() => this.process(user, queued.id).catch(() => undefined));
    return { id: queued.id, status: queued.status };
  }

  async jobs(user: AuthUser, page: number, limit: number) {
    const take = Math.min(100, Math.max(1, limit));
    const where: any = {
      businessId: user.businessId,
      ...(user.isHeadOffice ? {} : { createdById: user.id }),
    };
    const [data, total] = await Promise.all([
      this.prisma.importExportJob.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (Math.max(1, page) - 1) * take, take }),
      this.prisma.importExportJob.count({ where }),
    ]);
    return { data, meta: { page, limit: take, total, totalPages: Math.ceil(total / take) } };
  }

  async job(user: AuthUser, id: string) { return this.ownedJob(user, id); }

  async errorReport(user: AuthUser, id: string) {
    const job = await this.ownedJob(user, id);
    const baseErrors = ((job.result as any)?.errors || (job.validation as any)?.errors || []) as any[];
    const skippedDetails = ((job.validation as any)?.skippedDetails || []) as any[];
    const errors = baseErrors.length
      ? [...baseErrors, ...skippedDetails.filter((s) => !baseErrors.some((e) => e.status === 'skipped' && e.row === s.row && e.sheet === s.sheet))]
      : skippedDetails;
    return workbookBuffer({ Errors: [['Sheet', 'Row', 'Record', 'Field', 'Message', 'Status'], ...errors.map((error) => [error.sheet ?? '', error.row ?? '', error.record ?? '', error.field ?? '', error.message ?? '', error.status ?? ''])] });
  }

  private async ownedJob(user: AuthUser, id: string) {
    const job = await this.prisma.importExportJob.findFirst({ where: { id, businessId: user.businessId, createdById: user.id } });
    if (!job) throw new NotFoundException('Import/export job not found');
    return job;
  }

  private async process(user: AuthUser, id: string) {
    const job = await this.ownedJob(user, id);
    const validation = (job.validation || {}) as any;
    const errors: any[] = [...(validation.errors || [])];
    const invalid = new Set(errors.map((error) => `${error.sheet || ''}:${error.row}`));
    let success = 0, skipped = 0, failed = 0;
    await this.prisma.importExportJob.update({ where: { id }, data: { status: 'PROCESSING', startedAt: new Date() } });
    const rows = (validation.rows || []) as Row[];
    try {
      const groups = new Map<string, Row[]>();
      const variantProductParents = new Map<string, Row>();
      for (const row of rows) {
        if (row.__kind === 'variant_product' && row.sku) {
          variantProductParents.set(String(row.sku).trim().toLowerCase(), row);
        }
      }
      for (const row of rows) {
        if (invalid.has(`${row.__sheet || ''}:${row.__row}`)) continue;
        if (row.__skipDuplicate) { if (row.__kind !== 'variant_product') skipped++; continue; }
        if (row.__kind === 'variant_product') continue;
        const skuKey = row.sku || row.variantSku || '';
        const groupKey = job.operation === 'catalog' ? `${row.__branchId || user.branchId || ''}:${skuKey}` : skuKey;
        if (!groups.has(groupKey)) {
          const parentRow = row.__kind === 'variant' ? variantProductParents.get(String(row.sku || '').trim().toLowerCase()) : undefined;
          groups.set(groupKey, parentRow ? [parentRow, row] : [row]);
        } else {
          groups.get(groupKey)!.push(row);
        }
      }
      const postOpeningStockByBranch = async (
        valueByBranch: Map<string, number>,
        label: string,
      ) => {
        if (!this.accounting || typeof this.prisma.$transaction !== 'function') return;
        for (const [branchId, rawValue] of valueByBranch.entries()) {
          const amount = Number(rawValue.toFixed(2));
          if (amount <= 0) continue;
          await this.prisma.$transaction((tx) =>
            this.accounting!.postOpeningStockJournal(tx, {
              businessId: user.businessId,
              branchId,
              amount,
              reference: job.fileName || id,
              narration: `${label} (${job.fileName || id})`,
              idempotencyKey: `opening-stock-import:${id}:${branchId}`,
              actorId: user.id,
            }),
          );
        }
      };

      if (job.operation === 'movements' || job.operation === 'transfers') {
        const movementOpeningByBranch = new Map<string, number>();
        for (const row of rows) {
          if (invalid.has(`${row.__sheet || ''}:${row.__row}`)) continue;
          try {
            const variant = await this.prisma.productVariant.findFirst({ where: { sku: row.variantSku, product: { businessId: user.businessId }, isActive: true } });
            if (!variant) throw new BadRequestException(`Variant SKU "${row.variantSku}" was not found`);
            const branch = async (code: string) => {
              const result = await this.prisma.branch.findFirst({ where: { businessId: user.businessId, code, isActive: true } });
              if (!result) throw new BadRequestException(`Branch code "${code}" was not found`);
              return result;
            };
            const key = `import:${id}:${row.__row}`;
            if (job.operation === 'movements') {
              const target = await branch(row.branchCode);
              const direction = row.type.toUpperCase();
              const qty = Number(row.quantity);
              const unitCost = Number(row.unitCost || 0);
              await this.products.stockOperation(user.businessId, user.id, { variantId: variant.id, branchId: target.id, type: direction, quantity: qty, unitCost, reason: row.reason || 'Bulk stock import', reference: row.reference, idempotencyKey: key }, user);
              if (direction === 'IN' && unitCost > 0 && String(row.reason || '').toLowerCase().includes('opening')) {
                movementOpeningByBranch.set(target.id, (movementOpeningByBranch.get(target.id) || 0) + qty * unitCost);
              }
            } else {
              const from = await branch(row.fromBranchCode), to = await branch(row.toBranchCode);
              await this.products.transfer(user.businessId, user.id, { variantId: variant.id, fromBranchId: from.id, toBranchId: to.id, quantity: Number(row.quantity), reason: row.reference || 'Bulk branch transfer', idempotencyKey: key }, user);
            }
            success++;
          } catch (error: any) { errors.push({ row: row.__row, sheet: row.__sheet, record: row.variantSku || `Row ${row.__row}`, field: 'record', message: error.message, status: 'failed' }); failed++; }
          await this.prisma.importExportJob.update({ where: { id }, data: { processedRows: success + failed + invalid.size, successRows: success, failedRows: failed + invalid.size } });
        }
        await postOpeningStockByBranch(movementOpeningByBranch, 'Opening stock movement import');
        const status = failed || invalid.size ? (success ? 'PARTIAL' : 'FAILED') : 'COMPLETED';
        return this.prisma.importExportJob.update({ where: { id }, data: { status: status as any, errorMessage: status === 'FAILED' ? (errors[0]?.message || 'Import failed') : null, processedRows: rows.length, successRows: success, failedRows: failed + invalid.size, result: { errors }, completedAt: new Date() } });
      }
      const catalogOpeningByBranch = new Map<string, number>();
      for (const group of groups.values()) {
        const targetBranchId = group.find((r) => r.__branchId)?.__branchId || user.branchId;
        const current = await this.prisma.product.findFirst({
          where: { businessId: user.businessId, ...(targetBranchId ? { branchId: targetBranchId } : {}), sku: group[0].sku },
          include: { unit: true, taxRate: true, variants: { where: { isActive: true } } },
        });
        const mode = job.mode || 'CREATE_OR_UPDATE';
        const groupCount = group.filter((row) => row.__kind !== 'variant_product').length || group.length;
        const hasNewVariantRows = group.some((row) => row.__kind === 'variant');
        if (current && !current.hasVariants && mode === 'CREATE_ONLY') { skipped += groupCount; continue; }
        if (current && current.hasVariants && !hasNewVariantRows && mode === 'CREATE_ONLY') { skipped += groupCount; continue; }
        if (!current && mode === 'UPDATE_ONLY') { group.forEach((row) => errors.push({ row: row.__row, field: 'sku', message: 'Product does not exist for UPDATE_ONLY', status: 'skipped' })); skipped += groupCount; continue; }
        try {
          const countableRows = group.filter((row) => row.__kind !== 'variant_product');
          const dto = await this.toProductDto(user.businessId, group, current || undefined);
          const unitForValidation = await this.prisma.unit.findFirst({
            where: { id: dto.unitId, businessId: user.businessId },
            select: { id: true, symbol: true, decimalPlaces: true, quantityType: true },
          });

          const invalidRowKeys = new Set<string>();
          for (const row of countableRows) {
            const rowKey = `${row.__sheet || ''}:${row.__row}`;
            if (row.minStockLevel !== undefined && String(row.minStockLevel).trim() !== '') {
              const minErr = validateUnitQuantity(Number(row.minStockLevel), unitForValidation, 'Minimum stock level');
              if (minErr) {
                errors.push({ row: row.__row, sheet: row.__sheet, record: row.variantSku || row.sku || row.name || `Row ${row.__row}`, field: 'minStockLevel', message: minErr, status: 'failed' });
                invalidRowKeys.add(rowKey);
                failed++;
                continue;
              }
            }
            if (row.openingStock !== undefined && String(row.openingStock).trim() !== '' && Number(row.openingStock) > 0) {
              const stockErr = validateUnitQuantity(Number(row.openingStock), unitForValidation, 'Opening stock');
              if (stockErr) {
                errors.push({ row: row.__row, sheet: row.__sheet, record: row.variantSku || row.sku || row.name || `Row ${row.__row}`, field: 'openingStock', message: stockErr, status: 'failed' });
                invalidRowKeys.add(rowKey);
                failed++;
              }
            }
          }

          const validGroup = group.filter((row) => !invalidRowKeys.has(`${row.__sheet || ''}:${row.__row}`));
          const validCountableRows = countableRows.filter((row) => !invalidRowKeys.has(`${row.__sheet || ''}:${row.__row}`));
          if (validCountableRows.length === 0) {
            await this.prisma.importExportJob.update({ where: { id }, data: { processedRows: success + failed + skipped + invalid.size, successRows: success, failedRows: failed + invalid.size, skippedRows: skipped } });
            continue;
          }

          const validVariantSkus = new Set(validGroup.filter((r) => r.variantSku).map((r) => r.variantSku));
          const filteredDto = {
            ...dto,
            variants: dto.variants ? dto.variants.filter((v) => validVariantSkus.has(v.sku)) : undefined,
          };

          let product: any;
          if (!current) {
            product = await this.products.create(user.businessId, targetBranchId, { ...filteredDto, branchId: targetBranchId } as any, user);
          } else if (current.hasVariants && hasNewVariantRows) {
            const existingVariantsDto = current.variants
              .filter((v) => v.combinationKey)
              .map((v) => ({
                id: v.id,
                sku: v.sku,
                barcode: v.barcode || undefined,
                attributes: (v.attributes as Record<string, string>) || {},
                purchasePrice: Number(v.purchasePrice || 0),
                mrp: Number(v.mrp || 0),
                retailPrice: Number(v.retailPrice || 0),
                minStockLevel: Number(v.minStockLevel || 0),
                taxRateId: v.taxRateId,
                isTaxInclusive: v.isTaxInclusive,
                batchNumber: v.batchNumber || undefined,
                serialNumber: v.serialNumber || undefined,
                manufacturingDate: v.manufacturingDate || undefined,
                expiryDate: v.expiryDate || undefined,
              }));
            product = await this.products.updateProduct(user.businessId, current.id, {
              hasVariants: true,
              variants: [...existingVariantsDto, ...(filteredDto.variants || [])],
            } as any, user);
          } else {
            product = await this.products.updateProduct(user.businessId, current.id, filteredDto as any, user);
          }

          for (const row of validCountableRows) {
            try {
              if (Number(row.openingStock || 0) > 0) {
                const variantSku = row.variantSku || row.sku;
                const variant = await this.prisma.productVariant.findFirst({ where: { productId: product.id, sku: variantSku } });
                const branch = await this.prisma.branch.findFirst({ where: { businessId: user.businessId, code: row.openingStockBranch || undefined, id: row.openingStockBranch ? undefined : user.branchId } });
                if (!variant || !branch) throw new BadRequestException('Opening stock variant or branch was not found');
                const openingQty = roundQuantity(Number(row.openingStock));
                const unitCost = Number(row.purchasePrice || 0);
                await this.products.stockOperation(user.businessId, user.id, { variantId: variant.id, branchId: branch.id, type: 'IN', quantity: openingQty, unitCost, reason: 'Opening stock import', reference: `import:${id}:${row.__row}` }, user);
                if (unitCost > 0) {
                  catalogOpeningByBranch.set(branch.id, (catalogOpeningByBranch.get(branch.id) || 0) + openingQty * unitCost);
                }
              }
              success++;
            } catch (rowError: any) {
              errors.push({ row: row.__row, sheet: row.__sheet, record: row.variantSku || row.sku || row.name || `Row ${row.__row}`, field: 'openingStock', message: rowError.message, status: 'failed' });
              failed++;
            }
          }
        } catch (error: any) { group.filter((row) => row.__kind !== 'variant_product').forEach((row) => errors.push({ row: row.__row, sheet: row.__sheet, record: row.variantSku || row.sku || row.name || `Row ${row.__row}`, field: 'record', message: error.message, status: 'failed' })); failed += groupCount; }
        await this.prisma.importExportJob.update({ where: { id }, data: { processedRows: success + failed + skipped + invalid.size, successRows: success, failedRows: failed + invalid.size, skippedRows: skipped } });
      }
      await postOpeningStockByBranch(catalogOpeningByBranch, 'Opening stock import');
      const status = failed || invalid.size ? (success ? 'PARTIAL' : 'FAILED') : 'COMPLETED';
      const countableTotal = rows.filter((row) => row.__kind !== 'variant_product').length;
      return this.prisma.importExportJob.update({ where: { id }, data: { status: status as any, errorMessage: status === 'FAILED' ? (errors[0]?.message || 'Import failed') : null, processedRows: countableTotal, successRows: success, failedRows: failed + invalid.size, skippedRows: skipped, result: { errors }, completedAt: new Date() } });
    } catch (error: any) {
      return this.prisma.importExportJob.update({ where: { id }, data: { status: 'FAILED', errorMessage: error.message, result: { errors }, completedAt: new Date() } });
    }
  }

  private async toProductDto(businessId: string, rows: Row[], existingParent?: { name: string; sku: string; hsnCode?: string | null; unitId: string; taxRateId: string; isTaxInclusive: boolean }) {
    const parent = rows.find((row) => row.__kind === 'variant_product' || row.__kind === 'standard_product' || (!row.variantSku && row.name)) || rows[0];
    const activeColumns = await this.prisma.$queryRaw<Array<{ tableName: string; columnName: string }>>(Prisma.sql`
      SELECT table_name AS "tableName", column_name AS "columnName"
      FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name IN ('categories', 'brands', 'units', 'tax_rates')
        AND column_name = 'is_active'
    `);
    const hasActive = (tableName: string) => activeColumns.some((column) => column.tableName === tableName && column.columnName === 'is_active');
    const [units, categories, brands, taxes] = await Promise.all([
      this.prisma.unit.findMany({ where: { businessId, ...(hasActive('units') ? { isActive: true } : {}) }, select: { id: true, name: true, symbol: true, isDefault: true, decimalPlaces: true, quantityType: true } }),
      this.prisma.category.findMany({ where: { businessId, ...(hasActive('categories') ? { isActive: true } : {}) }, select: { id: true, name: true } }),
      this.prisma.brand.findMany({ where: { businessId, ...(hasActive('brands') ? { isActive: true } : {}) }, select: { id: true, name: true } }),
      this.prisma.taxRate.findMany({ where: { businessId, ...(hasActive('tax_rates') ? { isActive: true } : {}) }, select: { id: true, rate: true, isDefault: true } }),
    ]);
    const unit = units.find((item) => [item.id, item.name, item.symbol].some((value) => value?.toLowerCase() === parent.unit?.toLowerCase())) || (existingParent ? units.find((item) => item.id === existingParent.unitId) : undefined) || units.find((item) => item.isDefault);
    const category = categories.find((item) => item.name.toLowerCase() === parent.category?.toLowerCase());
    const brand = brands.find((item) => item.name.toLowerCase() === parent.brand?.toLowerCase());
    const hasParentTaxRate = parent.taxRate !== undefined && String(parent.taxRate).trim() !== '';
    const parentTax = (hasParentTaxRate ? taxes.find((item) => Number(item.rate) === Number(parent.taxRate)) : undefined) || (existingParent ? taxes.find((item) => item.id === existingParent.taxRateId) : undefined) || taxes.find((item) => item.isDefault);
    if (!unit || !parentTax) throw new BadRequestException('A valid active unit and GST rate are required');
    if (parent.category && !category) throw new BadRequestException(`Category "${parent.category}" was not found in this business`);
    if (parent.brand && !brand) throw new BadRequestException(`Brand "${parent.brand}" was not found in this business`);
    const distinctHsnCodes = new Set(rows.map((row) => String(row.hsnCode || '').trim()).filter(Boolean).map((value) => value.toLowerCase()));
    if (distinctHsnCodes.size > 1) throw new BadRequestException('All variants must inherit the same HSN code from the parent product');
    const hasParentTaxInclusive = parent.isTaxInclusive !== undefined && String(parent.isTaxInclusive).trim() !== '';
    const parentIsTaxInclusive = hasParentTaxInclusive ? /^(true|1|yes)$/i.test(String(parent.isTaxInclusive)) : Boolean(existingParent?.isTaxInclusive);
    const variants = rows.filter((row) => row.variantSku).map((row) => {
      const hasVariantTaxRate = row.taxRate !== undefined && String(row.taxRate).trim() !== '';
      const variantTax = hasVariantTaxRate ? taxes.find((item) => Number(item.rate) === Number(row.taxRate)) : parentTax;
      if (hasVariantTaxRate && !variantTax) throw new BadRequestException(`GST Rate "${row.taxRate}" on variant "${row.variantSku}" was not found in this business`);
      const hasVariantTaxInclusive = row.isTaxInclusive !== undefined && String(row.isTaxInclusive).trim() !== '';
      const variantIsTaxInclusive = hasVariantTaxInclusive ? /^(true|1|yes)$/i.test(String(row.isTaxInclusive)) : parentIsTaxInclusive;
      return {
        sku: row.variantSku,
        barcode: row.variantBarcode || undefined,
        attributes: row.variantAttributes ? JSON.parse(row.variantAttributes) : {},
        purchasePrice: Number(row.purchasePrice || 0),
        mrp: Number(row.mrp || 0),
        retailPrice: Number(row.retailPrice || 0),
        minStockLevel: roundQuantity(Number(row.minStockLevel || 0)),
        taxRateId: variantTax!.id,
        isTaxInclusive: variantIsTaxInclusive,
        batchNumber: row.batchNumber || undefined,
        serialNumber: row.serialNumber || undefined,
        manufacturingDate: row.manufacturingDate || undefined,
        expiryDate: row.expiryDate || undefined,
      };
    });
    const hasVariants = /^(true|1|yes)$/i.test(parent.hasVariants || '') || variants.length > 0;
    return { name: parent.name, sku: parent.sku, barcode: hasVariants ? undefined : parent.barcode || undefined, hsnCode: parent.hsnCode || undefined, batchNumber: parent.batchNumber || undefined, serialNumber: parent.serialNumber || undefined, manufacturingDate: parent.manufacturingDate || undefined, expiryDate: parent.expiryDate || undefined, description: parent.description || undefined, unitId: unit.id, categoryId: category?.id, brandId: brand?.id, taxRateId: parentTax.id, isTaxInclusive: parentIsTaxInclusive, hasVariants, purchasePrice: Number(parent.purchasePrice || 0), mrp: Number(parent.mrp || 0), retailPrice: Number(parent.retailPrice || 0), minStockLevel: roundQuantity(Number(parent.minStockLevel || 0)), variants: variants.length ? variants : undefined };
  }

}
