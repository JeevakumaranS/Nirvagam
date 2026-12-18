import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/tenant-client';

const CUSTOM_SCOPE = '.invoice-template-surface[data-invoice-template^="CUSTOM:"]';

const SELECTORS: Record<string, string> = {
  '.invoice-template-surface': CUSTOM_SCOPE,
  '.invoice-template-title': `${CUSTOM_SCOPE} .invoice-template-title`,
  '.invoice-template-accent-label': `${CUSTOM_SCOPE} .invoice-template-accent-label`,
  '.invoice-template-card': `${CUSTOM_SCOPE} .invoice-template-card`,
  '.invoice-template-table': `${CUSTOM_SCOPE} .invoice-template-table`,
  '.invoice-template-table thead': `${CUSTOM_SCOPE} .invoice-template-table thead`,
  '.invoice-template-table thead tr': `${CUSTOM_SCOPE} .invoice-template-table thead tr`,
  '.invoice-template-table th': `${CUSTOM_SCOPE} .invoice-template-table th`,
  '.invoice-template-total': `${CUSTOM_SCOPE} .invoice-template-total`,
  '.invoice-template-document-page': `${CUSTOM_SCOPE} .invoice-template-document-page`,
};

const ALLOWED_PROPERTIES = new Set([
  '--invoice-template-accent',
  '--invoice-template-header',
  '--invoice-template-header-text',
  '--invoice-template-card',
  '--invoice-template-border',
  'background-color',
  'border',
  'border-bottom',
  'border-color',
  'border-radius',
  'border-top',
  'box-shadow',
  'color',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'letter-spacing',
  'margin',
  'margin-bottom',
  'margin-top',
  'padding',
  'padding-bottom',
  'padding-left',
  'padding-right',
  'padding-top',
  'text-align',
  'text-transform',
]);

const CUSTOM_PROPERTIES = new Set([
  '--invoice-template-accent',
  '--invoice-template-header',
  '--invoice-template-header-text',
  '--invoice-template-card',
  '--invoice-template-border',
]);

const REQUIRED_FIELD_MAPPINGS = [
  'documentTitle',
  'documentNumber',
  'company',
  'counterparty',
  'items',
  'taxes',
  'discounts',
  'additionalCharges',
  'grandTotal',
  'paymentDetails',
  'signature',
  'documentSections',
  'conversionHistory',
] as const;

const REQUIRED_STYLE_KEYS = [
  'accent',
  'header',
  'headerText',
  'card',
  'border',
] as const;

export type InvoiceTemplateFormat = 'HTML_CSS' | 'JSON';

export interface NormalizedInvoiceTemplateContent {
  css: string;
  configuration?: Prisma.InputJsonValue;
}

export function normalizeInvoiceTemplateContent(
  fileFormat: InvoiceTemplateFormat,
  content: string,
): NormalizedInvoiceTemplateContent {
  if (
    typeof content !== 'string' ||
    content.length > 50_000 ||
    Buffer.byteLength(content, 'utf8') > 50_000
  ) {
    throw new BadRequestException('The template file must be smaller than 50 KB.');
  }

  if (fileFormat === 'HTML_CSS') {
    return { css: parseInvoiceTemplateHtml(content) };
  }
  if (fileFormat !== 'JSON') {
    throw new BadRequestException('Unsupported invoice template format.');
  }

  return parseInvoiceTemplateConfiguration(content);
}

export function parseInvoiceTemplateHtml(content: string): string {
  if (
    typeof content !== 'string' ||
    content.length > 50_000 ||
    Buffer.byteLength(content, 'utf8') > 50_000
  ) {
    throw new BadRequestException('The template file must be smaller than 50 KB.');
  }

  if (/<\s*(script|iframe|object|embed|link)\b|on[a-z]+\s*=|(?:src|href)\s*=\s*["']?\s*(?:https?:|\/\/)/i.test(content)) {
    throw new BadRequestException('Scripts, external resources, and event handlers are not supported.');
  }

  const styleBlocks = [...content.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)];
  let rawCss: string;
  if (styleBlocks.length) {
    if (styleBlocks.length !== 1) {
      throw new BadRequestException('The HTML file must contain exactly one style block.');
    }
    rawCss = styleBlocks[0][1];
  } else if (/<[a-z][^>]*>/i.test(content)) {
    throw new BadRequestException('The HTML file must contain exactly one style block.');
  } else {
    rawCss = content;
  }

  return sanitizeInvoiceTemplateCss(rawCss);
}

