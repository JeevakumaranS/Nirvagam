import { PrismaService } from '../../prisma/prisma.service';
import { BusinessesService } from './businesses.service';
import {
  normalizeInvoiceTemplateContent,
  parseInvoiceTemplateHtml,
} from './invoice-template-css';

describe('BusinessesService profile settings', () => {
  it('reads and saves the invoice template for a tenant-owned business', async () => {
    const prisma: any = {
      business: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce({
            invoiceTemplate: 'MODERN_CLASSIC',
            customInvoiceTemplates: [],
          })
          .mockResolvedValueOnce({ id: 'business-id', invoiceTemplate: 'MODERN_CLASSIC' }),
        update: jest.fn().mockResolvedValue({ invoiceTemplate: 'ELEGANT_BLUE' }),
      },
    };
    const service = new BusinessesService(prisma as PrismaService);

    await expect(service.getInvoiceTemplate('tenant-id', 'business-id')).resolves.toEqual({
      templateId: 'MODERN_CLASSIC',
      customTemplates: [],
    });
    await expect(
      service.updateInvoiceTemplate('tenant-id', 'business-id', 'ELEGANT_BLUE'),
    ).resolves.toEqual({ templateId: 'ELEGANT_BLUE' });

    expect(prisma.business.findFirst).toHaveBeenNthCalledWith(1, {
      where: { id: 'business-id', tenantId: 'tenant-id' },
      include: {
        customInvoiceTemplates: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    expect(prisma.business.update).toHaveBeenCalledWith({
      where: { id: 'business-id' },
      data: { invoiceTemplate: 'ELEGANT_BLUE' },
      select: { invoiceTemplate: true },
    });
  });

  it('loads the active custom template from the owning business', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const customTemplate = {
      id,
      name: 'Custom stationery',
      description: 'Blue business stationery',
      fileFormat: 'JSON',
      css: '.invoice-template-surface { color: #123456; }',
    };
    const prisma: any = {
      business: {
        findFirst: jest.fn().mockResolvedValue({
          invoiceTemplate: `CUSTOM:${id}`,
          customInvoiceTemplates: [customTemplate],
        }),
      },
    };
    const service = new BusinessesService(prisma as PrismaService);

    await expect(service.getInvoiceTemplate('tenant-id', 'business-id')).resolves.toEqual({
      templateId: `CUSTOM:${id}`,
      customTemplates: [customTemplate],
    });
    expect(prisma.business.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'business-id', tenantId: 'tenant-id' } }),
    );
  });

  it('stores a sanitized custom template for a tenant-owned business', async () => {
    const prisma: any = {
      business: { findFirst: jest.fn().mockResolvedValue({ id: 'business-id', invoiceTemplate: 'MODERN_CLASSIC' }) },
      businessInvoiceTemplate: {
        create: jest.fn().mockImplementation(({ data }) => ({
          id: 'template-id',
          name: data.name,
          description: data.description,
          fileFormat: data.fileFormat,
          css: data.css,
        })),
      },
    };
    const service = new BusinessesService(prisma as PrismaService);

    await expect(
      service.importCustomInvoiceTemplate('tenant-id', 'business-id', {
        name: 'My style',
        description: '',
        fileFormat: 'HTML_CSS',
        content: '<html><style>.invoice-template-title { color: #123456; }</style></html>',
      }),
    ).resolves.toEqual({
      customTemplate: {
        id: 'template-id',
        name: 'My style',
        description: '',
        fileFormat: 'HTML_CSS',
        css: '.invoice-template-surface[data-invoice-template^="CUSTOM:"] .invoice-template-title { color: #123456 !important; }',
      },
    });

    expect(prisma.business.findFirst).toHaveBeenCalledWith({
      where: { id: 'business-id', tenantId: 'tenant-id' },
      select: { id: true, invoiceTemplate: true },
    });
    expect(prisma.businessInvoiceTemplate.create).toHaveBeenCalledWith({
      data: {
        businessId: 'business-id',
        name: 'My style',
        description: '',
        fileFormat: 'HTML_CSS',
        css: '.invoice-template-surface[data-invoice-template^="CUSTOM:"] .invoice-template-title { color: #123456 !important; }',
      },
      select: {
        id: true,
        name: true,
        description: true,
        fileFormat: true,
        css: true,
      },
    });
  });

  it('allows selecting an imported custom template for the tenant-owned business', async () => {
    const prisma: any = {
      business: {
        findFirst: jest.fn().mockResolvedValue({ id: 'business-id', invoiceTemplate: 'MODERN_CLASSIC' }),
        update: jest.fn().mockResolvedValue({ invoiceTemplate: 'CUSTOM:00000000-0000-4000-8000-000000000001' }),
      },
      businessInvoiceTemplate: {
        findFirst: jest.fn().mockResolvedValue({ id: '00000000-0000-4000-8000-000000000001' }),
      },
    };
    const service = new BusinessesService(prisma as PrismaService);

    await expect(
      service.updateInvoiceTemplate('tenant-id', 'business-id', 'CUSTOM:00000000-0000-4000-8000-000000000001'),
    ).resolves.toEqual({ templateId: 'CUSTOM:00000000-0000-4000-8000-000000000001' });
    expect(prisma.businessInvoiceTemplate.findFirst).toHaveBeenCalledWith({
      where: { id: '00000000-0000-4000-8000-000000000001', businessId: 'business-id' },
      select: { id: true },
    });
    expect(prisma.business.update).toHaveBeenCalledWith({
      where: { id: 'business-id' },
      data: { invoiceTemplate: 'CUSTOM:00000000-0000-4000-8000-000000000001' },
      select: { invoiceTemplate: true },
    });
  });

  it('updates metadata only for a custom template belonging to the selected business', async () => {
    const prisma: any = {
      business: {
        findFirst: jest.fn().mockResolvedValue({ id: 'business-id', invoiceTemplate: 'MODERN_CLASSIC' }),
      },
      businessInvoiceTemplate: {
        findFirst: jest.fn().mockResolvedValue({ id: '00000000-0000-4000-8000-000000000001' }),
        update: jest.fn().mockResolvedValue({
          id: '00000000-0000-4000-8000-000000000001',
          name: 'Updated name',
          description: 'Updated description',
        }),
      },
    };
    const service = new BusinessesService(prisma as PrismaService);

    await expect(
      service.updateCustomInvoiceTemplateMetadata(
        'tenant-id',
        'business-id',
        '00000000-0000-4000-8000-000000000001',
        { name: 'Updated name', description: 'Updated description' },
      ),
    ).resolves.toMatchObject({ name: 'Updated name', description: 'Updated description' });

    expect(prisma.businessInvoiceTemplate.findFirst).toHaveBeenCalledWith({
      where: { id: '00000000-0000-4000-8000-000000000001', businessId: 'business-id' },
      select: { id: true },
    });
  });

  it('falls back to a built-in template when deleting the active custom template', async () => {
    const transaction = {
      business: { update: jest.fn() },
      businessInvoiceTemplate: { delete: jest.fn() },
    };
    const prisma: any = {
      business: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'business-id',
          invoiceTemplate: 'CUSTOM:00000000-0000-4000-8000-000000000001',
        }),
      },
      businessInvoiceTemplate: {
        findFirst: jest.fn().mockResolvedValue({ id: '00000000-0000-4000-8000-000000000001' }),
      },
      $transaction: jest.fn((callback: (tx: any) => unknown) => callback(transaction)),
    };
    const service = new BusinessesService(prisma as PrismaService);

    await expect(
      service.deleteCustomInvoiceTemplate(
        'tenant-id',
        'business-id',
        '00000000-0000-4000-8000-000000000001',
      ),
    ).resolves.toEqual({ templateId: 'MODERN_CLASSIC' });

    expect(transaction.business.update).toHaveBeenCalledWith({
      where: { id: 'business-id' },
      data: { invoiceTemplate: 'MODERN_CLASSIC' },
    });
    expect(transaction.businessInvoiceTemplate.delete).toHaveBeenCalledWith({
      where: { id: '00000000-0000-4000-8000-000000000001' },
    });
  });

  it('supports safe CSS-only files and rejects unsafe styles', () => {
    expect(parseInvoiceTemplateHtml('.invoice-template-title { color: #123456; }')).toContain(
      '[data-invoice-template^="CUSTOM:"] .invoice-template-title',
    );
    expect(() =>
      parseInvoiceTemplateHtml(
        '<style>.invoice-template-title { background-color: url(https://example.test/x); }</style>',
      ),
    ).toThrow('unsupported or unsafe CSS');
    expect(() =>
      parseInvoiceTemplateHtml('<style>.invoice-template-title { display: none; }</style>'),
    ).toThrow('Unsupported template CSS declaration: display');
  });

  it('validates versioned JSON styles and required document field mappings', () => {
    const config = JSON.stringify({
      version: 1,
      styles: {
        accent: '#164e63',
        header: '#0f172a',
        headerText: '#ffffff',
        card: '#ecfeff',
        border: '#a5f3fc',
      },
      fieldMappings: {
        documentTitle: 'documentTitle',
        documentNumber: 'documentNumber',
        company: 'company',
        counterparty: 'counterparty',
        items: 'items',
        taxes: 'taxes',
        discounts: 'discounts',
        additionalCharges: 'additionalCharges',
        grandTotal: 'grandTotal',
        paymentDetails: 'paymentDetails',
        signature: 'signature',
        documentSections: 'documentSections',
        conversionHistory: 'conversionHistory',
      },
    });

    expect(normalizeInvoiceTemplateContent('JSON', config).css).toContain(
      '--invoice-template-accent: #164e63',
    );
    expect(() =>
      normalizeInvoiceTemplateContent('JSON', JSON.stringify({
        version: 1,
        styles: {
          accent: '#123456',
          header: '#123456',
          headerText: '#ffffff',
          card: '#ffffff',
          border: '#123456',
        },
        fieldMappings: {},
      })),
    ).toThrow('fieldMappings must preserve');
  });

  it('creates a business without creating a default branch', async () => {
    const business = { id: 'business-id' };
    const transaction = {
      business: { create: jest.fn().mockResolvedValue(business) },
      branch: { create: jest.fn() },
    };
    const prisma: any = {
      $transaction: jest.fn((callback: (tx: any) => unknown) => callback(transaction)),
    };
    const service = new BusinessesService(prisma as PrismaService);

    await expect(service.create('tenant-id', {
      legalName: 'Example Business',
      tradeName: 'Example',
      addressLine1: '1 Market Street',
      city: 'Chennai',
      state: 'Tamil Nadu',
      stateCode: '33',
      pincode: '600001',
    })).resolves.toEqual(business);

    expect(transaction.branch.create).not.toHaveBeenCalled();
  });

  it('persists tax settings, logo, and digital signature', async () => {
    const prisma: any = {
      business: {
        findFirst: jest.fn().mockResolvedValue({ id: 'business-id' }),
        update: jest.fn().mockResolvedValue({ id: 'business-id' }),
      },
    };
    const service = new BusinessesService(prisma as PrismaService);
    const changes = {
      taxSettings: { gstRegistered: true, eInvoicingEnabled: false },
      logoUrl: 'data:image/png;base64,aGVsbG8=',
      signatureUrl: 'data:image/png;base64,aGVsbG8=',
    };

    await service.update('tenant-id', 'business-id', changes);

    expect(prisma.business.update).toHaveBeenCalledWith({
      where: { id: 'business-id' },
      data: changes,
    });
  });

  it('updates a branch and clears the previous head-office designation', async () => {
    const transaction = {
      branch: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({ id: 'branch-id' }),
      },
    };
    const prisma: any = {
      business: { findFirst: jest.fn().mockResolvedValue({ id: 'business-id' }) },
      branch: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'branch-id',
          businessId: 'business-id',
          code: 'OLD',
        }),
        findUnique: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn((callback: (tx: any) => unknown) => callback(transaction)),
    };
    const service = new BusinessesService(prisma as PrismaService);

    await service.updateBranch('tenant-id', 'business-id', 'branch-id', {
      code: 'new',
      isHeadOffice: true,
    });

    expect(transaction.branch.updateMany).toHaveBeenCalledWith({
      where: { businessId: 'business-id', isHeadOffice: true, id: { not: 'branch-id' } },
      data: { isHeadOffice: false },
    });
    expect(transaction.branch.update).toHaveBeenCalledWith({
      where: { id: 'branch-id' },
      data: { code: 'NEW', isHeadOffice: true },
    });
  });
});
