import {
  Injectable,
  Logger,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Optional,
} from "@nestjs/common";
import { Prisma, StockMovementType } from "@prisma/tenant-client";
import { PrismaService } from "../../prisma/prisma.service";
import { AccountingService } from "../accounting/accounting.service";
import { CreateProductDto } from "./dto/create-product.dto";
import { CreateUnitDto, UpdateUnitDto } from "./dto/create-unit.dto";
import {
  AuthUser,
  PaginationParams,
  roundQuantity,
  validateUnitQuantity,
} from "@nirvagam/shared";
import {
  assertRecordBranchAccess,
  buildBranchWhereFilter,
  resolveBranchScope,
  resolveWriteBranchId,
} from "../../common/utils/branch-scope.util";

const productListInclude = {
  unit: true,
  taxRate: true,
  category: true,
  brand: true,
  variants: {
    include: {
      taxRate: true,
      stockBalances: { include: { branch: true } },
    },
  },
} satisfies Prisma.ProductInclude;

type ProductListRow = Prisma.ProductGetPayload<{
  include: typeof productListInclude;
}>;

const standardUnits = [
  {
    name: "Pieces",
    symbol: "PCS",
    decimalPlaces: 0,
    isDefault: true,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "PCS",
  },
  {
    name: "Numbers",
    symbol: "NOS",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "NOS",
  },
  {
    name: "Units",
    symbol: "UNT",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "UNT",
  },
  {
    name: "Pairs",
    symbol: "PRS",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "PRS",
  },
  {
    name: "Dozen",
    symbol: "DOZ",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "DOZ",
  },
  {
    name: "Sets",
    symbol: "SET",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "SET",
  },
  {
    name: "Kilograms",
    symbol: "KGS",
    decimalPlaces: 3,
    isDefault: false,
    isStandard: true,
    quantityType: "DECIMAL",
    uqcCode: "KGS",
  },
  {
    name: "Grams",
    symbol: "GMS",
    decimalPlaces: 3,
    isDefault: false,
    isStandard: true,
    quantityType: "DECIMAL",
    uqcCode: "GMS",
  },
  {
    name: "Milligrams",
    symbol: "MGS",
    decimalPlaces: 3,
    isDefault: false,
    isStandard: true,
    quantityType: "DECIMAL",
    uqcCode: "MGS",
  },
  {
    name: "Litres",
    symbol: "LTR",
    decimalPlaces: 3,
    isDefault: false,
    isStandard: true,
    quantityType: "DECIMAL",
    uqcCode: "LTR",
  },
  {
    name: "Millilitres",
    symbol: "MLT",
    decimalPlaces: 3,
    isDefault: false,
    isStandard: true,
    quantityType: "DECIMAL",
    uqcCode: "MLT",
  },
  {
    name: "Metres",
    symbol: "MTR",
    decimalPlaces: 3,
    isDefault: false,
    isStandard: true,
    quantityType: "DECIMAL",
    uqcCode: "MTR",
  },
  {
    name: "Centimetres",
    symbol: "CMS",
    decimalPlaces: 3,
    isDefault: false,
    isStandard: true,
    quantityType: "DECIMAL",
    uqcCode: "CMS",
  },
  {
    name: "Feet",
    symbol: "FT",
    decimalPlaces: 3,
    isDefault: false,
    isStandard: true,
    quantityType: "DECIMAL",
    uqcCode: "FT",
  },
  {
    name: "Square metres",
    symbol: "SQM",
    decimalPlaces: 3,
    isDefault: false,
    isStandard: true,
    quantityType: "DECIMAL",
    uqcCode: "SQM",
  },
  {
    name: "Square feet",
    symbol: "SQF",
    decimalPlaces: 3,
    isDefault: false,
    isStandard: true,
    quantityType: "DECIMAL",
    uqcCode: "SQF",
  },
  {
    name: "Boxes",
    symbol: "BOX",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "BOX",
  },
  {
    name: "Packs",
    symbol: "PAC",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "PAC",
  },
  {
    name: "Cartons",
    symbol: "CTN",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "CTN",
  },
  {
    name: "Bags",
    symbol: "BAG",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "BAG",
  },
  {
    name: "Bottles",
    symbol: "BTL",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "BTL",
  },
  {
    name: "Rolls",
    symbol: "ROL",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "ROL",
  },
  {
    name: "Bundles",
    symbol: "BDL",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "BDL",
  },
  {
    name: "Tablets",
    symbol: "TBZ",
    decimalPlaces: 0,
    isDefault: false,
    isStandard: true,
    quantityType: "WHOLE",
    uqcCode: "TBZ",
  },
];
const quickSelectUnitSymbols = new Set([
  "BDL",
  "DOZ",
  "MTR",
  "LTR",
  "PCS",
  "UNT",
]);

@Injectable()
export class ProductsService {
  private readonly metadataInitialization = new Map<string, Promise<void>>();

  constructor(
    private prisma: PrismaService,
    @Optional() private accounting?: AccountingService,
  ) {}

