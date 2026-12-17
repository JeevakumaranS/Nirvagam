import type { Metadata } from 'next';
import { Inter, Montserrat } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/lib/auth-context';
import { BranchProvider } from '@/lib/branch-context';
import { ToastProvider } from '@/components/ui/toast';
import { AppShell } from '@/components/layout/app-shell';

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-inter',
  display: 'swap',
});

const montserrat = Montserrat({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-montserrat',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Nirvagam — Universal Business Billing & Management SaaS',
  description: 'Enterprise GST/Non-GST billing, inventory, and double-entry accounting platform.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-theme="light"
      className={`${inter.variable} ${montserrat.variable}`}
    >
      <body className="antialiased font-sans">
        <AuthProvider>
          <BranchProvider>
            <ToastProvider>
              <AppShell>{children}</AppShell>
            </ToastProvider>
          </BranchProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
