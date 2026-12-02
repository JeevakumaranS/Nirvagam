import { ExpenseIncomeModule } from '@/components/accounting/views/ExpenseIncomeModule';

export default function IncomeManagementPage() {
  return <ExpenseIncomeModule initialKind="INCOME" initialIncomeView="OVERVIEW" />;
}
