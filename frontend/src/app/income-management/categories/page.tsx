import { ExpenseIncomeModule } from '@/components/accounting/views/ExpenseIncomeModule';

export default function IncomeManagementCategoriesPage() {
  return <ExpenseIncomeModule initialKind="INCOME" initialIncomeView="CATEGORIES" />;
}