function parseInvoiceTemplateConfiguration(content: string): NormalizedInvoiceTemplateContent {
  let configuration: unknown;
  try {
    configuration = JSON.parse(content);
  } catch {
    throw new BadRequestException('The JSON template configuration is not valid JSON.');
  }

  if (!isRecord(configuration) || !hasExactKeys(configuration, ['version', 'styles', 'fieldMappings'])) {
    throw new BadRequestException('The JSON template must contain only version, styles, and fieldMappings.');
  }
  if (configuration.version !== 1) {
    throw new BadRequestException('Unsupported JSON template version. Use version 1.');
  }
  if (!isRecord(configuration.styles) || !hasExactKeys(configuration.styles, REQUIRED_STYLE_KEYS)) {
    throw new BadRequestException('The styles object must define accent, header, headerText, card, and border colors.');
  }

  for (const key of REQUIRED_STYLE_KEYS) {
    const color = configuration.styles[key];
    if (typeof color !== 'string' || !/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(color)) {
      throw new BadRequestException(`The "${key}" style must be a 3- or 6-digit hex color.`);
    }
  }

  const fieldMappings = configuration.fieldMappings;
  if (
    !isRecord(fieldMappings) ||
    !hasExactKeys(fieldMappings, REQUIRED_FIELD_MAPPINGS) ||
    REQUIRED_FIELD_MAPPINGS.some((field) => fieldMappings[field] !== field)
  ) {
    throw new BadRequestException(
      'fieldMappings must preserve every supported document field by mapping each field to itself.',
    );
  }

  const styles = configuration.styles;
  const rawCss = `.invoice-template-surface {
    --invoice-template-accent: ${styles.accent};
    --invoice-template-header: ${styles.header};
    --invoice-template-header-text: ${styles.headerText};
    --invoice-template-card: ${styles.card};
    --invoice-template-border: ${styles.border};
  }`;

  return {
    css: sanitizeInvoiceTemplateCss(rawCss),
    configuration: configuration as Prisma.InputJsonValue,
  };
}

function sanitizeInvoiceTemplateCss(rawCss: string): string {
  const cssWithoutComments = rawCss.replace(/\/\*[\s\S]*?\*\//g, '');
  if (cssWithoutComments.includes('/*') || cssWithoutComments.includes('*/')) {
    throw new BadRequestException('The style block contains an unfinished CSS comment.');
  }
  const css = cssWithoutComments.trim();
  if (!css || /@|url\s*\(|expression\s*\(|javascript\s*:|var\s*\(|attr\s*\(|!important|[<>\\]/i.test(css)) {
    throw new BadRequestException('The style block contains unsupported or unsafe CSS.');
  }

  const rulePattern = /([^{}]+)\{([^{}]*)\}/g;
  const rules: string[] = [];
  let match: RegExpExecArray | null;
  let end = 0;

  while ((match = rulePattern.exec(css)) !== null) {
    if (css.slice(end, match.index).trim()) {
      throw new BadRequestException('The style block contains invalid CSS syntax.');
    }

    const selectors = match[1].split(',').map((selector) => selector.trim());
    const scopedSelectors = selectors.map((selector) => {
      const scoped = SELECTORS[selector];
      if (!scoped) {
        throw new BadRequestException(`Unsupported template selector: ${selector}`);
      }
      return scoped;
    });

    const declarations = match[2]
      .split(';')
      .map((declaration) => declaration.trim())
      .filter(Boolean)
      .map((declaration) => {
        const separator = declaration.indexOf(':');
        if (separator < 1) {
          throw new BadRequestException('The style block contains an invalid CSS declaration.');
        }

        const property = declaration.slice(0, separator).trim().toLowerCase();
        const value = declaration.slice(separator + 1).trim();
        if (
          !ALLOWED_PROPERTIES.has(property) ||
          (CUSTOM_PROPERTIES.has(property) && selectors.some((selector) => selector !== '.invoice-template-surface')) ||
          !value ||
          value.length > 160 ||
          !/^[#a-z0-9\s(),.%'"_-]+$/i.test(value)
        ) {
          throw new BadRequestException(`Unsupported template CSS declaration: ${property}`);
        }

        return `${property}: ${value} !important`;
      });

    if (!declarations.length) {
      throw new BadRequestException('Each CSS rule must contain at least one declaration.');
    }

    rules.push(`${scopedSelectors.join(', ')} { ${declarations.join('; ')}; }`);
    end = rulePattern.lastIndex;
  }

  if (!rules.length || css.slice(end).trim()) {
    throw new BadRequestException('The style block contains invalid CSS syntax.');
  }

  return rules.join('\n');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === expected.length && expected.every((key) => actual.includes(key));
}
