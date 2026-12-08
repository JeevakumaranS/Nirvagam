import { redirect } from 'next/navigation';

export default function InvoiceTemplatesRedirect() {
  redirect('/settings/customization?tab=invoice-templates');
}
