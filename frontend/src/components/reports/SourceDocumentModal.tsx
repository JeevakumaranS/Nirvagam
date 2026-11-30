'use client';

import React from 'react';
import { Modal } from '@/components/ui/modal';
import { SourceDocumentDetail } from '@/services/reports/types';

interface SourceDocumentModalProps {
  doc: SourceDocumentDetail | null;
  onClose: () => void;
}

export function SourceDocumentModal({ doc, onClose }: SourceDocumentModalProps) {
  return (
    <Modal isOpen={Boolean(doc)} onClose={onClose} title={doc ? `${doc.title} — ${doc.docNumber}` : 'Document'} maxWidth="lg">
      {doc && (
        <div className="space-y-4 text-xs">
          <div className="flex justify-between text-text-secondary border-b border-border pb-2">
            <span>{doc.subtitle || 'Source Document'}</span>
            <span className="font-mono">{doc.date}</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {doc.rows.map((r, i) => (
              <div key={i} className="p-2.5 rounded-lg bg-surface-secondary/50 border border-border/60">
                <div className="text-[10px] text-text-tertiary">{r.label}</div>
                <div className="font-mono font-semibold text-text-primary mt-0.5">{r.value}</div>
              </div>
            ))}
          </div>

          {doc.items && doc.items.length > 0 && (
            <div className="rounded-lg border border-border overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-surface-secondary text-[10px] uppercase text-text-tertiary">
                  <tr>
                    <th className="text-left px-3 py-2">Item</th>
                    <th className="text-right px-3 py-2">Qty</th>
                    <th className="text-right px-3 py-2">Rate</th>
                    <th className="text-right px-3 py-2">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {doc.items.map((it, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 text-text-primary">{it.name}</td>
                      <td className="px-3 py-2 text-right font-mono">{it.qty}</td>
                      <td className="px-3 py-2 text-right font-mono">{it.rate}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold">{it.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
