"use client";

import React from "react";

interface AccountingWorkspaceLayoutProps {
  navigation: React.ReactNode;
  children: React.ReactNode;
}

/** Shared two-pane shell for Accounting workspace screens. */
export function AccountingWorkspaceLayout({ navigation, children }: AccountingWorkspaceLayoutProps) {
  return (
    <div className="flex min-h-full min-w-0 flex-col overflow-hidden rounded-xl border border-border/80 bg-white shadow-sm dark:bg-surface lg:h-full lg:min-h-0 lg:flex-row">
      <aside className="min-h-0 w-full shrink-0 border-b border-border/80 bg-[#FAFAFC] dark:bg-surface-secondary/20 lg:h-full lg:w-60 lg:border-b-0 lg:border-r">
        <div className="flex min-h-0 flex-col lg:h-full">
          {navigation}
        </div>
      </aside>
      <main className="min-h-0 min-w-0 flex-1 overflow-visible bg-white dark:bg-surface lg:h-full lg:overflow-y-auto lg:overflow-x-auto lg:overscroll-contain">
        {children}
      </main>
    </div>
  );
}

