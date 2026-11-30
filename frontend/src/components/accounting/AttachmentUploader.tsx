'use client';

import React, { useRef } from 'react';
import { AttachmentItem } from '@/services/accounting/types';
import { Paperclip, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface AttachmentUploaderProps {
  attachments: AttachmentItem[];
  onChange: (items: AttachmentItem[]) => void;
  disabled?: boolean;
}

export function AttachmentUploader({ attachments, onChange, disabled }: AttachmentUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: AttachmentItem[] = [];
    for (const file of Array.from(files)) {
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(file);
      });
      added.push({
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        size: file.size,
        dataUrl,
      });
    }
    onChange([...attachments, ...added]);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-text-secondary">Bill / Receipt Attachments</span>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*,.pdf"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          <Upload className="mr-1.5 h-3.5 w-3.5" /> Attach File
        </Button>
      </div>
      {attachments.length > 0 && (
        <div className="space-y-1.5">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="flex items-center justify-between rounded-md border border-border bg-surface-secondary/60 px-2.5 py-1.5 text-xs"
            >
              <div className="flex items-center gap-2 truncate">
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-text-tertiary" />
                <span className="truncate font-medium text-text-primary">{att.name}</span>
                <span className="text-text-tertiary">({Math.round(att.size / 1024)} KB)</span>
              </div>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => onChange(attachments.filter((a) => a.id !== att.id))}
                  className="text-rose-500 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
