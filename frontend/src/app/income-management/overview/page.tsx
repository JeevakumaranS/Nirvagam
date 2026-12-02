import { ExpenseIncomeModule } from '@/components/accounting/views/ExpenseIncomeModule';

export default function IncomeManagementOverviewPage() {
  return <ExpenseIncomeModule initialKind="INCOME" initialIncomeView="OVERVIEW" />;
}
