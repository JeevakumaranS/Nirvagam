import { ExpenseManagementNotice } from '@/components/accounting/ExpenseManagementNotice';

export default function ExpenseManagementReportsPage() {
  return (
    <ExpenseManagementNotice
      title="Expense & income reports"
      message="A dedicated expense and income reporting endpoint is not available yet. Use the existing Reports & Analytics module for reports currently supported by the backend."
      href="/reports"
      linkLabel="Open Reports & Analytics"
    />
  );
}