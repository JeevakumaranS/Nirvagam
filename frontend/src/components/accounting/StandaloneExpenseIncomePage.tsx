'use client';

import { useEffect, useState } from 'react';
import { AccountingState, accountingService, canPerform } from '@/services/accounting/accounting.service';
import { ExpenseIncomeView } from './views/ExpenseIncomeView';
import { Skeleton } from '@/components/ui/skeleton';

interface StandaloneExpenseIncomePageProps {
  kind: 'EXPENSE' | 'INCOME';
}

export function StandaloneExpenseIncomePage({ kind }: StandaloneExpenseIncomePageProps) {
  const [state, setState] = useState<AccountingState | null>(null);

  const refresh = () => setState(accountingService.getState());

  useEffect(() => {
    refresh();
  }, []);

  if (!state) {
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background p-4 sm:p-6">
      <div className="mx-auto max-w-[1440px] rounded-xl border border-border bg-surface p-4 sm:p-5">
        <ExpenseIncomeView
          kind={kind}
          state={state}
          branchId="ALL"
          actor="ADMIN User"
          canApprove={canPerform('ADMIN', 'APPROVE_EXPENSE')}
          canPost={canPerform('ADMIN', 'POST_VOUCHER')}
          onRefresh={refresh}
        />
      </div>
    </div>
  );
}
