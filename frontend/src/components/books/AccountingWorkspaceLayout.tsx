"use client";

import React from "react";

interface AccountingWorkspaceLayoutProps {
  navigation: React.ReactNode;
  children: React.ReactNode;
}

/** Shared two-pane shell for Accounting workspace screens. */
export function AccountingWorkspaceLayout({ navigation, children }: AccountingWorkspaceLayoutProps) {
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-border/80 bg-white shadow-sm dark:bg-surface lg:flex-row lg:items-start">
      <aside className="w-full shrink-0 border-b border-border/80 bg-[#FAFAFC] dark:bg-surface-secondary/20 lg:sticky lg:top-0 lg:max-h-[calc(100dvh-var(--header-h)-3rem)] lg:w-60 lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <div className="flex min-h-0 flex-col">
          {navigation}
        </div>
      </aside>
      <div className="min-w-0 flex-1 bg-white dark:bg-surface">
        {children}
      </div>
    </div>
  );
}
