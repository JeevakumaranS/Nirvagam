'use client';

import React, { FormEvent, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Eye, FileText, Pencil, Plus, Save, Trash2, Upload } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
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

  const builtInCards: TemplateCard[] = INVOICE_TEMPLATE_OPTIONS.map((template) => ({
    ...template,
    custom: false,
  }));
  const customCards: TemplateCard[] = customTemplates.map((template) => ({
    id: `CUSTOM:${template.id}` as InvoiceTemplateId,
    name: template.name,
    description: template.description,
    css: template.css,
    custom: true,
  }));
  const allCards = [...builtInCards, ...customCards];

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
    } catch (importError: any) {
      setImportError(importError?.message || 'Check the file and try again.');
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
        previous.map((template) => template.id === editingTemplate.id ? { ...template, ...updated } : template),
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
      <div className="rounded-xl border border-border bg-surface p-8 text-center text-sm text-text-secondary">
        Loading invoice templates for this business...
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3">
        <div className="text-sm text-text-primary">
          Active Template: <span className="font-semibold">{activeTemplateName}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-text-secondary">
            {selectedTemplateId === activeTemplateId ? 'Your selection is saved.' : 'You have an unsaved selection.'}
          </span>
          <Button
            type="button"
            variant="primary"
            onClick={saveTemplate}
            disabled={saving || !activeTemplateId || selectedTemplateId === activeTemplateId}
            icon={<Save className="h-4 w-4" />}
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-text-primary">Built-in Templates</h3>
            <p className="mt-1 text-xs text-text-secondary">
              Choose a print style for non-POS sales and purchase documents. POS receipts and thermal printing remain unchanged.
            </p>
          </div>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {builtInCards.map((template) => (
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

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-text-primary">Custom Templates</h3>
            <p className="mt-1 text-xs text-text-secondary">
              Imported styles customize the appearance while keeping each document&apos;s existing fields and calculations.
            </p>
          </div>
          <Button
            type="button"
            variant="primary"
            onClick={() => setImportOpen(true)}
            icon={<Plus className="h-4 w-4" />}
          >
            Import Template
          </Button>
        </div>
        {customCards.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface p-8 text-center">
            <FileText className="mx-auto h-7 w-7 text-text-tertiary" />
            <p className="mt-2 text-sm font-medium text-text-primary">No custom templates yet</p>
            <p className="mt-1 text-xs text-text-secondary">Import an HTML/CSS style or a supported JSON configuration.</p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {customCards.map((template) => (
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

      <Modal
        isOpen={importOpen}
        onClose={closeImport}
        title="Import Custom Template"
        description="Import a safe visual layer for your existing print layouts."
        maxWidth="5xl"
        bodyClassName="bg-slate-50"
      >
        <form onSubmit={importTemplate} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
          <div className="space-y-4">
            <label className="block space-y-1 text-xs font-medium text-text-secondary">
              Template Name
              <input
                value={importName}
                onChange={(event) => setImportName(event.target.value)}
                maxLength={60}
                required
                className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-text-primary"
                placeholder="My invoice style"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-text-secondary">
              Template Description
              <textarea
                value={importDescription}
                onChange={(event) => setImportDescription(event.target.value)}
                maxLength={500}
                rows={3}
                className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-text-primary"
                placeholder="Describe this template"
              />
            </label>
            <label className="block space-y-1 text-xs font-medium text-text-secondary">
              Upload Template File
              <input
                ref={fileInputRef}
                type="file"
                accept=".html,.htm,.css,.json,text/html,text/css,application/json"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void previewImportedFile(file);
                }}
                className="block w-full text-sm text-text-primary file:mr-3 file:rounded-md file:border-0 file:bg-accent/10 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-accent"
              />
            </label>
            <p className="text-[11px] leading-relaxed text-text-secondary">
              Supported formats: HTML/CSS style files and JSON configuration files, up to 50 KB. JavaScript and external resources are not accepted. Uploaded HTML is never rendered; only its sanitized style rules are used.
            </p>
            <details className="text-xs text-text-secondary">
              <summary className="w-fit cursor-pointer font-medium text-accent">View JSON configuration format</summary>
              <pre className="mt-2 max-h-56 overflow-auto rounded-md bg-slate-950 p-3 text-[10px] text-slate-100">{`{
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
            {importError && <p role="alert" className="text-xs text-danger">{importError}</p>}
            <div className="flex justify-end gap-2 border-t border-border/70 pt-4">
              <Button type="button" variant="secondary" onClick={closeImport}>Cancel</Button>
              <Button
                type="submit"
                variant="primary"
                disabled={
                  importing ||
                  previewingImport ||
                  !importPreviewCss ||
                  !importName.trim()
                }
                icon={<Upload className="h-4 w-4" />}
              >
                {importing ? 'Importing...' : 'Import Template'}
              </Button>
            </div>
          </div>
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-text-primary">Template Preview</h4>
            <div className="max-h-[560px] overflow-auto rounded-lg border border-border bg-slate-100 p-3">
              {previewingImport ? (
                <p className="py-12 text-center text-xs text-text-secondary">Validating and preparing preview...</p>
              ) : importPreviewCss ? (
                <InvoiceTemplateFrame
                  templateId="CUSTOM:00000000-0000-4000-8000-000000000000"
                  customCss={importPreviewCss}
                >
                  <InvoiceTemplateSample compact />
                </InvoiceTemplateFrame>
              ) : (
                <p className="py-12 text-center text-xs text-text-secondary">
                  Choose a supported file to validate and preview its styling.
                </p>
              )}
            </div>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(previewTemplate)}
        onClose={() => setPreviewTemplate(null)}
        title={previewTemplate ? `${previewTemplate.name} — Sample Invoice` : 'Sample Invoice'}
        maxWidth="5xl"
        bodyClassName="bg-slate-100/75 p-4 sm:p-6"
      >
        {previewTemplate && (
          <div className="mx-auto max-h-[78vh] overflow-auto">
            <InvoiceTemplateFrame
              templateId={previewTemplate.id}
              customCss={previewTemplate.css}
            >
              <InvoiceTemplateSample />
            </InvoiceTemplateFrame>
          </div>
        )}
      </Modal>

      <Modal
        isOpen={Boolean(editingTemplate)}
        onClose={() => setEditingTemplate(null)}
        title="Edit Template Details"
        description="Update the name and description of this custom template."
      >
        <form onSubmit={saveMetadata} className="space-y-4">
          <label className="block space-y-1 text-xs font-medium text-text-secondary">
            Template Name
            <input
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              maxLength={60}
              required
              className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-text-primary"
            />
          </label>
          <label className="block space-y-1 text-xs font-medium text-text-secondary">
            Template Description
            <textarea
              value={editDescription}
              onChange={(event) => setEditDescription(event.target.value)}
              maxLength={500}
              rows={3}
              className="w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm text-text-primary"
            />
          </label>
          <div className="flex justify-end gap-2 border-t border-border/70 pt-4">
            <Button type="button" variant="secondary" onClick={() => setEditingTemplate(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={savingMetadata || !editName.trim()}>
              {savingMetadata ? 'Saving...' : 'Save Details'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(deletingTemplate)}
        onClose={() => setDeletingTemplate(null)}
        title="Delete Custom Template?"
        description="This removes the imported template from this business."
      >
        {deletingTemplate && (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary">
              Delete <span className="font-semibold text-text-primary">{deletingTemplate.name}</span>?
              {activeTemplateId === `CUSTOM:${deletingTemplate.id}` && ' The active style will switch to Modern Classic.'}
            </p>
            <div className="flex justify-end gap-2 border-t border-border/70 pt-4">
              <Button type="button" variant="secondary" onClick={() => setDeletingTemplate(null)}>Cancel</Button>
              <Button type="button" variant="danger" disabled={deleting} onClick={deleteTemplate}>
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
      className={`overflow-hidden rounded-xl border bg-surface transition-colors ${
        isSelected ? 'border-accent ring-2 ring-accent/20' : 'border-border'
      }`}
    >
      <div className="bg-slate-100 p-3">
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <InvoiceTemplateFrame templateId={template.id} customCss={template.css}>
            <InvoiceTemplateSample compact />
          </InvoiceTemplateFrame>
        </div>
      </div>
      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="font-semibold text-text-primary">{template.name}</h4>
            <p className="mt-1 text-xs leading-relaxed text-text-secondary">{template.description}</p>
          </div>
          {isActive && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success/10 px-2 py-1 text-[10px] font-semibold text-success">
              <CheckCircle2 className="h-3 w-3" />
              Active
            </span>
          )}
        </div>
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
          <div className="flex justify-end gap-3 border-t border-border/60 pt-2">
            <button type="button" onClick={onEdit} className="inline-flex items-center gap-1 text-xs text-text-secondary hover:text-accent">
              <Pencil className="h-3 w-3" />
              Edit details
            </button>
            <button type="button" onClick={onDelete} className="inline-flex items-center gap-1 text-xs text-danger hover:text-danger/80">
              <Trash2 className="h-3 w-3" />
              Delete
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
