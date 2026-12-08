'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  DEFAULT_INVOICE_TEMPLATE,
  InvoiceTemplateId,
  isInvoiceTemplateId,
} from './invoice-template-renderer';

export interface CustomInvoiceTemplate {
  id: string;
  name: string;
  description: string;
  fileFormat: 'HTML_CSS' | 'JSON';
  css: string;
}

export function useInvoiceTemplate(enabled = true) {
  const { activeBusiness, loading: authLoading } = useAuth();
  const [templateId, setTemplateId] = useState<InvoiceTemplateId>(DEFAULT_INVOICE_TEMPLATE);
  const [customTemplate, setCustomTemplate] = useState<CustomInvoiceTemplate | null>(null);
  const [customTemplates, setCustomTemplates] = useState<CustomInvoiceTemplate[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (!enabled) {
      setLoading(false);
      setError('');
      return () => {
        active = false;
      };
    }

    if (authLoading) {
      setLoading(true);
      setError('');
      return () => {
        active = false;
      };
    }

    if (!activeBusiness?.id) {
      setLoading(false);
      setError('No active business is selected.');
      return () => {
        active = false;
      };
    }

    setLoading(true);
    setError('');
    apiFetch(`/businesses/${encodeURIComponent(activeBusiness.id)}/invoice-template`)
      .then((response) => {
        const selected = response?.templateId;
        if (!isInvoiceTemplateId(selected)) {
          throw new Error('The saved invoice template setting is invalid.');
        }
        if (!Array.isArray(response?.customTemplates)) {
          throw new Error('The saved custom invoice templates are invalid.');
        }
        const savedCustomTemplates = response.customTemplates as CustomInvoiceTemplate[];
        if (savedCustomTemplates.some((template) =>
          !template ||
          typeof template.id !== 'string' ||
          !isInvoiceTemplateId(`CUSTOM:${template.id}`) ||
          typeof template.name !== 'string' ||
          typeof template.description !== 'string' ||
          (template.fileFormat !== 'HTML_CSS' && template.fileFormat !== 'JSON') ||
          typeof template.css !== 'string'
        )) {
          throw new Error('The saved custom invoice templates are invalid.');
        }
        const savedCustomTemplate = savedCustomTemplates.find(
          (template) => `CUSTOM:${template.id}` === selected,
        ) || null;
        if (selected.startsWith('CUSTOM:') && !savedCustomTemplate) {
          throw new Error('The selected custom invoice template is not available.');
        }
        if (active) {
          setTemplateId(selected);
          setCustomTemplate(savedCustomTemplate);
          setCustomTemplates(savedCustomTemplates);
        }
      })
      .catch((requestError: any) => {
        if (active) {
          setError(requestError?.message || 'Unable to load the invoice template setting.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [enabled, authLoading, activeBusiness?.id]);

  return { templateId, customTemplate, customTemplates, loading, error };
}
