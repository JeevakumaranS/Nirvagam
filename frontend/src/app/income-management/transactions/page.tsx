import { ExpenseIncomeModule } from '@/components/accounting/views/ExpenseIncomeModule';

export default function IncomeManagementTransactionsPage() {
  return <ExpenseIncomeModule initialKind="INCOME" initialIncomeView="TRANSACTIONS" />;
}
