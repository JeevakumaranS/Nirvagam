import { ExpenseIncomeModule } from '@/components/accounting/views/ExpenseIncomeModule';

export default function IncomeManagementRecurringPage() {
  return <ExpenseIncomeModule initialKind="INCOME" initialIncomeView="RECURRING" />;
}