  async getBranchScope(
    businessId: string,
    branchId?: string,
  ): Promise<string | undefined> {
    if (!branchId) return undefined;

    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, businessId, isActive: true },
      select: { isHeadOffice: true },
    });
    return branch?.isHeadOffice ? undefined : branchId;
  }

  private getPagination(params: PaginationParams = {}) {
    const page = Math.max(1, Number(params.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(params.limit) || 50));
    return { page, limit, skip: (page - 1) * limit };
  }

  private paginationMeta(total: number, page: number, limit: number) {
    const totalPages = Math.max(1, Math.ceil(total / limit));
    return {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    };
  }

  async findAll(
    businessId: string,
    params: PaginationParams & { sortBy?: string; sortOrder?: "asc" | "desc"; branchId?: string },
    branchId?: string,
    user?: AuthUser,
  ) {
    const queryStartMs = Date.now();
    const { page, limit, skip } = this.getPagination(params);
    const searchTerm = params.search?.trim();
    const scope = user ? resolveBranchScope(user, params.branchId || branchId) : null;
    const branchFilter = scope
      ? buildBranchWhereFilter(scope)
      : branchId
        ? { branchId }
        : {};
    const branchWhere =
      Object.keys(branchFilter).length > 0
        ? {
            OR: [
              branchFilter,
              { variants: { some: { stockBalances: { some: branchFilter } } } },
            ],
          }
        : {};
    const sortBy =
      params.sortBy === "name" ||
      params.sortBy === "createdAt" ||
      params.sortBy === "purchasePrice" ||
      params.sortBy === "mrp" ||
      params.sortBy === "retailPrice" ||
      params.sortBy === "totalStock"
        ? params.sortBy
        : "sku";
    const sortOrder: "asc" | "desc" =
      params.sortOrder === "desc" ? "desc" : "asc";

    const where: any = {
      businessId,
      ...branchWhere,
      isActive: true,
      ...(searchTerm && {
        OR: [
          { name: { contains: searchTerm, mode: "insensitive" } },
          { sku: { contains: searchTerm, mode: "insensitive" } },
          { barcode: { contains: searchTerm, mode: "insensitive" } },
          { hsnCode: { contains: searchTerm, mode: "insensitive" } },
          {
            variants: {
              some: {
                OR: [
                  { sku: { contains: searchTerm, mode: "insensitive" } },
                  { barcode: { contains: searchTerm, mode: "insensitive" } },
                  {
                    attributeSearch: {
                      contains: searchTerm,
                      mode: "insensitive",
                    },
                  },
                ],
              },
            },
          },
        ],
      }),
    };

    const isDirectDbSort =
      sortBy === "sku" || sortBy === "name" || sortBy === "createdAt";
    const orderBy: any = isDirectDbSort
      ? [{ [sortBy]: sortOrder }, { id: "asc" }]
      : [{ sku: "asc" }, { id: "asc" }];

    let total: number;
    let products: ProductListRow[];
    if (isDirectDbSort) {
      [total, products] = await Promise.all([
        this.prisma.product.count({ where }),
        this.prisma.product.findMany({
          where,
          skip,
          take: limit,
          include: productListInclude,
          orderBy,
        }),
      ]);
    } else {
      const metricColumn =
        sortBy === "purchasePrice"
          ? Prisma.raw("COALESCE(v.purchase_price, 0)")
          : sortBy === "mrp"
            ? Prisma.raw("COALESCE(v.mrp, 0)")
            : Prisma.raw("COALESCE(v.retail_price, 0)");
      const sortMetric =
        sortBy === "totalStock"
          ? Prisma.sql`COALESCE(stock.total_stock, 0)`
          : Prisma.sql`COALESCE(price.minimum_price, 0)`;
      const sortDirection = Prisma.raw(sortOrder === "desc" ? "DESC" : "ASC");
      const escapeLike = (term: string) => term.replace(/[\\%_]/g, "\\$&");
      const searchPattern = searchTerm ? `%${escapeLike(searchTerm)}%` : undefined;
      const searchFilter = searchPattern
        ? Prisma.sql`AND (
            p.name ILIKE ${searchPattern} ESCAPE '\'
            OR p.sku ILIKE ${searchPattern} ESCAPE '\'
            OR p.barcode ILIKE ${searchPattern} ESCAPE '\'
            OR p.hsn_code ILIKE ${searchPattern} ESCAPE '\'
            OR EXISTS (
              SELECT 1
              FROM product_variants search_variant
              WHERE search_variant.product_id = p.id
                AND (
                  search_variant.sku ILIKE ${searchPattern} ESCAPE '\'
                  OR search_variant.barcode ILIKE ${searchPattern} ESCAPE '\'
                  OR search_variant.attribute_search ILIKE ${searchPattern} ESCAPE '\'
                )
            )
          )`
        : Prisma.empty;
      const stockJoin =
        sortBy === "totalStock"
          ? Prisma.sql`LEFT JOIN LATERAL (
              SELECT SUM(sb.quantity) AS total_stock
              FROM product_variants stock_variant
              JOIN stock_balances sb ON sb.variant_id = stock_variant.id
              WHERE stock_variant.product_id = p.id
            ) stock ON TRUE`
          : Prisma.empty;
      const priceJoin =
        sortBy === "totalStock"
          ? Prisma.empty
          : Prisma.sql`LEFT JOIN LATERAL (
              SELECT MIN(${metricColumn}) AS minimum_price
              FROM product_variants v
              WHERE v.product_id = p.id
                AND (
                  p.has_variants = FALSE
                  OR NOT EXISTS (
                    SELECT 1
                    FROM product_variants active_variant
                    WHERE active_variant.product_id = p.id
                      AND active_variant.combination_key IS NOT NULL
                      AND active_variant.combination_key <> ''
                  )
                  OR (
                    v.combination_key IS NOT NULL
                    AND v.combination_key <> ''
                  )
                )
            ) price ON TRUE`;

      const [count, pageIds] = await Promise.all([
        this.prisma.product.count({ where }),
        this.prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
          SELECT p.id
          FROM products p
          ${stockJoin}
          ${priceJoin}
          WHERE p.business_id = ${businessId}::uuid
            AND p.is_active = TRUE
            ${searchFilter}
          ORDER BY ${sortMetric} ${sortDirection}, p.sku ASC, p.id ASC
          LIMIT ${limit} OFFSET ${skip}
        `),
      ]);
      total = count;

      const pageProducts = pageIds.length
        ? await this.prisma.product.findMany({
            where: { ...where, id: { in: pageIds.map(({ id }) => id) } },
            include: productListInclude,
          })
        : [];
      const productsById = new Map(pageProducts.map((product) => [product.id, product]));
      products = pageIds
        .map(({ id }) => productsById.get(id))
        .filter((product): product is ProductListRow => product !== undefined);
    }

    const formatted = products.map((p) => {
      let totalStock = 0;
      const variants = p.variants.map((v) => {
        let variantStock = 0;
        v.stockBalances.forEach((sb) => {
          variantStock = roundQuantity(variantStock + Number(sb.quantity || 0));
        });
        totalStock = roundQuantity(totalStock + variantStock);
        const minimum = Number(v.minStockLevel ?? p.minStockLevel ?? 0);
        return {
          ...v,
          totalStock: variantStock,
          isLowStock:
            v.isActive && minimum > 0 && variantStock > 0 && variantStock < minimum,
          isOutOfStock: variantStock <= 0,
          stockBalances: v.stockBalances,
        };
      });

      const simpleMin = Number(p.minStockLevel ?? variants[0]?.minStockLevel ?? 0);
      return {
        ...p,
        variants,
        totalStock,
        isLowStock: p.hasVariants
          ? variants.some((variant) => variant.isActive && variant.isLowStock)
          : simpleMin > 0 && totalStock > 0 && totalStock < simpleMin,
      };
    });

    if (searchTerm) {
      new Logger(ProductsService.name).debug(
        `Product search "${searchTerm}" (sortBy=${sortBy}, sortOrder=${sortOrder}, page=${page}) took ${Date.now() - queryStartMs}ms (${total} matches)`,
      );
    }

    return {
      data: formatted,
      meta: this.paginationMeta(total, page, limit),
    };
  }

  async findOne(businessId: string, id: string, user?: AuthUser) {
    const scope = user ? resolveBranchScope(user) : null;
    const stockBalanceWhere = scope && !scope.isHeadOffice
      ? buildBranchWhereFilter(scope)
      : undefined;
    const product = await this.prisma.product.findFirst({
      where: { id, businessId, isActive: true },
      include: {
        variants: {
          include: {
            stockBalances: stockBalanceWhere ? { where: stockBalanceWhere } : true,
          },
        },
        unit: true,
        taxRate: true,
        category: true,
      },
    });
    if (!product) throw new NotFoundException("Product not found");
    if (user) {
      assertRecordBranchAccess(user, (product as any).branchId, "Product");
    }
    return product;
  }

  async getLastPurchase(
    businessId: string,
    id: string,
    supplierId?: string,
    user?: AuthUser,
  ) {
    const scope = user ? resolveBranchScope(user) : null;
    const branchWhere = scope ? buildBranchWhereFilter(scope) : {};

    let variantIds: string[] = [];
    const directVariant = await this.prisma.productVariant.findFirst({
      where: { id, product: { businessId } },
      select: { id: true },
    });
    if (directVariant) {
      variantIds = [directVariant.id];
    } else {
      const productVariants = await this.prisma.productVariant.findMany({
        where: { productId: id, product: { businessId } },
        select: { id: true },
      });
      variantIds = productVariants.map((v) => v.id);
    }

    if (variantIds.length === 0) {
      return { found: false };
    }

    const baseInvoiceWhere: any = {
      businessId,
      isDeleted: false,
      status: { notIn: ['DRAFT', 'CANCELLED'] },
      ...branchWhere,
    };

    const queryLast = (extraInvoiceWhere?: Record<string, any>) =>
      this.prisma.purchaseInvoiceItem.findFirst({
        where: {
          variantId: { in: variantIds },
          purchaseInvoice: {
            ...baseInvoiceWhere,
            ...(extraInvoiceWhere || {}),
          },
        },
        include: {
          purchaseInvoice: {
            select: {
              id: true,
              invoiceDate: true,
              invoiceNumber: true,
              docNo: true,
              supplierId: true,
              supplier: { select: { name: true } },
            },
          },
        },
        orderBy: [
          { purchaseInvoice: { invoiceDate: 'desc' } },
          { purchaseInvoice: { createdAt: 'desc' } },
        ],
      });

    let fromSelectedSupplier = false;
    let item = null;
    if (supplierId?.trim()) {
      item = await queryLast({ supplierId: supplierId.trim() });
      if (item) fromSelectedSupplier = true;
    }
    if (!item) {
      item = await queryLast();
    }

    if (!item) {
      return { found: false };
    }

    return {
      found: true,
      fromSelectedSupplier,
      rate: Number(item.unitRate || 0),
      date: item.purchaseInvoice.invoiceDate.toISOString(),
      supplierId: item.purchaseInvoice.supplierId,
      supplierName: item.purchaseInvoice.supplier?.name || 'Supplier',
      quantity: Number(item.quantity || 0),
      unit: item.unit || 'PCS',
      gstRate: Number(item.taxRate || 0),
      billNumber: item.purchaseInvoice.docNo || item.purchaseInvoice.invoiceNumber,
    };
  }

  async create(
    businessId: string,
    branchId: string | undefined,
    dto: CreateProductDto,
    user?: AuthUser,
  ) {
    const scope = user ? resolveBranchScope(user) : null;
    const rawBranchIds =
      scope && !scope.isHeadOffice
        ? [resolveWriteBranchId(user)]
        : Array.isArray(dto.branchIds) && dto.branchIds.length > 0
          ? Array.from(new Set(dto.branchIds.filter(Boolean)))
          : dto.branchId
            ? [String(dto.branchId)]
            : !scope && branchId
              ? [String(branchId)]
              : [];

    if (user && rawBranchIds.length === 0) {
      throw new BadRequestException(
        scope?.isHeadOffice
          ? "Select at least one branch for this product"
          : "No branch is assigned to your account",
      );
    }

    const targetBranchIds: Array<string | undefined> =
      rawBranchIds.length > 0 ? rawBranchIds : [undefined];

    await this.ensureInventoryMetadata(businessId);
    for (const targetBranchId of targetBranchIds) {
      const existing = await this.prisma.product.findFirst({
        where: {
          businessId,
          ...(targetBranchId ? { branchId: targetBranchId } : {}),
          sku: dto.sku.trim(),
        },
      });
      if (existing) {
        throw new ConflictException(`SKU "${dto.sku}" already exists`);
      }
      if (!dto.hasVariants && dto.barcode?.trim()) {
        const existingBarcode = await this.prisma.productVariant.findFirst({
          where: {
            ...(targetBranchId ? { branchId: targetBranchId } : {}),
            barcode: dto.barcode.trim(),
          },
        });
        if (existingBarcode) {
          throw new ConflictException(
            `Barcode "${dto.barcode.trim()}" already exists`,
          );
        }
      }
    }

    // Resolve default unit and tax rate if not passed
    let unitId = dto.unitId;
    if (!unitId) {
      const defaultUnit = await this.prisma.unit.findFirst({
        where: { businessId, isDefault: true },
      });
      unitId =
        defaultUnit?.id ||
        (await this.prisma.unit.findFirst({ where: { businessId } }))?.id;
    }

    let taxRateId = dto.taxRateId;
    if (!taxRateId) {
      const defaultTax = await this.prisma.taxRate.findFirst({
        where: { businessId, isDefault: true, isActive: true },
      });
      taxRateId =
        defaultTax?.id ||
        (await this.prisma.taxRate.findFirst({ where: { businessId, isActive: true } }))?.id;
    }

    if (!unitId || !taxRateId) {
      throw new NotFoundException(
        "Units or Tax Rates not configured for this business",
      );
    }
    const [unit, taxRate] = await Promise.all([
      this.prisma.unit.findFirst({ where: { id: unitId, businessId } }),
      this.prisma.taxRate.findFirst({
        where: { id: taxRateId, businessId, isActive: true },
      }),
    ]);
    if (!unit || !taxRate)
      throw new BadRequestException(
        "Selected unit or GST rate does not belong to this business",
      );

    if (dto.minStockLevel !== undefined) {
      const err = validateUnitQuantity(
        dto.minStockLevel,
        unit,
        "Minimum stock level",
      );
      if (err) throw new BadRequestException(err);
    }
    if (dto.openingStock !== undefined && Number(dto.openingStock) > 0) {
      const err = validateUnitQuantity(dto.openingStock, unit, "Opening stock");
      if (err) throw new BadRequestException(err);
    }
    for (const variant of dto.variants || []) {
      if (variant.minStockLevel !== undefined) {
        const err = validateUnitQuantity(
          variant.minStockLevel,
          unit,
          "Minimum stock level",
        );
        if (err) throw new BadRequestException(err);
      }
    }
    for (const allocation of dto.stockAllocations || []) {
      if (Number(allocation.quantity) > 0) {
        const err = validateUnitQuantity(
          allocation.quantity,
          unit,
          "Opening stock",
        );
        if (err) throw new BadRequestException(err);
      }
    }

    const purchasePrice = Number(dto.purchasePrice || 0);
    const salesPrice = Number(dto.salesPrice ?? dto.retailPrice ?? 0);
    const mrp = Number(dto.mrp || salesPrice);
    const retailPrice = Number(dto.retailPrice ?? dto.salesPrice ?? 0);

    return this.prisma.$transaction(async (tx) => {
      const createdProducts: any[] = [];
      for (const targetBranchId of targetBranchIds) {
        const product = await tx.product.create({
          data: {
            businessId,
            branchId: targetBranchId!,
            unitId,
            taxRateId,
            categoryId: dto.categoryId?.trim() || null,
            brandId: dto.brandId?.trim() || null,
            name: dto.name,
            sku: dto.sku.trim(),
            barcode: dto.hasVariants ? null : dto.barcode,
            hsnCode: dto.hsnCode,
            batchNumber: dto.batchNumber?.trim() || null,
            serialNumber: dto.serialNumber?.trim() || null,
            manufacturingDate: this.parseOptionalDate(dto.manufacturingDate),
            expiryDate: this.parseOptionalDate(dto.expiryDate),
            purchasePrice,
            mrp,
            wholesalePrice: Number(dto.wholesalePrice || salesPrice),
            retailPrice: Number(dto.retailPrice || salesPrice),
            minStockLevel: dto.minStockLevel || 0,
            description: dto.description,
            imageUrl: dto.imageUrl,
            isActive: dto.isActive ?? true,
            isTaxInclusive: dto.isTaxInclusive || false,
            hasVariants: dto.hasVariants ?? false,
          },
        });

        let standardVariant: { id: string } | null = null;
        if (product.hasVariants) {
          await this.saveVariants(tx, businessId, product, dto.variants || []);
        } else {
          const standard = dto.variants?.[0];
          standardVariant = await tx.productVariant.create({
            data: {
              productId: product.id,
              branchId: targetBranchId!,
              name: "Standard",
              sku: dto.sku.trim(),
              barcode: dto.barcode,
              purchasePrice: standard?.purchasePrice ?? purchasePrice,
              mrp: standard?.mrp ?? mrp,
              retailPrice: standard?.retailPrice ?? retailPrice,
              minStockLevel: dto.minStockLevel ?? standard?.minStockLevel ?? 0,
              taxRateId: await this.resolveVariantTaxRate(
                tx,
                businessId,
                standard?.taxRateId,
                taxRateId,
              ),
              isTaxInclusive:
                standard?.isTaxInclusive ?? dto.isTaxInclusive ?? false,
              batchNumber:
                standard?.batchNumber?.trim() || dto.batchNumber?.trim() || null,
              serialNumber:
                standard?.serialNumber?.trim() ||
                dto.serialNumber?.trim() ||
                null,
              manufacturingDate: this.parseOptionalDate(
                standard?.manufacturingDate ?? dto.manufacturingDate,
              ),
              expiryDate: this.parseOptionalDate(
                standard?.expiryDate ?? dto.expiryDate,
              ),
            },
          });
        }

        // Allocate opening stock strictly to targetBranchId
        const matchingAllocation = (dto.stockAllocations || []).find(
          (a) => a.branchId === targetBranchId && Number(a.quantity) > 0,
        );
        const openingQty =
          dto.openingStock && dto.openingStock > 0
            ? Number(dto.openingStock)
            : matchingAllocation
              ? Number(matchingAllocation.quantity)
              : 0;

        if (openingQty > 0 && targetBranchId) {
          if (!standardVariant) {
            throw new BadRequestException(
              "Opening stock requires a standard product variant",
            );
          }
          await tx.stockBalance.create({
            data: {
              branchId: targetBranchId,
              variantId: standardVariant.id,
              quantity: openingQty,
              averageCost: purchasePrice,
            },
          });

          await tx.stockMovement.create({
            data: {
              branchId: targetBranchId,
              variantId: standardVariant.id,
              type: StockMovementType.MANUAL_IN,
              quantity: openingQty,
              unitCost: purchasePrice,
              totalCost: openingQty * purchasePrice,
              notes: "Opening Stock Balance",
            },
          });

          const openingValue = Number((openingQty * purchasePrice).toFixed(2));
          if (openingValue > 0 && this.accounting) {
            await this.accounting.postOpeningStockJournal(tx, {
              businessId,
              branchId: targetBranchId,
              amount: openingValue,
              reference: product.sku,
              narration: `Opening stock for ${product.name} (${product.sku})`,
              idempotencyKey: `opening-stock:product:${product.id}:${targetBranchId}`,
            });
          }
        }
        const fullProduct = await tx.product.findUnique({
          where: { id: product.id },
          include: {
            unit: true,
            category: true,
            taxRate: true,
            variants: {
              include: {
                taxRate: true,
                stockBalances: true,
              },
            },
          },
        });
        createdProducts.push(fullProduct ?? product);
      }

      if (createdProducts.length === 1) {
        return createdProducts[0];
      }
      return {
        ...createdProducts[0],
        createdCount: createdProducts.length,
        products: createdProducts,
      };
    });
  }

  async getUnits(businessId: string, activeOnly = false) {
    await this.ensureInventoryMetadata(businessId);
    return this.prisma.unit.findMany({
      where: { businessId, ...(activeOnly ? { isActive: true } : {}) },
      orderBy: [{ isSystem: "desc" }, { symbol: "asc" }],
    });
  }

  async getCategories(businessId: string) {
    return this.prisma.category.findMany({
      where: { businessId },
      orderBy: { name: "asc" },
    });
  }

  async createCategory(businessId: string, dto: { name: string }) {
    const name = dto.name?.trim();
    if (!name) throw new BadRequestException("Category name is required");
    const existing = await this.prisma.category.findFirst({
      where: { businessId, name: { equals: name, mode: "insensitive" } },
    });
    if (existing) throw new ConflictException("A category with this name already exists");
    const baseSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "category";
    let slug = baseSlug;
    let suffix = 1;
    while (await this.prisma.category.findFirst({ where: { businessId, slug }, select: { id: true } })) {
      suffix += 1;
      slug = `${baseSlug}-${suffix}`;
    }
    return this.prisma.category.create({
      data: { businessId, name, slug },
    });
  }

  async createUnit(businessId: string, dto: CreateUnitDto) {
    const name = dto.name.trim();
    const symbol = dto.symbol.trim().toUpperCase();
    const duplicate = await this.prisma.unit.findFirst({
      where: {
        businessId,
        OR: [{ symbol }, { name: { equals: name, mode: "insensitive" } }],
      },
    });
    if (duplicate)
      throw new ConflictException(
        "A unit with this name or code already exists",
      );
    const quantityType = dto.quantityType || "WHOLE";
    return this.prisma.unit.create({
      data: {
        businessId,
        name,
        symbol,
        isStandard: false,
        isQuickSelect: false,
        decimalPlaces: quantityType === "DECIMAL" ? 3 : 0,
        quantityType,
        uqcCode: dto.uqcCode?.trim().toUpperCase() || null,
      },
    });
  }

  async updateUnit(businessId: string, id: string, dto: UpdateUnitDto) {
    const unit = await this.prisma.unit.findFirst({
      where: { id, businessId },
    });
    if (!unit) throw new NotFoundException("Unit not found");

    const name = dto.name?.trim();
    const symbol = dto.symbol?.trim().toUpperCase();
    if (dto.name !== undefined && !name)
      throw new BadRequestException("Unit name cannot be empty");
    if (dto.symbol !== undefined && !symbol)
      throw new BadRequestException("Unit code cannot be empty");

    if (name || symbol) {
      const duplicate = await this.prisma.unit.findFirst({
        where: {
          businessId,
          id: { not: id },
          OR: [
            ...(symbol ? [{ symbol }] : []),
            ...(name
              ? [{ name: { equals: name, mode: "insensitive" as const } }]
              : []),
          ],
        },
      });
      if (duplicate)
        throw new ConflictException(
          "A unit with this name or code already exists",
        );
    }

    const data: Prisma.UnitUpdateInput = {};
    if (name) data.name = name;
    if (symbol) data.symbol = symbol;
    if (dto.quantityType) {
      data.quantityType = dto.quantityType;
      data.decimalPlaces = dto.quantityType === "DECIMAL" ? 3 : 0;
    }
    if (dto.uqcCode !== undefined)
      data.uqcCode = dto.uqcCode.trim().toUpperCase() || null;

    return this.prisma.unit.update({ where: { id }, data });
  }

  async toggleUnit(businessId: string, id: string, isActive: boolean) {
    const unit = await this.prisma.unit.findFirst({
      where: { id, businessId },
    });
    if (!unit) throw new NotFoundException("Unit not found");
    if (unit.isSystem) {
      throw new BadRequestException("System units cannot be disabled");
    }
    return this.prisma.unit.update({
      where: { id },
      data: { isActive },
    });
  }

  async deleteUnit(businessId: string, id: string) {
    const unit = await this.prisma.unit.findFirst({
      where: { id, businessId },
    });
    if (!unit) throw new NotFoundException("Unit not found");
    const productCount = await this.prisma.product.count({
      where: { businessId, unitId: id },
    });
    if (productCount > 0)
      throw new ConflictException(
        "This unit is assigned to existing products and cannot be deleted",
      );
    return this.prisma.unit.delete({ where: { id } });
  }

  async branches(businessId: string, user?: AuthUser) {
    const scope = user ? resolveBranchScope(user) : null;
    return this.prisma.branch.findMany({
      where: {
        businessId,
        isActive: true,
        ...(!scope || scope.isHeadOffice
          ? {}
          : scope.activeBranchId
            ? { id: scope.activeBranchId }
            : { id: { in: [] } }),
      },
      select: { id: true, name: true, code: true, stateCode: true, isHeadOffice: true },
      orderBy: { name: "asc" },
    });
  }

  async inventoryVariants(businessId: string, branchId?: string) {
    const variants = await this.prisma.productVariant.findMany({
      where: {
        isActive: true,
        product: {
          businessId,
          ...(branchId ? { branchId } : {}),
          isActive: true,
        },
      },
      include: {
        product: {
          select: {
            name: true,
            hasVariants: true,
            branchId: true,
            unit: { select: { symbol: true, quantityType: true } },
          },
        },
        stockBalances: {
          where: branchId ? { branchId } : undefined,
          select: { branchId: true, quantity: true },
        },
      },
      orderBy: [{ product: { name: "asc" } }, { sku: "asc" }],
    });
    return variants.map((variant) => ({
      ...variant,
      productName: variant.product.name,
      productHasVariants: variant.product.hasVariants,
      unit: variant.product.unit,
    }));
  }

  async getTaxRates(businessId: string, activeOnly = true) {
    await this.ensureInventoryMetadata(businessId);
    return this.prisma.taxRate.findMany({
      where: { businessId, ...(activeOnly ? { isActive: true } : {}) },
      orderBy: { rate: "asc" },
    });
  }

  async createTaxRate(
    businessId: string,
    dto: { name: string; rate: number },
  ) {
    const name = dto.name.trim();
    const rate = Number(dto.rate);
    if (!name) throw new BadRequestException("Tax name is required");
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      throw new BadRequestException("Tax rate must be between 0 and 100");
    }
    const duplicate = await this.prisma.taxRate.findFirst({
      where: { businessId, name },
    });
    if (duplicate) throw new ConflictException("A tax rate with this name already exists");

    return this.prisma.taxRate.create({
      data: {
        businessId,
        name,
        rate,
        cgstRate: rate / 2,
        sgstRate: rate / 2,
        igstRate: rate,
        isActive: true,
        isDefault: false,
      },
    });
  }

  async updateTaxRate(
    businessId: string,
    id: string,
    dto: { name?: string; rate?: number },
  ) {
    const existing = await this.prisma.taxRate.findFirst({
      where: { id, businessId },
    });
    if (!existing) throw new NotFoundException("Tax rate not found");
    const name = dto.name?.trim();
    const rate = dto.rate === undefined ? undefined : Number(dto.rate);
    if (dto.name !== undefined && !name) {
      throw new BadRequestException("Tax name is required");
    }
    if (rate !== undefined && (!Number.isFinite(rate) || rate < 0 || rate > 100)) {
      throw new BadRequestException("Tax rate must be between 0 and 100");
    }
    if (name && name !== existing.name) {
      const duplicate = await this.prisma.taxRate.findFirst({
        where: { businessId, name, id: { not: id } },
      });
      if (duplicate) throw new ConflictException("A tax rate with this name already exists");
    }

    return this.prisma.taxRate.update({
      where: { id },
      data: {
        ...(name !== undefined ? { name } : {}),
        ...(rate !== undefined
          ? {
              rate,
              cgstRate: rate / 2,
              sgstRate: rate / 2,
              igstRate: rate,
            }
          : {}),
      },
    });
  }

  async toggleTaxRate(businessId: string, id: string, isActive: boolean) {
    const existing = await this.prisma.taxRate.findFirst({
      where: { id, businessId },
    });
    if (!existing) throw new NotFoundException("Tax rate not found");
    if (existing.isActive && !isActive) {
      const activeCount = await this.prisma.taxRate.count({
        where: { businessId, isActive: true },
      });
      if (activeCount <= 1) {
        throw new ConflictException("At least one tax rate must remain active");
      }
    }
    return this.prisma.taxRate.update({
      where: { id },
      data: { isActive },
    });
  }

  async deleteTaxRate(businessId: string, id: string) {
    const existing = await this.prisma.taxRate.findFirst({
      where: { id, businessId },
    });
    if (!existing) throw new NotFoundException("Tax rate not found");
    const productCount = await this.prisma.product.count({
      where: { businessId, taxRateId: id },
    });
    if (productCount > 0) {
      throw new ConflictException(
        "This tax rate is assigned to existing products and cannot be deleted",
      );
    }
    if (existing.isActive) {
      const activeCount = await this.prisma.taxRate.count({
        where: { businessId, isActive: true },
      });
      if (activeCount <= 1) {
        throw new ConflictException("At least one tax rate must remain active");
      }
    }
    await this.prisma.taxRate.delete({ where: { id } });
    return { deleted: true };
  }

  /** Makes the inventory form usable for businesses created before inventory defaults existed. */
  private async ensureInventoryMetadata(businessId: string) {
    const running = this.metadataInitialization.get(businessId);
    if (running) return running;
    const initialization = this.initializeInventoryMetadata(businessId);
    this.metadataInitialization.set(businessId, initialization);
    try {
      await initialization;
    } finally {
      this.metadataInitialization.delete(businessId);
    }
  }

  private async initializeInventoryMetadata(businessId: string) {
    await this.prisma.unit.createMany({
      data: standardUnits.map((unit) => ({
        businessId,
        ...unit,
        isStandard: quickSelectUnitSymbols.has(unit.symbol),
        isQuickSelect: quickSelectUnitSymbols.has(unit.symbol),
      })),
      skipDuplicates: true,
    });
    const taxCount = await this.prisma.taxRate.count({ where: { businessId } });
    if (taxCount === 0) {
      await this.prisma.taxRate.createMany({
        data: [0, 5, 12, 18, 28].map((rate) => ({
          businessId,
          name: rate === 0 ? "GST 0% (Nil)" : `GST ${rate}%`,
          rate,
          cgstRate: rate / 2,
          sgstRate: rate / 2,
          igstRate: rate,
          isDefault: rate === 18,
          isActive: true,
        })),
      });
    }
  }

  async updateProduct(
    businessId: string,
    id: string,
    dto: Partial<CreateProductDto>,
    user?: AuthUser,
  ) {
    const product = await this.prisma.product.findFirst({
      where: { id, businessId },
      include: { variants: { include: { stockBalances: true } } },
    });
    if (!product) throw new NotFoundException("Product not found");
    if (user) {
      assertRecordBranchAccess(user, (product as any).branchId, "Product");
    }
    const sku = dto.sku?.trim();
    if (dto.sku !== undefined && !sku)
      throw new BadRequestException("SKU is required");
    if (sku && sku !== product.sku) {
      const duplicate = await this.prisma.product.findFirst({
        where: {
          businessId,
          ...((product as any).branchId ? { branchId: (product as any).branchId } : {}),
          sku,
          NOT: { id },
        },
      });
      if (duplicate) throw new ConflictException(`SKU "${sku}" already exists`);
    }
    const hasVariants = dto.hasVariants ?? product.hasVariants;
    const targetUnit = dto.unitId
      ? await this.prisma.unit?.findFirst({
          where: { id: dto.unitId, businessId },
        })
      : await this.prisma.unit?.findFirst({
          where: { id: product.unitId, businessId },
        });
    if (dto.unitId && !targetUnit) {
      throw new BadRequestException(
        "Selected unit does not belong to this business",
      );
    }
    if (targetUnit) {
      if (dto.minStockLevel !== undefined) {
        const err = validateUnitQuantity(
          dto.minStockLevel,
          targetUnit,
          "Minimum stock level",
        );
        if (err) throw new BadRequestException(err);
      }
      for (const variant of dto.variants || []) {
        if (variant.minStockLevel !== undefined) {
          const err = validateUnitQuantity(
            variant.minStockLevel,
            targetUnit,
            "Minimum stock level",
          );
          if (err) throw new BadRequestException(err);
        }
      }
      for (const allocation of dto.stockAllocations || []) {
        if (Number(allocation.quantity) > 0) {
          const err = validateUnitQuantity(
            allocation.quantity,
            targetUnit,
            "Opening stock",
          );
          if (err) throw new BadRequestException(err);
        }
      }
    }
    if (dto.taxRateId) {
      const taxRate = await this.prisma.taxRate.findFirst({
        where: { id: dto.taxRateId, businessId, isActive: true },
      });
      if (!taxRate)
        throw new BadRequestException(
          "Selected GST rate does not belong to this business",
        );
    }
    if (product.hasVariants && !hasVariants) {
      throw new BadRequestException(
        "Variant-enabled products cannot be converted back to a single variant",
      );
    }
    if (!product.hasVariants && hasVariants && dto.variants === undefined) {
      throw new BadRequestException(
        "Define product variants when enabling variant tracking",
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const updatedProduct = await tx.product.update({
        where: { id },
        data: {
          name: dto.name,
          sku,
          barcode: hasVariants ? null : dto.barcode,
          hsnCode: dto.hsnCode,
          batchNumber: dto.batchNumber !== undefined ? dto.batchNumber?.trim() || null : undefined,
          serialNumber: dto.serialNumber !== undefined ? dto.serialNumber?.trim() || null : undefined,
          manufacturingDate: dto.manufacturingDate !== undefined ? this.parseOptionalDate(dto.manufacturingDate) : undefined,
          expiryDate: dto.expiryDate !== undefined ? this.parseOptionalDate(dto.expiryDate) : undefined,
          description: dto.description,
          unitId: dto.unitId,
          taxRateId: dto.taxRateId,
          purchasePrice: dto.purchasePrice,
          mrp: dto.mrp,
          wholesalePrice: dto.wholesalePrice,
          retailPrice: dto.retailPrice,
          minStockLevel: dto.minStockLevel,
          imageUrl: dto.imageUrl,
          isTaxInclusive: dto.isTaxInclusive,
          isActive: dto.isActive,
          hasVariants,
        },
      });
      if (hasVariants && dto.variants !== undefined) {
        const savedVariants = await this.saveVariants(
          tx,
          businessId,
          product,
          dto.variants,
          !product.hasVariants,
        );
        if (!product.hasVariants) {
          await this.allocateLegacyStock(
            tx,
            businessId,
            product,
            savedVariants,
            dto.stockAllocations || [],
          );
        }
      } else if (!hasVariants) {
        const standard = dto.variants?.[0];
        const variantData = {
          sku,
          barcode: dto.barcode,
          purchasePrice: standard?.purchasePrice ?? dto.purchasePrice,
          mrp: standard?.mrp ?? dto.mrp,
          retailPrice: standard?.retailPrice ?? dto.retailPrice,
          minStockLevel: dto.minStockLevel ?? standard?.minStockLevel,
          taxRateId: (standard?.taxRateId ?? dto.taxRateId)
            ? await this.resolveVariantTaxRate(
                tx,
                businessId,
                standard?.taxRateId ?? dto.taxRateId,
                product.taxRateId,
              )
            : undefined,
          isTaxInclusive: standard?.isTaxInclusive ?? dto.isTaxInclusive,
          batchNumber:
            standard?.batchNumber !== undefined || dto.batchNumber !== undefined
              ? (standard?.batchNumber ?? dto.batchNumber)?.trim() || null
              : undefined,
          serialNumber:
            standard?.serialNumber !== undefined || dto.serialNumber !== undefined
              ? (standard?.serialNumber ?? dto.serialNumber)?.trim() || null
              : undefined,
          manufacturingDate:
            standard?.manufacturingDate !== undefined || dto.manufacturingDate !== undefined
              ? this.parseOptionalDate(standard?.manufacturingDate ?? dto.manufacturingDate)
              : undefined,
          expiryDate:
            standard?.expiryDate !== undefined || dto.expiryDate !== undefined
              ? this.parseOptionalDate(standard?.expiryDate ?? dto.expiryDate)
              : undefined,
        };
        if (Object.values(variantData).some((value) => value !== undefined)) {
          await tx.productVariant.updateMany({
            where: { productId: id, name: "Standard" },
            data: variantData,
          });
        }
      }

      return updatedProduct;
    });
  }

  private parseOptionalDate(value?: string | Date | null): Date | null {
    if (!value) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    const trimmed = String(value).trim();
    if (!trimmed) return null;
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      throw new BadRequestException(`Invalid date value "${trimmed}"`);
    }
    return parsed;
  }

  private normalizeVariantAttributes(attributes: Record<string, string>) {
    if (
      !attributes ||
      typeof attributes !== "object" ||
      Array.isArray(attributes)
    ) {
      throw new BadRequestException(
        "Each variant must include attribute names and values",
      );
    }
    if (Object.values(attributes).some((value) => typeof value !== "string")) {
      throw new BadRequestException("Variant attribute values must be text");
    }
    const entries = Object.entries(attributes)
      .map(([key, value]) => [key.trim(), value.trim()] as const)
      .filter(([key, value]) => key && value)
      .sort(([a], [b]) =>
        a.localeCompare(b, undefined, { sensitivity: "base" }),
      );
    if (
      !entries.length ||
      entries.some(
        ([key], index) =>
          entries.findIndex(
            ([other]) => other.toLowerCase() === key.toLowerCase(),
          ) !== index,
      )
    ) {
      throw new BadRequestException(
        "Each variant must have at least one unique, non-empty attribute",
      );
    }
    const normalized = Object.fromEntries(entries);
    const combinationKey = entries
      .map(
        ([key, value]) =>
          `${encodeURIComponent(key.toLowerCase())}=${encodeURIComponent(value.toLowerCase())}`,
      )
      .join("&");
    return {
      attributes: normalized,
      combinationKey,
      attributeSearch: entries
        .map(([key, value]) => `${key}: ${value}`)
        .join(" "),
      name: entries.map(([, value]) => value).join(" / "),
    };
  }

  private async resolveVariantTaxRate(
    tx: Prisma.TransactionClient,
    businessId: string,
    requestedTaxRateId: string | undefined,
    fallbackTaxRateId: string,
  ) {
    const taxRateId = requestedTaxRateId || fallbackTaxRateId;
    const taxRate = await tx.taxRate.findFirst({
      where: { id: taxRateId, businessId },
      select: { id: true },
    });
    if (!taxRate) {
      throw new BadRequestException(
        "Selected GST rate does not belong to this business",
      );
    }
    return taxRate.id;
  }

  private async saveVariants(
    tx: Prisma.TransactionClient,
    businessId: string,
    product: {
      id: string;
      branchId?: string;
      sku: string;
      taxRateId: string;
      isTaxInclusive: boolean;
      purchasePrice: Prisma.Decimal | number;
      mrp: Prisma.Decimal | number;
      retailPrice: Prisma.Decimal | number;
      minStockLevel: Prisma.Decimal | number;
    },
    inputs: NonNullable<CreateProductDto["variants"]>,
    preserveLegacyStandard = false,
  ) {
    if (!inputs.length)
      throw new BadRequestException("Add at least one variant");
    if (inputs.every((variant) => variant.isActive === false)) {
      throw new BadRequestException(
        "At least one product variant must be active",
      );
    }
    const keys = new Set<string>();
    const skus = new Set<string>();
    const saved: Array<{ id: string; sku: string }> = [];
    for (const input of inputs) {
      const parsed = this.normalizeVariantAttributes(input.attributes);
      if (keys.has(parsed.combinationKey)) {
        throw new ConflictException(
          "Variant attribute combinations must be unique",
        );
      }
      keys.add(parsed.combinationKey);
      const generatedSku =
        `${product.sku}-${Object.values(parsed.attributes).join("-")}`
          .normalize("NFKD")
          .replace(/[^a-zA-Z0-9-]+/g, "-")
          .replace(/-+/g, "-")
          .replace(/^-|-$/g, "")
          .toUpperCase();
      const sku = (input.sku?.trim() || generatedSku).toUpperCase();
      if (skus.has(sku))
        throw new ConflictException(
          `SKU "${sku}" is duplicated in this product`,
        );
      skus.add(sku);

      const sameProductSku = await tx.product.findFirst({
        where: {
          businessId,
          ...(product.branchId ? { branchId: product.branchId } : {}),
          sku: { equals: sku, mode: "insensitive" },
          NOT: { id: product.id },
        },
      });
      if (sameProductSku)
        throw new ConflictException(
          `SKU "${sku}" already belongs to another product`,
        );
      const sameSku = await tx.productVariant.findFirst({
        where: {
          ...(product.branchId ? { branchId: product.branchId } : {}),
          sku: { equals: sku, mode: "insensitive" },
          ...(input.id ? { NOT: { id: input.id } } : {}),
        },
      });
      if (sameSku) throw new ConflictException(`SKU "${sku}" already exists`);
      if (input.barcode?.trim()) {
        const sameBarcode = await tx.productVariant.findFirst({
          where: {
            ...(product.branchId ? { branchId: product.branchId } : {}),
            barcode: input.barcode.trim(),
            ...(input.id ? { NOT: { id: input.id } } : {}),
          },
        });
        if (sameBarcode)
          throw new ConflictException(
            `Barcode "${input.barcode.trim()}" already exists`,
          );
      }

      let existing = input.id
        ? await tx.productVariant.findFirst({
            where: { id: input.id, productId: product.id },
          })
        : await tx.productVariant.findFirst({
            where: {
              productId: product.id,
              combinationKey: parsed.combinationKey,
            },
          });
      if (input.id && !existing)
        throw new NotFoundException("Variant not found for this product");
      const data = {
        name: parsed.name,
        sku,
        barcode: input.barcode?.trim() || null,
        attributes: parsed.attributes,
        attributeSearch: parsed.attributeSearch,
        combinationKey: parsed.combinationKey,
        purchasePrice: input.purchasePrice ?? product.purchasePrice,
        mrp: input.mrp ?? product.mrp,
        retailPrice: input.retailPrice ?? product.retailPrice,
        minStockLevel: input.minStockLevel ?? product.minStockLevel,
        taxRateId: await this.resolveVariantTaxRate(
          tx,
          businessId,
          input.taxRateId,
          product.taxRateId,
        ),
        isTaxInclusive: input.isTaxInclusive ?? product.isTaxInclusive,
        imageUrl: input.imageUrl || null,
        isActive: input.isActive ?? true,
        batchNumber: input.batchNumber?.trim() || null,
        serialNumber: input.serialNumber?.trim() || null,
        manufacturingDate: this.parseOptionalDate(input.manufacturingDate),
        expiryDate: this.parseOptionalDate(input.expiryDate),
      };
      const variant = existing
        ? await tx.productVariant.update({ where: { id: existing.id }, data })
        : await tx.productVariant.create({
            data: {
              productId: product.id,
              branchId: product.branchId!,
              ...data,
            },
          });
      saved.push({ id: variant.id, sku: variant.sku });
    }

    const savedIds = saved.map((variant) => variant.id);
    const previous = await tx.productVariant.findMany({
      where: {
        productId: product.id,
        ...(savedIds.length ? { id: { notIn: savedIds } } : {}),
      },
      select: { id: true, name: true },
    });
    for (const variant of previous) {
      const [balances, movementCount] = await Promise.all([
        tx.stockBalance.findMany({
          where: { variantId: variant.id },
          select: { quantity: true },
        }),
        tx.stockMovement.count({ where: { variantId: variant.id } }),
      ]);
      if (preserveLegacyStandard && variant.name === "Standard") {
        await tx.productVariant.update({
          where: { id: variant.id },
          data: { isActive: false },
        });
      } else if (
        movementCount ||
        balances.some((balance) => Number(balance.quantity) > 0)
      ) {
        throw new ConflictException(
          "Variants with stock or transaction history cannot be removed",
        );
      } else {
        await tx.productVariant.delete({ where: { id: variant.id } });
      }
    }
    return saved;
  }

  private async allocateLegacyStock(
    tx: Prisma.TransactionClient,
    businessId: string,
    product: {
      id: string;
      variants: Array<{
        id: string;
        name: string;
        stockBalances: Array<{
          branchId: string;
          quantity: Prisma.Decimal;
          averageCost: Prisma.Decimal;
        }>;
      }>;
    },
    variants: Array<{ id: string; sku: string }>,
    allocations: NonNullable<CreateProductDto["stockAllocations"]>,
  ) {
    const legacy = product.variants.find(
      (variant) => variant.name === "Standard",
    );
    if (!legacy) return;
    const sourceBalances = legacy.stockBalances.filter(
      (balance) => Number(balance.quantity) > 0,
    );
    if (!sourceBalances.length) return;
    if (!allocations.length) {
      throw new BadRequestException(
        "Allocate the existing stock to variants before enabling variants",
      );
    }
    const variantsBySku = new Map(
      variants.map((variant) => [variant.sku, variant]),
    );
    for (const balance of sourceBalances) {
      const branchAllocations = allocations.filter(
        (allocation) => allocation.branchId === balance.branchId,
      );
      const total = branchAllocations.reduce(
        (sum, allocation) => sum + Number(allocation.quantity),
        0,
      );
      if (Math.abs(total - Number(balance.quantity)) > 0.0001) {
        throw new BadRequestException(
          `Variant allocations for branch ${balance.branchId} must equal the existing stock`,
        );
      }
      for (const allocation of branchAllocations) {
        const variant = variantsBySku.get(allocation.sku);
        const quantity = Number(allocation.quantity);
        if (!variant || !Number.isFinite(quantity) || quantity <= 0) {
          throw new BadRequestException(
            "Every stock allocation must target a valid variant with a positive quantity",
          );
        }
        const branch = await tx.branch.findFirst({
          where: { id: balance.branchId, businessId },
        });
        if (!branch)
          throw new NotFoundException(
            "Stock allocation branch not found for this business",
          );
        await tx.stockBalance.upsert({
          where: {
            branchId_variantId: { branchId: branch.id, variantId: variant.id },
          },
          create: {
            branchId: branch.id,
            variantId: variant.id,
            quantity,
            averageCost: balance.averageCost,
          },
          update: { quantity: { increment: quantity } },
        });
        const movement = {
          branchId: branch.id,
          quantity,
          unitCost: balance.averageCost,
          totalCost: quantity * Number(balance.averageCost),
          reason: "Existing stock allocated during variant conversion",
        };
        await tx.stockMovement.create({
          data: {
            ...movement,
            variantId: legacy.id,
            type: StockMovementType.MANUAL_OUT,
          },
        });
        await tx.stockMovement.create({
          data: {
            ...movement,
            variantId: variant.id,
            type: StockMovementType.MANUAL_IN,
          },
        });
      }
      await tx.stockBalance.updateMany({
        where: { branchId: balance.branchId, variantId: legacy.id },
        data: { quantity: 0 },
      });
    }
    if (
      allocations.some(
        (allocation) =>
          !sourceBalances.some(
            (balance) => balance.branchId === allocation.branchId,
          ),
      )
    ) {
      throw new BadRequestException(
        "Stock allocation contains a branch without existing stock",
      );
    }
  }

  async removeProduct(businessId: string, id: string, user?: AuthUser) {
    const product = await this.prisma.product.findFirst({
      where: { id, businessId },
    });
    if (!product) throw new NotFoundException("Product not found");
    if (user) {
      assertRecordBranchAccess(user, (product as any).branchId, "Product");
    }
    return this.prisma.product.update({
      where: { id },
      data: { isActive: false },
    });
  }

  async inventorySnapshot(businessId: string, branchId?: string) {
    const products = await this.prisma.product.findMany({
      where: {
        businessId,
        isActive: true,
        ...(branchId
          ? {
              OR: [
                { branchId },
                {
                  variants: {
                    some: {
                      isActive: true,
                      OR: [
                        { branchId },
                        { stockBalances: { some: { branchId } } },
                      ],
                    },
                  },
                },
              ],
            }
          : {}),
      },
      include: {
        unit: true,
        category: true,
        variants: branchId
          ? {
              where: {
                isActive: true,
                OR: [
                  { branchId },
                  { stockBalances: { some: { branchId } } },
                ],
              },
              include: { taxRate: true, stockBalances: { where: { branchId } } },
            }
          : { where: { isActive: true }, include: { taxRate: true, stockBalances: true } },
      },
    });
    const unitTotals = new Map<
      string,
      { symbol: string; quantity: number; decimalPlaces: number; quantityType: string }
    >();
    let totalVariants = 0;
    let variantProductsCount = 0;
    let lowStockSkus = 0;
    let outOfStockSkus = 0;
    const rows = products.map((p) => {
      const rawActive = p.variants.filter((v) => v.isActive !== false);
      let activeVariants = rawActive;
      if (p.hasVariants) {
        const combo = rawActive.filter((v) => Boolean(v.combinationKey));
        if (combo.length > 0) activeVariants = combo;
      } else {
        const std = rawActive.find((v) => v.name === "Standard");
        activeVariants = std ? [std] : rawActive.slice(0, 1);
      }
      totalVariants += activeVariants.length;
      if (p.hasVariants) variantProductsCount += 1;
      for (const variant of activeVariants) {
        const variantStock = roundQuantity(
          variant.stockBalances.reduce(
            (sum, balance) => sum + Number(balance.quantity || 0),
            0,
          ),
        );
        const minimum = Number(variant.minStockLevel ?? p.minStockLevel ?? 0);
        if (variantStock <= 0) {
          outOfStockSkus += 1;
        } else if (minimum > 0 && variantStock <= minimum) {
          lowStockSkus += 1;
        }
      }
      const stock = roundQuantity(
        activeVariants.reduce(
          (n, v) =>
            n +
            v.stockBalances.reduce(
              (s, b) => s + Number(b.quantity || 0),
              0,
            ),
          0,
        ),
      );
      const unitSymbol = p.unit?.symbol || "PCS";
      const prevUnit = unitTotals.get(unitSymbol) || {
        symbol: unitSymbol,
        quantity: 0,
        decimalPlaces: p.unit?.decimalPlaces ?? 0,
        quantityType: p.unit?.quantityType ?? "WHOLE",
      };
      prevUnit.quantity = roundQuantity(prevUnit.quantity + stock);
      unitTotals.set(unitSymbol, prevUnit);

      const valuation = activeVariants.reduce(
        (n, v) =>
          n +
          v.stockBalances.reduce(
            (s, b) => s + Number(b.quantity) * Number(b.averageCost),
            0,
          ),
        0,
      );
      const isOutOfStock = stock <= 0;
      const isLowStock = p.hasVariants
        ? !isOutOfStock &&
          activeVariants.some((variant) => {
            const variantStock = roundQuantity(
              variant.stockBalances.reduce(
                (sum, balance) => sum + Number(balance.quantity),
                0,
              ),
            );
            const minimum = Number(variant.minStockLevel ?? p.minStockLevel);
            return variantStock > 0 && minimum > 0 && variantStock <= minimum;
          })
        : stock > 0 &&
          Number(p.minStockLevel) > 0 &&
          stock <= Number(p.minStockLevel);
      return {
        ...p,
        totalStock: stock,
        valuation,
        isLowStock,
        isOutOfStock,
      };
    });
    const totalStockQuantity = roundQuantity(
      rows.reduce((n, p) => n + p.totalStock, 0),
    );
    const lowStockProducts = rows.filter((p) => p.isLowStock).length;
    const outOfStockProducts = rows.filter((p) => p.isOutOfStock).length;
    const inStockProducts = Math.max(
      0,
      products.length - lowStockProducts - outOfStockProducts,
    );
    const inStockSkus = Math.max(
      0,
      totalVariants - lowStockSkus - outOfStockSkus,
    );
    const stockUnitBreakdown = Array.from(unitTotals.values())
      .filter((u) => u.quantity > 0)
      .sort((a, b) => b.quantity - a.quantity);
    const skuRows = products.flatMap((p) => {
      const rawActive = p.variants.filter((v) => v.isActive !== false);
      const activeVariants = p.hasVariants
        ? (() => {
            const combo = rawActive.filter((v) => Boolean(v.combinationKey));
            return combo.length > 0 ? combo : rawActive;
          })()
        : (() => {
            const standard = rawActive.find((v) => v.name === "Standard");
            return standard ? [standard] : rawActive.slice(0, 1);
          })();
      return activeVariants.map((variant) => {
        const branchStock: Record<string, number> = {};
        // Branch assignment is part of the SKU scope even when no balance row
        // exists yet. This keeps zero-stock SKUs visible in reports.
        branchStock[variant.branchId] = 0;
        let weightedCost = 0;
        let totalStock = 0;
        for (const balance of variant.stockBalances) {
          const quantity = Number(balance.quantity || 0);
          const averageCost = Number(balance.averageCost || 0);
          branchStock[balance.branchId] = quantity;
          totalStock += quantity;
          weightedCost += quantity * averageCost;
        }
        return {
          id: variant.id,
          productId: p.id,
          name: p.hasVariants ? `${p.name} - ${variant.name}` : p.name,
          sku: variant.sku || p.sku,
          isActive: p.isActive && variant.isActive,
          category: (p as any).category?.name || "",
          unit: p.unit?.symbol || "PCS",
          salePrice: Number(variant.retailPrice ?? p.retailPrice ?? variant.mrp),
          taxRate: Number(variant.taxRate?.rate || 0),
          avgCost: totalStock ? weightedCost / totalStock : Number(variant.purchasePrice || 0),
          latestCost: Number(variant.purchasePrice || 0),
          reorderLevel: Number(variant.minStockLevel ?? p.minStockLevel ?? 0),
          branchStock,
          totalStock: roundQuantity(totalStock),
        };
      });
    });
    return {
      totalProducts: products.length,
      totalVariants,
      variantProductsCount,
      totalStockQuantity,
      stockUnitBreakdown,
      inventoryValuation: rows.reduce((n, p) => n + p.valuation, 0),
      inStockProducts,
      lowStockProducts,
      outOfStockProducts,
      inStockSkus,
      lowStockSkus,
      outOfStockSkus,
      rows,
      skuRows,
    };
  }

  async overview(businessId: string, branchId?: string) {
    const snapshot = await this.inventorySnapshot(businessId, branchId);
    const recentMovements = await this.prisma.stockMovement.findMany({
      where: { branch: { businessId, ...(branchId ? { id: branchId } : {}) } },
      include: { variant: { include: { product: true } }, branch: true },
      orderBy: { createdAt: "desc" },
      take: 8,
    });
    const { rows, ...summary } = snapshot;
    return { ...summary, recentMovements };
  }

  private buildVariantSearchFilter(
    search?: string,
  ): Prisma.ProductVariantWhereInput | undefined {
    const term = search?.trim();
    if (!term) return undefined;
    return {
      OR: [
        { sku: { contains: term, mode: "insensitive" } },
        { barcode: { contains: term, mode: "insensitive" } },
        { attributeSearch: { contains: term, mode: "insensitive" } },
        {
          product: {
            OR: [
              { name: { contains: term, mode: "insensitive" } },
              { sku: { contains: term, mode: "insensitive" } },
              { barcode: { contains: term, mode: "insensitive" } },
              { hsnCode: { contains: term, mode: "insensitive" } },
            ],
          },
        },
      ],
    };
  }

  async balancesPage(businessId: string, params: PaginationParams, branchId?: string) {
    const { page, limit, skip } = this.getPagination(params);
    const term = params.search?.trim();
    const variantSearch = this.buildVariantSearchFilter(term);
    const where: Prisma.StockBalanceWhereInput = {
      branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      ...(term && variantSearch
        ? {
            OR: [
              { variant: variantSearch },
              { branch: { name: { contains: term, mode: "insensitive" } } },
            ],
          }
        : {}),
    };
    const [total, data] = await Promise.all([
      this.prisma.stockBalance.count({ where }),
      this.prisma.stockBalance.findMany({
        where,
        skip,
        take: limit,
        include: {
          branch: true,
          variant: {
            include: { product: { include: { unit: true } } },
          },
        },
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      }),
    ]);
    return { data, meta: this.paginationMeta(total, page, limit) };
  }

  async movementsPage(
    businessId: string,
    params: PaginationParams,
    transfersOnly = false,
    branchId?: string,
  ) {
    const { page, limit, skip } = this.getPagination(params);
    const term = params.search?.trim();
    const variantSearch = this.buildVariantSearchFilter(term);
    const where: Prisma.StockMovementWhereInput = {
      branch: { businessId, ...(branchId ? { id: branchId } : {}) },
      ...(term && variantSearch
        ? {
            OR: [
              { variant: variantSearch },
              { branch: { name: { contains: term, mode: "insensitive" } } },
              { reason: { contains: term, mode: "insensitive" } },
              { notes: { contains: term, mode: "insensitive" } },
            ],
          }
        : {}),
      ...(transfersOnly
        ? {
            type: {
              in: [
                StockMovementType.IN_TRANSFER,
                StockMovementType.OUT_TRANSFER,
              ],
            },
          }
        : {}),
    };
    const [total, data] = await Promise.all([
      this.prisma.stockMovement.count({ where }),
      this.prisma.stockMovement.findMany({
        where,
        skip,
        take: limit,
        include: { branch: true, variant: { include: { product: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
    ]);
    return { data, meta: this.paginationMeta(total, page, limit) };
  }

  async balances(businessId: string, search?: string) {
    const term = search?.trim();
    const variantSearch = this.buildVariantSearchFilter(term);
    return this.prisma.stockBalance.findMany({
      where: {
        branch: { businessId },
        ...(term && variantSearch
          ? {
              OR: [
                { variant: variantSearch },
                { branch: { name: { contains: term, mode: "insensitive" } } },
              ],
            }
          : {}),
      },
      include: {
        branch: true,
        variant: {
          include: { product: { include: { unit: true } } },
        },
      },
      orderBy: { updatedAt: "desc" },
    });
  }

  async movements(businessId: string, search?: string) {
    const term = search?.trim();
    const variantSearch = this.buildVariantSearchFilter(term);
    return this.prisma.stockMovement.findMany({
      where: {
        branch: { businessId },
        ...(term && variantSearch
          ? {
              OR: [
                { variant: variantSearch },
                { branch: { name: { contains: term, mode: "insensitive" } } },
                { reason: { contains: term, mode: "insensitive" } },
                { notes: { contains: term, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: { branch: true, variant: { include: { product: true } } },
      orderBy: { createdAt: "desc" },
      take: 200,
    });
  }

  async stockOperation(businessId: string, userId: string, dto: any, user?: AuthUser) {
    const effectiveBranchId = user
      ? resolveWriteBranchId(user, dto.branchId)
      : dto.branchId;
    const quantity = Number(dto.quantity);
    if (
      !dto.variantId ||
      !effectiveBranchId ||
      !Number.isFinite(quantity) ||
      quantity <= 0
    )
      throw new BadRequestException(
        "Variant, branch and a positive quantity are required",
      );
    if (!["IN", "OUT"].includes(dto.type))
      throw new BadRequestException("Unsupported stock operation");
    return this.prisma.$transaction(async (tx) => {
      if (dto.idempotencyKey) {
        const existing = await tx.stockMovement.findFirst({ where: { branchId: effectiveBranchId, idempotencyKey: dto.idempotencyKey } });
        if (existing) return existing;
      }
      const branch = await tx.branch.findFirst({
        where: { id: effectiveBranchId, businessId, isActive: true },
      });
      if (!branch)
        throw new NotFoundException("Branch not found for this business");
      const variant = await tx.productVariant.findFirst({
        where: { id: dto.variantId, isActive: true, product: { businessId } },
        include: {
          product: {
            select: {
              hasVariants: true,
              unit: { select: { decimalPlaces: true, quantityType: true } },
            },
          },
        },
      });
      if (!variant)
        throw new NotFoundException(
          "Product variant not found for this business",
        );
      if (variant.product.hasVariants && !variant.combinationKey) {
        throw new BadRequestException(
          "Select a product variant before recording stock",
        );
      }
      const current = await tx.stockBalance.findUnique({
        where: {
          branchId_variantId: { branchId: branch.id, variantId: dto.variantId },
        },
      });
      const isOut = dto.type === "OUT";
      const qtyValidationError = validateUnitQuantity(
        quantity,
        variant.product.unit,
      );
      if (qtyValidationError) {
        throw new BadRequestException(qtyValidationError);
      }
      const normalizedQuantity = roundQuantity(quantity);
      const currentQty = roundQuantity(Number(current?.quantity || 0));
      if (isOut && currentQty < normalizedQuantity)
        throw new BadRequestException(
          "Insufficient stock. Negative stock is not allowed",
        );
      const nextQty = roundQuantity(
        currentQty + (isOut ? -normalizedQuantity : normalizedQuantity),
      );
      const cost = Number(dto.unitCost ?? variant.purchasePrice);
      const averageCost =
        nextQty > 0 && !isOut
          ? (currentQty * Number(current?.averageCost || cost) +
              normalizedQuantity * cost) /
            nextQty
          : Number(current?.averageCost || cost);
      if (isOut) {
        const updated = await tx.stockBalance.updateMany({
          where: {
            branchId: branch.id,
            variantId: dto.variantId,
            quantity: { gte: normalizedQuantity },
          },
          data: { quantity: { decrement: normalizedQuantity } },
        });
        if (!updated.count)
          throw new BadRequestException(
            "Insufficient stock. Negative stock is not allowed",
          );
      } else {
        await tx.stockBalance.upsert({
          where: {
            branchId_variantId: {
              branchId: branch.id,
              variantId: dto.variantId,
            },
          },
          create: {
            branchId: branch.id,
            variantId: dto.variantId,
            quantity: nextQty,
            averageCost,
          },
          update: { quantity: { increment: normalizedQuantity }, averageCost },
        });
      }
      const movementType = isOut ? "MANUAL_OUT" : "MANUAL_IN";
      return tx.stockMovement.create({
        data: {
          branchId: branch.id,
          variantId: dto.variantId,
          type: movementType,
          quantity: normalizedQuantity,
          unitCost: cost,
          totalCost: normalizedQuantity * cost,
          notes: dto.reference || dto.notes,
          reason: dto.reason,
          performedById: userId,
          idempotencyKey: dto.idempotencyKey,
        },
      });
    });
  }

  async transfer(businessId: string, userId: string, dto: any, user?: AuthUser) {
    if (user && !resolveBranchScope(user).isHeadOffice) {
      throw new ForbiddenException("Only Head Office users can initiate inter-branch stock transfers");
    }
    if (dto.fromBranchId === dto.toBranchId)
      throw new BadRequestException(
        "Source and destination branches must differ",
      );
    const rawItems: Array<{ variantId: string; quantity: number }> =
      Array.isArray(dto.items) && dto.items.length > 0
        ? dto.items
        : dto.variantId
          ? [{ variantId: dto.variantId, quantity: dto.quantity }]
          : [];
    if (rawItems.length === 0) {
      throw new BadRequestException("Select at least one product to transfer");
    }
    const seenVariantIds = new Set<string>();
    for (const item of rawItems) {
      if (!item.variantId) {
        throw new BadRequestException("Each transfer row must select a product");
      }
      if (seenVariantIds.has(item.variantId)) {
        throw new BadRequestException("Duplicate product selected in transfer list");
      }
      seenVariantIds.add(item.variantId);
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.idempotencyKey) {
        const existing = await tx.stockMovement.findFirst({
          where: {
            idempotencyKey: {
              in: [
                `${dto.idempotencyKey}:out`,
                `${dto.idempotencyKey}:in`,
                `${dto.idempotencyKey}:0:out`,
                `${dto.idempotencyKey}:0:in`,
              ],
            },
          },
        });
        if (existing) return existing;
      }
      const from = await tx.branch.findFirst({
        where: { id: dto.fromBranchId, businessId, isActive: true },
      });
      const to = await tx.branch.findFirst({
        where: { id: dto.toBranchId, businessId, isActive: true },
      });
      if (!from || !to)
        throw new NotFoundException(
          "Transfer branch not found for this business",
        );

      const createdMovements: any[] = [];
      for (let idx = 0; idx < rawItems.length; idx += 1) {
        const item = rawItems[idx];
        const variant = await tx.productVariant.findFirst({
          where: { id: item.variantId, isActive: true, product: { businessId } },
          include: {
            product: {
              select: {
                name: true,
                hasVariants: true,
                unit: { select: { decimalPlaces: true, quantityType: true } },
              },
            },
          },
        });
        if (!variant)
          throw new NotFoundException(
            "Product variant not found for this business",
          );
        if (variant.product.hasVariants && !variant.combinationKey) {
          throw new BadRequestException(
            `Select a product variant for ${variant.product.name} before transferring stock`,
          );
        }
        const qty = Number(item.quantity);
        if (!Number.isFinite(qty) || qty <= 0)
          throw new BadRequestException("Transfer quantity must be positive");
        const transferValidationError = validateUnitQuantity(
          qty,
          variant.product.unit,
        );
        if (transferValidationError) {
          throw new BadRequestException(transferValidationError);
        }
        const normalizedQty = roundQuantity(qty);
        const balance = await tx.stockBalance.findUnique({
          where: {
            branchId_variantId: { branchId: from.id, variantId: item.variantId },
          },
        });
        if (!balance || roundQuantity(Number(balance.quantity)) < normalizedQty)
          throw new BadRequestException(
            `Insufficient stock for ${variant.product.name} (${variant.sku})`,
          );
        const balanceUpdated = await tx.stockBalance.updateMany({
          where: { id: balance.id, quantity: { gte: normalizedQty } },
          data: { quantity: { decrement: normalizedQty } },
        });
        if (!balanceUpdated.count)
          throw new BadRequestException(
            `Insufficient stock for ${variant.product.name} (${variant.sku})`,
          );
        await tx.stockBalance.upsert({
          where: {
            branchId_variantId: { branchId: to.id, variantId: item.variantId },
          },
          create: {
            branchId: to.id,
            variantId: item.variantId,
            quantity: normalizedQty,
            averageCost: balance.averageCost,
          },
          update: {
            quantity: { increment: normalizedQty },
            averageCost: balance.averageCost,
          },
        });
        const common = {
          variantId: item.variantId,
          quantity: normalizedQty,
          unitCost: balance.averageCost,
          totalCost: normalizedQty * Number(balance.averageCost),
          notes: dto.reason || "Branch stock transfer",
          referenceId: undefined,
          performedById: userId,
        };
        const keySuffix = rawItems.length === 1 ? "" : `:${idx}`;
        await tx.stockMovement.create({
          data: {
            branchId: from.id,
            type: "OUT_TRANSFER",
            ...common,
            idempotencyKey: dto.idempotencyKey
              ? `${dto.idempotencyKey}${keySuffix}:out`
              : undefined,
          },
        });
        const inMovement = await tx.stockMovement.create({
          data: {
            branchId: to.id,
            type: "IN_TRANSFER",
            ...common,
            idempotencyKey: dto.idempotencyKey
              ? `${dto.idempotencyKey}${keySuffix}:in`
              : undefined,
          },
        });
        createdMovements.push(inMovement);
      }

      return Array.isArray(dto.items)
        ? { transferredCount: createdMovements.length, movements: createdMovements }
        : createdMovements[0];
    });
  }

}
