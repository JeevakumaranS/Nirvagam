"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { clsx } from "clsx";
import {
  LayoutDashboard,
  Receipt,
  CreditCard,
  ShoppingCart,
  Package,
  Layers,
  Users2,
  BookOpen,
  PieChart,
  ShieldCheck,
  Building2,
  Store,
  SlidersHorizontal,
  ScrollText,
  ArrowLeftRight,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";

type SidebarProps = {
  mobileOpen: boolean;
  onMobileClose: () => void;
  width?: number;
  collapsed?: boolean;
  isResizing?: boolean;
};

export function Sidebar({
  mobileOpen,
  onMobileClose,
  width = 224,
  collapsed = false,
  isResizing = false,
}: SidebarProps) {
  const pathname = usePathname();
  const { tenant, activeBusiness, user } = useAuth();
  const { t } = useI18n();

  const tenantNavGroups = [
    {
      title: t("navGroup_commercial"),
      items: [
        {
          label: t("nav_dashboard"),
          href: "/dashboard",
          icon: LayoutDashboard,
        },
        { label: t("nav_sales"), href: "/sales", icon: Receipt, permission: "sales:access_sales_billing" },
        { label: t("nav_pos"), href: "/pos", icon: ShoppingCart, permission: "pos:access_terminal" },
        { label: t("nav_purchases"), href: "/purchases", icon: Package, permission: "purchases:access_purchases" },
      ],
    },
    {
      title: t("navGroup_operations"),
      items: [
        { label: t("nav_inventory"), href: "/inventory", icon: Layers, permission: "inventory:access_inventory" },
        { label: t("nav_partners"), href: "/partners", icon: Users2, permission: "partners:access_customers_vendors" },
        {
          label: "Accounting",
          href: "/books",
          icon: BookOpen,
          permission: "accounting:access_accounting",
        },
        {
          label: "Income & Expense",
          href: "/expense-income",
          icon: ArrowLeftRight,
          permission: "accounting:access_accounting",
        },
        { label: t("nav_reports"), href: "/reports", icon: PieChart },
      ],
    },
    {
      title: t("navGroup_gst"),
      items: [{ label: t("nav_gst"), href: "/gst", icon: ShieldCheck }],
    },
    {
      title: t("navGroup_organization"),
      items: [
        {
          label: t("nav_business"),
          href: "/settings/business",
          icon: Building2,
          permission: "business_profile:access_business_profile",
        },
        { label: t("nav_users"), href: "/team/users", icon: Users2, permission: "team:access_team_members" },
        { label: t("nav_roles"), href: "/settings/roles", icon: ShieldCheck, permission: "roles_access:access_roles" },
        {
          label: "Accounting Setup",
          href: "/settings/accounting-setup",
          icon: BookOpen,
          permission: "accounting:access_accounting",
        },
        {
          label: t("nav_settings"),
          href: "/settings/customization",
          icon: SlidersHorizontal,
          permission: "settings:access_settings",
        },
      ],
    },
  ];
  const isPlatformAdmin = Boolean(
    user?.platformAdmin ||
    user?.roles?.some(
      (role) => role === "SUPER_ADMIN" || role.startsWith("PLATFORM_"),
    ),
  );
  const isSuperAdmin = Boolean(
    user?.roles?.some(
      (role) => role === "SUPER_ADMIN" || role === "PLATFORM_SUPER_ADMIN",
    ),
  );
  const can = (permission: string) =>
    isSuperAdmin || user?.permissions?.includes(permission) ||
    ((permission === "pos:access_terminal" || permission === "inventory:access_inventory" || permission === "sales:access_sales_billing" || permission === "partners:access_customers_vendors" || permission === "purchases:access_purchases" || permission === "settings:access_settings" || permission === "team:access_team_members" || permission === "business_profile:access_business_profile" || permission === "roles_access:access_roles") && user?.roles?.includes("BUSINESS_OWNER"));
  const platformNavGroups = [
    {
      title: t("navGroup_platform"),
      items: [
        {
          label: t("nav_platformDashboard"),
          href: "/platform/dashboard",
          icon: LayoutDashboard,
          permission: "platform_dashboard:view",
        },
        {
          label: t("nav_businessReg"),
          href: "/platform/business-registration",
          icon: Building2,
          permission: "platform_tenants:view",
        },
        {
          label: t("nav_support"),
          href: "/platform/support",
          icon: Users2,
          permission: "support_requests:view",
        },
        {
          label: t("nav_subscriptions"),
          href: "/platform/subscriptions",
          icon: Receipt,
          permission: "subscriptions:view",
        },
        {
          label: t("nav_finance"),
          href: "/platform/finance",
          icon: CreditCard,
          permission: "payments:view",
        },
        {
          label: t("nav_auditLogs"),
          href: "/platform/audit-logs",
          icon: ScrollText,
          permission: "activity_logs:view",
        },
        ...(isSuperAdmin
          ? [
              {
                label: t("nav_systemRoles"),
                href: "/platform/system-roles",
                icon: ShieldCheck,
                permission: "platform_roles:view",
              },
              {
                label: t("nav_platformAdmins"),
                href: "/platform/administrators",
                icon: Users2,
                permission: "platform_users:manage",
              },
            ]
          : []),
      ],
    },
  ];
  const navGroups = isPlatformAdmin ? platformNavGroups : tenantNavGroups;

  const content = (
    <>
      <div className="h-12 px-3.5 flex items-center gap-2.5 border-b border-border/70 shrink-0">
        <div className="w-7 h-7 rounded-lg bg-accent text-white flex items-center justify-center font-bold text-xs shadow-sm">
          {isPlatformAdmin ? "P" : "N"}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-text-primary truncate tracking-[-0.01em]">
            {isPlatformAdmin
              ? "PLATFORM ADMIN"
              : activeBusiness?.tradeName || tenant?.name || "NIRVAGAM"}
          </p>
          <div className="flex items-center gap-1 text-[11px] text-text-secondary truncate">
            {isPlatformAdmin ? (
              <span className="truncate">SaaS Multi-Tenant Core</span>
            ) : (
              <>
                <Store className="w-3 h-3 shrink-0 stroke-[1.5]" />
                <span className="truncate">
                  {activeBusiness?.branchName || "No branch selected"}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {navGroups.map((group) => (
          <div key={group.title}>
            <div className="px-2 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-text-secondary">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items
                .filter((item: any) => !item.permission || can(item.permission))
                .map((item) => {
                  const Icon = item.icon;
                  const isActive =
                    pathname === item.href ||
                    (item.href === "/expense-income" &&
                      (pathname.startsWith("/expense-management") ||
                        pathname.startsWith("/income-management"))) ||
                    (item.href !== "/dashboard" &&
                      pathname.startsWith(item.href));
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      onClick={onMobileClose}
                      className={clsx(
                        "flex items-center gap-2.5 px-2.5 h-9 rounded-lg text-[13px] transition-all duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)]",
                        isActive
                          ? "bg-accent/12 text-accent font-medium shadow-none"
                          : "text-text-primary hover:bg-black/5 dark:hover:bg-white/5 active:scale-[0.99]",
                      )}
                    >
                      <Icon
                        className={clsx(
                          "w-4 h-4 shrink-0 stroke-[1.5] transition-colors",
                          isActive ? "text-accent" : "text-text-secondary",
                        )}
                      />
                      <span className="truncate tracking-[-0.01em]">
                        {item.label}
                      </span>
                    </Link>
                  );
                })}
            </div>
          </div>
        ))}
      </div>

      <div className={clsx("p-3 border-t border-border/70 bg-surface-secondary/30 shrink-0", collapsed && "hidden")}>
        <div className="flex items-center justify-between text-[0.6875rem] text-text-secondary">
          <span className="font-mono tracking-tight">v1.0.0-PROD</span>
          <span className="flex items-center gap-1.5 text-text-primary font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />
            <span className="text-[0.6875rem] text-text-secondary">Online</span>
          </span>
        </div>
      </div>
    </>
  );

  return (
    <>
      <aside
        style={{ width: collapsed ? 0 : 'var(--sidebar-w, 16rem)' }}
        aria-hidden={collapsed}
        className={clsx(
          "hidden lg:flex sticky top-0 h-dvh flex-col macos-vibrancy shrink-0 select-none overflow-hidden",
          collapsed
            ? "border-r-0 pointer-events-none"
            : "border-r border-border/80",
          isResizing
            ? "transition-none"
            : "transition-[width] duration-200 ease-out",
        )}
      >
        <div style={{ width: 'var(--sidebar-w, 16rem)' }} className="flex h-full flex-col min-w-0">
          {content}
        </div>
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={onMobileClose}
            className="absolute inset-0 bg-black/40"
          />
          <aside className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col macos-vibrancy border-r border-border/80 shadow-2xl select-none">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
