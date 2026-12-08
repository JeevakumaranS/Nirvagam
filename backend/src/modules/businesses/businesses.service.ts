import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ConflictException,
  InternalServerErrorException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateBusinessDto } from './dto/create-business.dto';
import { UpdateBusinessDto } from './dto/update-business.dto';
import { CreateBranchDto } from './dto/create-branch.dto';
import { UpdateBranchDto } from './dto/update-branch.dto';
import { BUILT_IN_INVOICE_TEMPLATE_IDS } from './dto/update-invoice-template.dto';
import {
  ImportInvoiceTemplateDto,
  PreviewInvoiceTemplateDto,
  UpdateCustomInvoiceTemplateMetadataDto,
} from './dto/import-invoice-template.dto';
import { normalizeInvoiceTemplateContent } from './invoice-template-css';

@Injectable()
export class BusinessesService {
  constructor(private prisma: PrismaService) {}

  async findAll(tenantId: string) {
    if (!tenantId) {
      return [];
    }
    return this.prisma.business.findMany({
      where: { tenantId, isActive: true },
      include: {
        branches: { where: { isActive: true } },
        gstRegistrations: true,
        _count: {
          select: {
            products: true,
            customers: true,
            suppliers: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(tenantId: string, businessId: string) {
    const business = await this.prisma.business.findFirst({
      where: { id: businessId, tenantId },
      include: {
        branches: { where: { isActive: true } },
        gstRegistrations: true,
        fiscalPeriods: true,
        documentSequences: true,
      },
    });

    if (!business) {
      throw new NotFoundException('Business entity not found');
    }

    return business;
  }

  async create(tenantId: string, dto: CreateBusinessDto) {
    this.validateImage(dto.logoUrl, 'Logo');
    this.validateImage(dto.signatureUrl, 'Digital signature');
    return this.prisma.$transaction(async (tx) => {
      const business = await tx.business.create({
        data: {
          tenantId,
          legalName: dto.legalName,
          tradeName: dto.tradeName,
          businessType: dto.businessType as any || 'PROPRIETORSHIP',
          industry: dto.industry as any || 'RETAIL',
          pan: dto.pan,
          email: dto.email,
          phone: dto.phone,
          logoUrl: dto.logoUrl,
          signatureUrl: dto.signatureUrl,
          taxSettings: dto.taxSettings || {},
          addressLine1: dto.addressLine1,
          addressLine2: dto.addressLine2,
          city: dto.city,
          state: dto.state,
          stateCode: dto.stateCode,
          pincode: dto.pincode,
          country: 'India',
        },
      });

      return business;
    });
  }

  async update(tenantId: string, businessId: string, dto: UpdateBusinessDto) {
    const exists = await this.prisma.business.findFirst({
      where: { id: businessId, tenantId },
    });
    if (!exists) {
      throw new NotFoundException('Business entity not found');
    }
    this.validateImage(dto.logoUrl, 'Logo');
    this.validateImage(dto.signatureUrl, 'Digital signature');

    return this.prisma.business.update({
      where: { id: businessId },
      data: dto as any,
    });
  }

  async getInvoiceTemplate(tenantId: string, businessId: string) {
    const business = await this.prisma.business.findFirst({
      where: { id: businessId, tenantId },
      include: {
        customInvoiceTemplates: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!business) {
      throw new NotFoundException('Business entity not found');
    }

    const customTemplates = business.customInvoiceTemplates.map((template) => ({
      id: template.id,
      name: template.name,
      description: template.description,
      fileFormat: template.fileFormat,
      css: template.css,
    }));
    const selectedCustomId = getCustomTemplateRecordId(business.invoiceTemplate);
    const isBuiltIn = isBuiltInInvoiceTemplateId(business.invoiceTemplate);
    if (!isBuiltIn && (!selectedCustomId || !customTemplates.some((template) => template.id === selectedCustomId))) {
      throw new InternalServerErrorException('Business has an invalid invoice template setting');
    }

    return { templateId: business.invoiceTemplate, customTemplates };
  }

  async previewInvoiceTemplate(
    tenantId: string,
    businessId: string,
    dto: PreviewInvoiceTemplateDto,
  ) {
    await this.findBusinessForInvoiceTemplates(tenantId, businessId);
    return normalizeInvoiceTemplateContent(
      dto.fileFormat,
      dto.content,
    );
  }

  async importCustomInvoiceTemplate(
    tenantId: string,
    businessId: string,
    dto: ImportInvoiceTemplateDto,
  ) {
    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException('A name is required for the imported invoice template');
    }
    const description = dto.description?.trim() || '';
    const normalized = normalizeInvoiceTemplateContent(
      dto.fileFormat,
      dto.content,
    );
    await this.findBusinessForInvoiceTemplates(tenantId, businessId);

    const customTemplate = await this.prisma.businessInvoiceTemplate.create({
      data: {
        businessId,
        name,
        description,
        fileFormat: dto.fileFormat,
        css: normalized.css,
        ...(normalized.configuration ? { configuration: normalized.configuration } : {}),
      },
      select: {
        id: true,
        name: true,
        description: true,
        fileFormat: true,
        css: true,
      },
    });
    return { customTemplate };
  }

  async updateCustomInvoiceTemplateMetadata(
    tenantId: string,
    businessId: string,
    templateId: string,
    dto: UpdateCustomInvoiceTemplateMetadataDto,
  ) {
    const id = getCustomTemplateRecordId(`CUSTOM:${templateId}`);
    if (!id) {
      throw new NotFoundException('Custom invoice template not found');
    }
    await this.findBusinessForInvoiceTemplates(tenantId, businessId);

    const template = await this.prisma.businessInvoiceTemplate.findFirst({
      where: { id, businessId },
      select: { id: true },
    });
    if (!template) {
      throw new NotFoundException('Custom invoice template not found');
    }

    const name = dto.name.trim();
    if (!name) {
      throw new BadRequestException('A name is required for the custom invoice template');
    }

    return this.prisma.businessInvoiceTemplate.update({
      where: { id },
      data: {
        name,
        description: dto.description.trim(),
      },
      select: {
        id: true,
        name: true,
        description: true,
        fileFormat: true,
        css: true,
      },
    });
  }

  async deleteCustomInvoiceTemplate(
    tenantId: string,
    businessId: string,
    templateId: string,
  ) {
    const id = getCustomTemplateRecordId(`CUSTOM:${templateId}`);
    if (!id) {
      throw new NotFoundException('Custom invoice template not found');
    }
    const business = await this.findBusinessForInvoiceTemplates(tenantId, businessId);

    const template = await this.prisma.businessInvoiceTemplate.findFirst({
      where: { id, businessId },
      select: { id: true },
    });
    if (!template) {
      throw new NotFoundException('Custom invoice template not found');
    }

    const templateIdAfterDelete =
      business.invoiceTemplate === `CUSTOM:${id}`
        ? BUILT_IN_INVOICE_TEMPLATE_IDS[0]
        : business.invoiceTemplate;
    await this.prisma.$transaction(async (tx) => {
      if (templateIdAfterDelete !== business.invoiceTemplate) {
        await tx.business.update({
          where: { id: businessId },
          data: { invoiceTemplate: templateIdAfterDelete },
        });
      }
      await tx.businessInvoiceTemplate.delete({ where: { id } });
    });

    return { templateId: templateIdAfterDelete };
  }

  async updateInvoiceTemplate(
    tenantId: string,
    businessId: string,
    templateId: string,
  ) {
    const customTemplateId = getCustomTemplateRecordId(templateId);
    if (!isBuiltInInvoiceTemplateId(templateId) && !customTemplateId) {
      throw new BadRequestException('Unsupported invoice template');
    }

    await this.findBusinessForInvoiceTemplates(tenantId, businessId);
    if (customTemplateId) {
      const customTemplate = await this.prisma.businessInvoiceTemplate.findFirst({
        where: { id: customTemplateId, businessId },
        select: { id: true },
      });
      if (!customTemplate) {
        throw new BadRequestException('Import a custom invoice template before selecting it');
      }
    }

    const updated = await this.prisma.business.update({
      where: { id: businessId },
      data: { invoiceTemplate: templateId },
      select: { invoiceTemplate: true },
    });
    return { templateId: updated.invoiceTemplate };
  }

  private async findBusinessForInvoiceTemplates(tenantId: string, businessId: string) {
    const business = await this.prisma.business.findFirst({
      where: { id: businessId, tenantId },
      select: { id: true, invoiceTemplate: true },
    });
    if (!business) {
      throw new NotFoundException('Business entity not found');
    }
    return business;
  }

  async findBranches(tenantId: string, businessId: string) {
    await this.findOne(tenantId, businessId);
    return this.prisma.branch.findMany({
      where: { businessId, isActive: true },
      include: {
        _count: {
          select: {
            salesInvoices: true,
            purchaseInvoices: true,
          },
        },
      },
      orderBy: { isHeadOffice: 'desc' },
    });
  }

  async createBranch(tenantId: string, businessId: string, dto: CreateBranchDto) {
    await this.findOne(tenantId, businessId);

    const existingCode = await this.prisma.branch.findUnique({
      where: {
        businessId_code: {
          businessId,
          code: dto.code.toUpperCase().trim(),
        },
      },
    });

    if (existingCode) {
      throw new ConflictException(`Branch code "${dto.code}" already exists in this business`);
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.isHeadOffice) {
        await tx.branch.updateMany({
          where: { businessId, isHeadOffice: true },
          data: { isHeadOffice: false },
        });
      }
      const branch = await tx.branch.create({
        data: {
          businessId,
          name: dto.name,
          code: dto.code.toUpperCase().trim(),
          isHeadOffice: dto.isHeadOffice || false,
          gstin: dto.gstin,
          phone: dto.phone,
          addressLine1: dto.addressLine1,
          city: dto.city,
          state: dto.state,
          stateCode: dto.stateCode,
          pincode: dto.pincode,
        },
      });

      return branch;
    });
  }

  async updateBranch(
    tenantId: string,
    businessId: string,
    branchId: string,
    dto: UpdateBranchDto
  ) {
    await this.findOne(tenantId, businessId);
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, businessId, isActive: true },
    });
    if (!branch) {
      throw new NotFoundException('Branch not found');
    }

    const code = dto.code?.trim().toUpperCase();
    if (code && code !== branch.code) {
      const existingCode = await this.prisma.branch.findUnique({
        where: { businessId_code: { businessId, code } },
      });
      if (existingCode) {
        throw new ConflictException(`Branch code "${code}" already exists in this business`);
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.isHeadOffice) {
        await tx.branch.updateMany({
          where: { businessId, isHeadOffice: true, id: { not: branchId } },
          data: { isHeadOffice: false },
        });
      }
      return tx.branch.update({
        where: { id: branchId },
        data: { ...dto, ...(code ? { code } : {}) },
      });
    });
  }

  private validateImage(value: string | null | undefined, label: string) {
    if (!value) return;
    const isDataImage = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
    const isHttpsUrl = /^https:\/\/[^\s]+$/i.test(value);
    if (!isDataImage && !isHttpsUrl) {
      throw new BadRequestException(`${label} must be a PNG, JPEG, or WebP upload, or an HTTPS URL`);
    }
  }
}

function isBuiltInInvoiceTemplateId(
  value: string,
): value is (typeof BUILT_IN_INVOICE_TEMPLATE_IDS)[number] {
  return (BUILT_IN_INVOICE_TEMPLATE_IDS as readonly string[]).includes(value);
}

function getCustomTemplateRecordId(templateId: string): string | null {
  const match = /^CUSTOM:([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.exec(
    templateId,
  );
  return match?.[1] ?? null;
}
