'use client';

import React from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { formatINR } from './format';

interface BalanceIndicatorProps {
  totalDebit: number;
  totalCredit: number;
}

export function BalanceIndicator({ totalDebit, totalCredit }: BalanceIndicatorProps) {
  const diff = Math.round(Math.abs(totalDebit - totalCredit) * 100) / 100;
  const isBalanced = diff < 0.01 && totalDebit > 0;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm ${
        isBalanced
          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
          : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
      }`}
    >
      <div className="flex items-center gap-2 font-medium">
        {isBalanced ? (
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
        )}
        <span>
          {isBalanced
            ? 'Balanced — Ready to post'
            : totalDebit === 0 && totalCredit === 0
              ? 'Enter debit and credit amounts'
              : `Out of balance by ${formatINR(diff)}`}
        </span>
      </div>
      <div className="flex items-center gap-6 font-mono text-xs sm:text-sm">
        <span>
          Total Dr: <strong>{formatINR(totalDebit)}</strong>
        </span>
        <span>
          Total Cr: <strong>{formatINR(totalCredit)}</strong>
        </span>
      </div>
    </div>
  );
}
