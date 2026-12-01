import Link from 'next/link';

interface ExpenseManagementNoticeProps {
  title: string;
  message: string;
  href: string;
  linkLabel: string;
}

export function ExpenseManagementNotice({
  title,
  message,
  href,
  linkLabel,
}: ExpenseManagementNoticeProps) {
  return (
    <main className="min-h-screen bg-background p-4 sm:p-6">
      <section className="mx-auto max-w-3xl rounded-xl border border-border bg-surface p-5 shadow-subtle">
        <h1 className="text-lg font-semibold text-text-primary">{title}</h1>
        <p className="mt-2 text-sm text-text-secondary">{message}</p>
        <Link
          href={href}
          className="mt-4 inline-flex h-8 items-center rounded-sm border border-border px-3 text-xs font-medium text-text-primary transition-colors hover:bg-surface-secondary"
        >
          {linkLabel}
        </Link>
      </section>
    </main>
  );
}
