'use client';

import React, { useMemo, useState } from 'react';
import { BankStatementLine } from '@/services/accounting/types';
import { LedgerEntryRow } from '@/services/accounting/accounting.service';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatINR } from './format';
import { Link2, Unlink, Lock } from 'lucide-react';

interface ReconciliationMatcherProps {
  statements: BankStatementLine[];
  bookEntries: LedgerEntryRow[];
  canReconcile: boolean;
  onMatch: (statementId: string, voucherId: string) => void;
  onUnmatch: (statementId: string) => void;
}

export function ReconciliationMatcher({
  statements,
  bookEntries,
  canReconcile,
  onMatch,
  onUnmatch,
}: ReconciliationMatcherProps) {
  const [selectedStatementId, setSelectedStatementId] = useState<string | null>(null);

  const matchedVoucherIds = new Set(
    statements.filter((s) => s.matchedVoucherId).map((s) => s.matchedVoucherId!),
  );
  const selectedStatement = statements.find((line) => line.id === selectedStatementId);
  const suggestedVoucherIds = useMemo(() => {
    if (!selectedStatement) return new Set<string>();
    const statementAmount = selectedStatement.deposit > 0 ? selectedStatement.deposit : -selectedStatement.withdrawal;
    const statementDate = new Date(selectedStatement.date).getTime();
    const ranked = bookEntries.map((entry) => {
      const entryAmount = entry.debit > 0 ? entry.debit : -entry.credit;
      const days = Math.abs(new Date(entry.date).getTime() - statementDate) / 86400000;
      const amountScore = Math.abs(entryAmount - statementAmount) < 0.005 ? 100 : 0;
      const dateScore = days <= 3 ? 20 : days <= 7 ? 10 : 0;
      const text = `${entry.voucherNumber} ${entry.narration}`.toLowerCase();
      const referenceScore = selectedStatement.reference && text.includes(selectedStatement.reference.toLowerCase()) ? 25 : 0;
      return { id: entry.voucherId, score: amountScore + dateScore + referenceScore };
    }).filter((entry) => entry.score >= 100).sort((a, b) => b.score - a.score).slice(0, 3);
    return new Set(ranked.map((entry) => entry.id));
  }, [bookEntries, selectedStatement]);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div className="rounded-xl border border-border bg-surface">
        <div className="border-b border-border bg-surface-secondary/60 px-4 py-2.5 text-sm font-semibold text-text-primary">
          Bank Statement Lines ({statements.length})
        </div>
        <div className="divide-y divide-border max-h-[420px] overflow-y-auto">
          {statements.map((line) => {
            const isSelected = selectedStatementId === line.id;
            const amount = line.deposit > 0 ? line.deposit : -line.withdrawal;
            return (
              <div
                key={line.id}
                onClick={() => !line.isCleared && setSelectedStatementId(line.id)}
                className={`flex items-center justify-between gap-2 px-4 py-2.5 text-xs transition ${
                  isSelected
                    ? 'bg-accent/10'
                    : line.isCleared
                      ? 'bg-emerald-500/5'
                      : 'cursor-pointer hover:bg-surface-secondary/40'
                }`}
              >
                <div className="space-y-0.5">
                  <div className="font-medium text-text-primary">{line.description}</div>
                  <div className="text-text-tertiary">
                    {line.date} • Ref: {line.reference}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`font-mono font-semibold ${
                      amount >= 0 ? 'text-emerald-600' : 'text-rose-500'
                    }`}
                  >
                    {amount >= 0 ? `+${formatINR(amount)}` : formatINR(amount)}
                  </span>
                  {line.isLocked ? (
                    <Badge variant="outline">
                      <Lock className="mr-1 h-3 w-3" /> Locked
                    </Badge>
                  ) : line.isCleared ? (
                    <div className="flex items-center gap-1">
                      <Badge variant="success">Matched</Badge>
                      {canReconcile && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUnmatch(line.id);
                          }}
                          title="Unmatch"
                        >
                          <Unlink className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  ) : (
                    <Badge variant="warning">Unmatched</Badge>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="rounded-xl border border-border bg-surface">
        <div className="border-b border-border bg-surface-secondary/60 px-4 py-2.5 text-sm font-semibold text-text-primary">
          Book Entries {selectedStatementId ? '— Click Match on a row' : ''}
        </div>
        <div className="divide-y divide-border max-h-[420px] overflow-y-auto">
          {bookEntries.map((entry) => {
            const isMatched = matchedVoucherIds.has(entry.voucherId);
            const net = entry.debit > 0 ? entry.debit : -entry.credit;
            return (
              <div
                key={entry.id}
                className={`flex items-center justify-between gap-2 px-4 py-2.5 text-xs ${
                  isMatched ? 'bg-emerald-500/5' : ''
                }`}
              >
                <div className="space-y-0.5">
                  <div className="font-medium text-text-primary">
                    {entry.voucherNumber} — {entry.narration}
                  </div>
                  <div className="text-text-tertiary">{entry.date}</div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-text-primary">
                    {net >= 0 ? `+${formatINR(net)}` : formatINR(net)}
                  </span>
                  {isMatched ? (
                    <Badge variant="success">Cleared</Badge>
                  ) : (
                    selectedStatementId &&
                    canReconcile && (
                      <>
                      {suggestedVoucherIds.has(entry.voucherId) && <Badge variant="outline">Suggested</Badge>}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          onMatch(selectedStatementId, entry.voucherId);
                          setSelectedStatementId(null);
                        }}
                      >
                        <Link2 className="mr-1 h-3.5 w-3.5" /> Match
                      </Button>
                      </>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
