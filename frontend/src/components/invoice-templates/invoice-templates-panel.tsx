'use client';

import React, { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FileText,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import {
  DEFAULT_INVOICE_TEMPLATE,
  InvoiceTemplateFrame,
  InvoiceTemplateId,
  InvoiceTemplateSample,
  INVOICE_TEMPLATE_OPTIONS,
  isInvoiceTemplateId,
} from './invoice-template-renderer';
import {
  CustomInvoiceTemplate,
  useInvoiceTemplate,
} from './use-invoice-template';

type TemplateCard = {
  id: InvoiceTemplateId;
  name: string;
  description: string;
  css?: string;
  custom: boolean;
};

type ImportFormat = 'HTML_CSS' | 'JSON';
type TemplateCategoryFilter = 'all' | 'builtin' | 'custom';

export function InvoiceTemplatesPanel() {
  const { activeBusiness } = useAuth();
  const { toast } = useToast();
  const {
    templateId: persistedTemplateId,
    customTemplates: persistedCustomTemplates,
    loading,
    error,
  } = useInvoiceTemplate();
  const [activeTemplateId, setActiveTemplateId] = useState<InvoiceTemplateId | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<InvoiceTemplateId>(DEFAULT_INVOICE_TEMPLATE);
  const [customTemplates, setCustomTemplates] = useState<CustomInvoiceTemplate[]>([]);
  const [templateSearch, setTemplateSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<TemplateCategoryFilter>('all');

  const [previewTemplate, setPreviewTemplate] = useState<TemplateCard | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importName, setImportName] = useState('');
  const [importDescription, setImportDescription] = useState('');
  const [importContent, setImportContent] = useState('');
  const [importFormat, setImportFormat] = useState<ImportFormat | null>(null);
  const [importPreviewCss, setImportPreviewCss] = useState('');
  const [importError, setImportError] = useState('');
  const [previewingImport, setPreviewingImport] = useState(false);
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<CustomInvoiceTemplate | null>(null);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingMetadata, setSavingMetadata] = useState(false);
  const [deletingTemplate, setDeletingTemplate] = useState<CustomInvoiceTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!loading && !error) {
      setActiveTemplateId(persistedTemplateId);
      setSelectedTemplateId(persistedTemplateId);
      setCustomTemplates(persistedCustomTemplates);
    }
  }, [loading, error, persistedTemplateId, persistedCustomTemplates]);

  const builtInCards: TemplateCard[] = useMemo(
    () =>
      INVOICE_TEMPLATE_OPTIONS.map((template) => ({
        ...template,
        custom: false,
      })),
    [],
  );

  const customCards: TemplateCard[] = useMemo(
    () =>
      customTemplates.map((template) => ({
        id: `CUSTOM:${template.id}` as InvoiceTemplateId,
        name: template.name,
        description: template.description,
        css: template.css,
        custom: true,
      })),
    [customTemplates],
  );

  const allCards = useMemo(
    () => [...builtInCards, ...customCards],
    [builtInCards, customCards],
  );

  const filteredBuiltIn = useMemo(() => {
    if (categoryFilter === 'custom') return [];
    const q = templateSearch.trim().toLowerCase();
    if (!q) return builtInCards;
    return builtInCards.filter(
      (t) => t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q),
    );
  }, [builtInCards, categoryFilter, templateSearch]);

  const filteredCustom = useMemo(() => {
    if (categoryFilter === 'builtin') return [];
    const q = templateSearch.trim().toLowerCase();
    if (!q) return customCards;
    return customCards.filter(
      (t) => t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q),
    );
  }, [customCards, categoryFilter, templateSearch]);

  async function saveTemplate() {
    if (!activeBusiness?.id || !isInvoiceTemplateId(selectedTemplateId)) return;
    setSaving(true);
    try {
      const response = await apiFetch(
        `/businesses/${encodeURIComponent(activeBusiness.id)}/invoice-template`,
        {
          method: 'PUT',
          body: JSON.stringify({ templateId: selectedTemplateId }),
        },
      );
      if (!isInvoiceTemplateId(response?.templateId)) {
        throw new Error('The server returned an invalid invoice template setting.');
      }

      setActiveTemplateId(response.templateId);
      setSelectedTemplateId(response.templateId);
      toast({
        type: 'success',
        title: 'Invoice template saved',
        message: `${allCards.find((item) => item.id === response.templateId)?.name || 'Template'} is now active for this business.`,
      });
    } catch (saveError: any) {
      toast({
        type: 'error',
        title: 'Unable to save invoice template',
        message: saveError?.message || 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function previewImportedFile(file: File) {
    setImportError('');
    setImportPreviewCss('');
    setImportContent('');
    setImportFormat(null);

    if (file.size > 50_000) {
      setImportError('Choose a template file smaller than 50 KB.');
      return;
    }
    const extension = file.name.split('.').pop()?.toLowerCase();
    const format: ImportFormat | null =
      extension === 'json' ? 'JSON' :
      extension === 'html' || extension === 'htm' || extension === 'css' ? 'HTML_CSS' :
      null;
    if (!format) {
      setImportError('Choose an HTML, CSS, or JSON configuration file.');
      return;
    }

    let content: string;
    try {
      content = await file.text();
    } catch (fileError: any) {
      setImportError(fileError?.message || 'Unable to read the selected template file.');
      return;
    }
    setImportContent(content);
    setImportFormat(format);
    if (!importName.trim()) {
      setImportName(file.name.replace(/\.(html?|css|json)$/i, '').replace(/[-_]+/g, ' '));
    }
    if (!activeBusiness?.id) {
      setImportError('Select a business before previewing a template.');
      return;
    }

    setPreviewingImport(true);
    try {
      const response = await apiFetch(
        `/businesses/${encodeURIComponent(activeBusiness.id)}/invoice-template/preview`,
        {
          method: 'POST',
          body: JSON.stringify({ fileFormat: format, content }),
        },
      );
      if (typeof response?.css !== 'string') {
        throw new Error('The server returned an invalid template preview.');
      }
      setImportPreviewCss(response.css);
    } catch (previewError: any) {
      setImportError(previewError?.message || 'Unable to preview this template file.');
    } finally {
      setPreviewingImport(false);
    }
  }

  async function importTemplate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !activeBusiness?.id ||
      !importName.trim() ||
      !importFormat ||
      !importContent ||
      !importPreviewCss
    ) {
      setImportError('Enter a name and description, choose a supported file, and preview it before importing.');
      return;
    }

    setImporting(true);
    try {
      const response = await apiFetch(
        `/businesses/${encodeURIComponent(activeBusiness.id)}/invoice-template/custom`,
        {
          method: 'POST',
          body: JSON.stringify({
            name: importName.trim(),
            description: importDescription.trim(),
            fileFormat: importFormat,
            content: importContent,
          }),
        },
      );
      const imported = response?.customTemplate;
      if (
        typeof imported?.id !== 'string' ||
        typeof imported?.name !== 'string' ||
        typeof imported?.description !== 'string' ||
        typeof imported?.css !== 'string'
      ) {
        throw new Error('The server returned an invalid custom template.');
      }

      const importedId = `CUSTOM:${imported.id}`;
      if (!isInvoiceTemplateId(importedId)) {
        throw new Error('The server returned an invalid custom template ID.');
      }
      setCustomTemplates((previous) => [imported, ...previous]);
      setSelectedTemplateId(importedId);
      closeImport();
      toast({
        type: 'success',
        title: 'Custom template imported',
        message: 'Select Save Changes to make it the active print style.',
      });
    } catch (importErr: any) {
      setImportError(importErr?.message || 'Check the file and try again.');
    } finally {
      setImporting(false);
    }
  }

  function closeImport() {
    setImportOpen(false);
    setImportName('');
    setImportDescription('');
    setImportContent('');
    setImportFormat(null);
    setImportPreviewCss('');
    setImportError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function saveMetadata(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeBusiness?.id || !editingTemplate || !editName.trim()) return;
    setSavingMetadata(true);
    try {
      const updated = await apiFetch(
        `/businesses/${encodeURIComponent(activeBusiness.id)}/invoice-template/custom/${encodeURIComponent(editingTemplate.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: editName.trim(),
            description: editDescription.trim(),
          }),
        },
      );
      setCustomTemplates((previous) =>
        previous.map((template) => (template.id === editingTemplate.id ? { ...template, ...updated } : template)),
      );
      setEditingTemplate(null);
      toast({ type: 'success', title: 'Template details saved' });
    } catch (metadataError: any) {
      toast({
        type: 'error',
        title: 'Unable to update template',
        message: metadataError?.message || 'Please try again.',
      });
    } finally {
      setSavingMetadata(false);
    }
  }

  async function deleteTemplate() {
    if (!activeBusiness?.id || !deletingTemplate) return;
    setDeleting(true);
    try {
      const response = await apiFetch(
        `/businesses/${encodeURIComponent(activeBusiness.id)}/invoice-template/custom/${encodeURIComponent(deletingTemplate.id)}`,
        { method: 'DELETE' },
      );
      if (!isInvoiceTemplateId(response?.templateId)) {
        throw new Error('The server returned an invalid active template setting.');
      }
      const deletedId = `CUSTOM:${deletingTemplate.id}`;
      setCustomTemplates((previous) => previous.filter((template) => template.id !== deletingTemplate.id));
      setActiveTemplateId(response.templateId);
      if (selectedTemplateId === deletedId || activeTemplateId === deletedId) {
        setSelectedTemplateId(response.templateId);
      }
      setDeletingTemplate(null);
      toast({ type: 'success', title: 'Custom template deleted' });
    } catch (deleteError: any) {
      toast({
        type: 'error',
        title: 'Unable to delete template',
        message: deleteError?.message || 'Please try again.',
      });
    } finally {
      setDeleting(false);
    }
  }

  function openMetadataEditor(template: CustomInvoiceTemplate) {
    setEditingTemplate(template);
    setEditName(template.name);
    setEditDescription(template.description);
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 w-full rounded-xl" />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18.5rem),1fr))] gap-4">
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
          <Skeleton className="h-72 rounded-xl" />
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="rounded-xl border border-danger/30 bg-danger/5 p-4 text-sm text-danger">
        Could not load invoice template settings: {error}
      </div>
    );
  }

  const activeTemplateName = allCards.find((template) => template.id === activeTemplateId)?.name || '—';
  const hasUnsavedSelection = Boolean(activeTemplateId && selectedTemplateId !== activeTemplateId);
  const totalFiltered = filteredBuiltIn.length + filteredCustom.length;

  return (
    <div className="min-w-0 space-y-5">
      {/* Compact Summary, Controls & Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3.5 shadow-card">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="text-xs text-text-secondary">Active Template:</span>
            <span className="text-sm font-semibold text-text-primary break-words">
              {activeTemplateName}
            </span>
            <Badge variant={hasUnsavedSelection ? 'warning' : 'success'} size="sm">
              {hasUnsavedSelection ? 'Unsaved selection' : 'Saved'}
            </Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="hidden sm:flex items-center gap-2 mr-1">
              <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-secondary/50 px-2.5 py-1 text-xs">
                <span className="text-text-secondary">Built-in</span>
                <span className="font-semibold tabular-nums text-text-primary">
                  {builtInCards.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5 rounded-lg border border-border bg-surface-secondary/50 px-2.5 py-1 text-xs">
                <span className="text-text-secondary">Custom</span>
                <span className="font-semibold tabular-nums text-text-primary">
                  {customCards.length}
                </span>
              </div>
            </div>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setImportOpen(true)}
              icon={<Plus className="h-3.5 w-3.5" />}
            >
              Import Template
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={saveTemplate}
              loading={saving}
              disabled={saving || !hasUnsavedSelection}
              icon={<Save className="h-3.5 w-3.5" />}
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </div>

        {/* Search & Category Filter */}
        <div className="flex flex-col gap-2.5 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full min-w-0 sm:max-w-xs">
            <Input
              value={templateSearch}
              onChange={(e) => setTemplateSearch(e.target.value)}
              placeholder="Search templates by name..."
              aria-label="Search invoice templates"
              className="!h-auto min-h-[2.25rem] py-1.5 !text-xs"
              prefixIcon={<Search className="h-3.5 w-3.5" />}
              suffixIcon={
                templateSearch ? (
                  <button
                    type="button"
                    onClick={() => setTemplateSearch('')}
                    aria-label="Clear template search"
                    className="rounded p-0.5 text-text-tertiary hover:text-text-primary"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : undefined
              }
            />
          </div>

          <div
            role="group"
            aria-label="Filter templates by type"
            className="inline-flex w-full shrink-0 items-center rounded-lg border border-border bg-surface-secondary/60 p-0.5 sm:w-auto"
          >
            {(
              [
                { id: 'all', label: `All (${allCards.length})` },
                { id: 'builtin', label: `Built-in (${builtInCards.length})` },
                { id: 'custom', label: `Custom (${customCards.length})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={categoryFilter === opt.id}
                onClick={() => setCategoryFilter(opt.id)}
                className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium tabular-nums transition-all sm:flex-initial ${
                  categoryFilter === opt.id
                    ? 'bg-surface text-text-primary shadow-subtle'
                    : 'text-text-secondary hover:text-text-primary'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Empty Search Result */}
      {totalFiltered === 0 && (templateSearch || categoryFilter !== 'all') && (
        <div className="rounded-xl border border-border bg-surface p-8 text-center shadow-card space-y-3">
          <FileText className="mx-auto h-7 w-7 text-text-tertiary" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-text-primary">No matching templates</p>
            <p className="text-xs text-text-secondary">
              {categoryFilter === 'custom' && customCards.length === 0
                ? 'Import an HTML/CSS style or JSON configuration to create a custom template.'
                : 'Try adjusting your search or template type filter.'}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {(templateSearch || categoryFilter !== 'all') && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setTemplateSearch('');
                  setCategoryFilter('all');
                }}
              >
                Reset Filters
              </Button>
            )}
            {categoryFilter === 'custom' && customCards.length === 0 && (
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => setImportOpen(true)}
                icon={<Plus className="h-3.5 w-3.5" />}
              >
                Import Template
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Built-in Templates */}
      {filteredBuiltIn.length > 0 && (
        <section className="min-w-0 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">Built-in Templates</h3>
          </div>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18.5rem),1fr))] gap-4">
            {filteredBuiltIn.map((template) => (
              <TemplateCardView
                key={template.id}
                template={template}
                isActive={activeTemplateId === template.id}
                isSelected={selectedTemplateId === template.id}
                onSelect={() => setSelectedTemplateId(template.id)}
                onPreview={() => setPreviewTemplate(template)}
              />
            ))}
          </div>
        </section>
      )}

      {/* Custom Templates */}
      {categoryFilter !== 'builtin' && (filteredCustom.length > 0 || (categoryFilter === 'all' && !templateSearch)) && (
        <section className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-text-primary">Custom Templates</h3>
              <p className="mt-0.5 text-xs text-text-secondary">
                Imported styles customize the appearance while keeping each document&apos;s existing fields and calculations.
              </p>
            </div>
          </div>
          {filteredCustom.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-surface p-7 text-center space-y-2.5">
              <FileText className="mx-auto h-6 w-6 text-text-tertiary" />
              <div>
                <p className="text-sm font-medium text-text-primary">No custom templates yet</p>
                <p className="mt-0.5 text-xs text-text-secondary">
                  Import an HTML/CSS style or a supported JSON configuration.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setImportOpen(true)}
                icon={<Plus className="h-3.5 w-3.5" />}
              >
                Import Template
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18.5rem),1fr))] gap-4">
              {filteredCustom.map((template) => (
                <TemplateCardView
                  key={template.id}
                  template={template}
                  isActive={activeTemplateId === template.id}
                  isSelected={selectedTemplateId === template.id}
                  onSelect={() => setSelectedTemplateId(template.id)}
                  onPreview={() => setPreviewTemplate(template)}
                  onEdit={() => {
                    const record = customTemplates.find((item) => template.id === `CUSTOM:${item.id}`);
                    if (record) openMetadataEditor(record);
                  }}
                  onDelete={() => {
                    const record = customTemplates.find((item) => template.id === `CUSTOM:${item.id}`);
                    if (record) setDeletingTemplate(record);
                  }}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* Import Custom Template Modal */}
      <Modal
        isOpen={importOpen}
        onClose={closeImport}
        title="Import Custom Template"
        description="Import a safe visual layer for your existing print layouts."
        maxWidth="5xl"
        bodyClassName="bg-surface-secondary/40"
      >
        <form onSubmit={importTemplate} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.85fr)]">
          <div className="min-w-0 space-y-4">
            <Input
              label="Template Name"
              value={importName}
              onChange={(event) => setImportName(event.target.value)}
              maxLength={60}
              required
              className="!h-auto min-h-[2.5rem] py-2 !text-sm"
              placeholder="My invoice style"
            />
            <label className="block space-y-1 text-left">
              <span className="text-sm font-medium text-text-primary select-none">
                Template Description
              </span>
              <textarea
                value={importDescription}
                onChange={(event) => setImportDescription(event.target.value)}
                maxLength={500}
                rows={3}
                className="w-full resize-y rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/35"
                placeholder="Describe this template"
              />
            </label>
            <label className="block space-y-1.5 text-left">
              <span className="text-sm font-medium text-text-primary select-none">
                Upload Template File
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".html,.htm,.css,.json,text/html,text/css,application/json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void previewImportedFile(file);
                }}
                className="block w-full rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-text-primary file:mr-3 file:cursor-pointer file:rounded-md file:border-0 file:bg-accent/12 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-accent hover:file:bg-accent/20"
              />
            </label>
            <p className="text-[11px] leading-relaxed text-text-secondary [text-wrap:pretty]">
              Supported formats: HTML/CSS style files and JSON configuration files, up to 50 KB. JavaScript and external resources are not accepted. Uploaded HTML is never rendered; only its sanitized style rules are used.
            </p>
            <details className="text-xs text-text-secondary">
              <summary className="w-fit cursor-pointer font-medium text-accent">View JSON configuration format</summary>
              <pre className="mt-2 max-h-56 overflow-auto rounded-lg border border-border bg-slate-950 p-3 font-mono text-[11px] text-slate-100 [scrollbar-width:thin]">{`{
  "version": 1,
  "styles": {
    "accent": "#164e63",
    "header": "#0f172a",
    "headerText": "#ffffff",
    "card": "#ecfeff",
    "border": "#a5f3fc"
  },
  "fieldMappings": {
    "documentTitle": "documentTitle",
    "documentNumber": "documentNumber",
    "company": "company",
    "counterparty": "counterparty",
    "items": "items",
    "taxes": "taxes",
    "discounts": "discounts",
    "additionalCharges": "additionalCharges",
    "grandTotal": "grandTotal",
    "paymentDetails": "paymentDetails",
    "signature": "signature",
    "documentSections": "documentSections",
    "conversionHistory": "conversionHistory"
  }
}`}</pre>
            </details>
            {importError && (
              <p role="alert" className="rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger">
                {importError}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2 border-t border-border/70 pt-4">
              <Button type="button" variant="secondary" size="sm" onClick={closeImport}>Cancel</Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={importing}
                disabled={
                  importing ||
                  previewingImport ||
                  !importPreviewCss ||
                  !importName.trim()
                }
                icon={<Upload className="h-3.5 w-3.5" />}
              >
                {importing ? 'Importing...' : 'Import Template'}
              </Button>
            </div>
          </div>
          <div className="min-w-0 space-y-2">
            <h4 className="text-xs font-semibold text-text-primary">Template Preview</h4>
            <div className="max-h-[560px] overflow-auto rounded-xl border border-border bg-surface-secondary/75 p-3 [scrollbar-width:thin]">
              {previewingImport ? (
                <p className="py-12 text-center text-xs text-text-secondary">Validating and preparing preview...</p>
              ) : importPreviewCss ? (
                <div className="overflow-hidden rounded-lg border border-border bg-white shadow-subtle">
                  <InvoiceTemplateFrame
                    templateId="CUSTOM:00000000-0000-4000-8000-000000000000"
                    customCss={importPreviewCss}
                  >
                    <InvoiceTemplateSample compact />
                  </InvoiceTemplateFrame>
                </div>
              ) : (
                <p className="py-12 text-center text-xs text-text-secondary">
                  Choose a supported file to validate and preview its styling.
                </p>
              )}
            </div>
          </div>
        </form>
      </Modal>

      {/* Preview Modal */}
      <Modal
        isOpen={Boolean(previewTemplate)}
        onClose={() => setPreviewTemplate(null)}
        title={previewTemplate ? `${previewTemplate.name} — Sample Invoice` : 'Sample Invoice'}
        maxWidth="5xl"
        bodyClassName="bg-surface-secondary/60 p-4 sm:p-6"
      >
        {previewTemplate && (
          <div className="mx-auto max-h-[78vh] overflow-auto rounded-lg border border-border bg-white shadow-card [scrollbar-width:thin]">
            <InvoiceTemplateFrame
              templateId={previewTemplate.id}
              customCss={previewTemplate.css}
            >
              <InvoiceTemplateSample />
            </InvoiceTemplateFrame>
          </div>
        )}
      </Modal>

      {/* Edit Metadata Modal */}
      <Modal
        isOpen={Boolean(editingTemplate)}
        onClose={() => setEditingTemplate(null)}
        title="Edit Template Details"
        description="Update the name and description of this custom template."
        maxWidth="sm"
      >
        <form onSubmit={saveMetadata} className="space-y-4">
          <Input
            label="Template Name"
            value={editName}
            onChange={(event) => setEditName(event.target.value)}
            maxLength={60}
            required
            className="!h-auto min-h-[2.5rem] py-2 !text-sm"
          />
          <label className="block space-y-1 text-left">
            <span className="text-sm font-medium text-text-primary select-none">
              Template Description
            </span>
            <textarea
              value={editDescription}
              onChange={(event) => setEditDescription(event.target.value)}
              maxLength={500}
              rows={3}
              className="w-full resize-y rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary/80 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/35"
            />
          </label>
          <div className="flex flex-wrap justify-end gap-2 border-t border-border/70 pt-4">
            <Button type="button" variant="secondary" size="sm" onClick={() => setEditingTemplate(null)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={savingMetadata} disabled={savingMetadata || !editName.trim()}>
              {savingMetadata ? 'Saving...' : 'Save Details'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deletingTemplate)}
        onClose={() => setDeletingTemplate(null)}
        title="Delete Custom Template?"
        description="This removes the imported template from this business."
        maxWidth="sm"
      >
        {deletingTemplate && (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary [text-wrap:pretty]">
              Delete <span className="font-semibold text-text-primary">{deletingTemplate.name}</span>?
              {activeTemplateId === `CUSTOM:${deletingTemplate.id}` && ' The active style will switch to Modern Classic.'}
            </p>
            <div className="flex flex-wrap justify-end gap-2 border-t border-border/70 pt-4">
              <Button type="button" variant="secondary" size="sm" onClick={() => setDeletingTemplate(null)}>
                Cancel
              </Button>
              <Button type="button" variant="danger" size="sm" loading={deleting} disabled={deleting} onClick={deleteTemplate}>
                {deleting ? 'Deleting...' : 'Delete Template'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function TemplateCardView({
  template,
  isActive,
  isSelected,
  onSelect,
  onPreview,
  onEdit,
  onDelete,
}: {
  template: TemplateCard;
  isActive: boolean;
  isSelected: boolean;
  onSelect: () => void;
  onPreview: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <article
      className={`flex h-full min-w-0 flex-col overflow-hidden rounded-xl border bg-surface shadow-card transition-all ${
        isSelected ? 'border-accent ring-2 ring-accent/20' : 'border-border hover:border-border/80'
      }`}
    >
      <div className="border-b border-border/70 bg-surface-secondary/75 p-2.5">
        <div className="overflow-hidden rounded-lg border border-border/80 bg-white shadow-subtle">
          <InvoiceTemplateFrame templateId={template.id} customCss={template.css}>
            <InvoiceTemplateSample compact />
          </InvoiceTemplateFrame>
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between gap-3 p-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h4 className="min-w-0 break-words text-sm font-semibold text-text-primary">
              {template.name}
            </h4>
            <div className="flex shrink-0 items-center gap-1.5">
              {template.custom && (
                <Badge variant="neutral" size="sm">
                  Custom
                </Badge>
              )}
              {isActive && (
                <Badge variant="success" size="sm">
                  <CheckCircle2 className="h-3 w-3" />
                  Active
                </Badge>
              )}
            </div>
          </div>
          <p
            title={template.description}
            className="line-clamp-2 break-words text-xs leading-relaxed text-text-secondary [text-wrap:pretty]"
          >
            {template.description}
          </p>
        </div>

        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant={isSelected ? 'primary' : 'secondary'}
              aria-pressed={isSelected}
              onClick={onSelect}
            >
              {isSelected ? 'Selected' : 'Select Template'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onPreview}
              icon={<Eye className="h-3.5 w-3.5" />}
            >
              Preview
            </Button>
          </div>

          {template.custom && (
            <div className="flex items-center justify-end gap-3 border-t border-border/60 pt-2">
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex min-h-[24px] items-center gap-1 text-xs text-text-secondary hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded"
              >
                <Pencil className="h-3 w-3" />
                <span>Edit details</span>
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex min-h-[24px] items-center gap-1 text-xs text-danger hover:text-danger/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-danger rounded"
              >
                <Trash2 className="h-3 w-3" />
                <span>Delete</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
