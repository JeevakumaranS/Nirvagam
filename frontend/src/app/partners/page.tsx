"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { DataTablePagination } from "@/components/ui/DataTablePagination";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
  TableEmptyState,
} from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { useAuth } from "@/lib/auth-context";
import {
  UserPlus,
  Building,
  Search,
  RefreshCw,
  Pencil,
  Trash2,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CustomerPartnerFormData,
  CustomerRegistrationDialog,
  SupplierPartnerFormData,
  SupplierRegistrationDialog,
} from "@/components/partners/PartnerRegistrationDialogs";

function getCustomerBillingStateCodes(customer: {
  billingAddresses?: Array<{ stateCode?: string | null; billingStateCode?: string | null }>;
  billingStateCode?: string | null;
}): string {
  const stateCodes =
    customer.billingAddresses
      ?.map((address) => String(address.stateCode || address.billingStateCode || '').trim())
      .filter((stateCode) => stateCode.length > 0) || [];
  const uniqueCodes = [...new Set(stateCodes)];
  if (uniqueCodes.length > 0) {
    return `${uniqueCodes.slice(0, 6).join(', ')}${uniqueCodes.length > 6 ? ', ...' : ''}`;
  }
  return customer.billingStateCode ? String(customer.billingStateCode) : '';
}

export default function PartnersPage() {
  const { t } = useI18n();
  const { user } = useAuth();
  const isPartnersAdmin = Boolean(user?.roles?.some((role) => ["SUPER_ADMIN", "BUSINESS_OWNER", "BUSINESS_ADMIN"].includes(role)));
  const canAccessCustomers = isPartnersAdmin || Boolean(user?.permissions?.includes("partners:customers"));
  const canAccessVendors = isPartnersAdmin || Boolean(user?.permissions?.includes("partners:vendors"));
  const canEditPartners = isPartnersAdmin || Boolean(user?.permissions?.includes("partners:edit"));
  const canDeletePartners = isPartnersAdmin || Boolean(user?.permissions?.includes("partners:delete"));
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlTabParam = searchParams.get("tab") === "suppliers" ? "suppliers" : "customers";
  const [activeTab, setActiveTab] = useState<string>(urlTabParam);
  const [customers, setCustomers] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 500);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [customerMeta, setCustomerMeta] = useState({ total: 0, totalPages: 1 });
  const [supplierMeta, setSupplierMeta] = useState({ total: 0, totalPages: 1 });
  const [tabCounts, setTabCounts] = useState<{ customers?: number; suppliers?: number }>({});
  const abortRef = useRef<AbortController | null>(null);
  const countsAbortRef = useRef<AbortController | null>(null);

  // Modals
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(
    null,
  );
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(
    null,
  );
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [selectedSupplier, setSelectedSupplier] = useState<any | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { toast } = useToast();

  const loadData = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      setLoading(true);
      const q = debouncedSearch.trim() || undefined;
      if (activeTab === "customers") {
        const custRes = await apiFetch("/customers", {
          params: { search: q, page, limit: pageSize },
          signal: controller.signal,
        });
        setCustomers(custRes?.data || []);
        setCustomerMeta({
          total: custRes?.meta?.total ?? (custRes?.data?.length || 0),
          totalPages: custRes?.meta?.totalPages ?? 1,
        });
      } else {
        const suppRes = await apiFetch("/suppliers", {
          params: { search: q, page, limit: pageSize },
          signal: controller.signal,
        });
        setSuppliers(suppRes?.data || []);
        setSupplierMeta({
          total: suppRes?.meta?.total ?? (suppRes?.data?.length || 0),
          totalPages: suppRes?.meta?.totalPages ?? 1,
        });
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      toast({ type: "error", title: "Error", message: err.message });
    } finally {
      setLoading(false);
    }
  }, [activeTab, debouncedSearch, page, pageSize, toast]);

  useEffect(() => {
    void loadData();
    return () => abortRef.current?.abort();
  }, [loadData]);

  useEffect(() => {
    setActiveTab((prev) => (prev === urlTabParam ? prev : urlTabParam));
  }, [urlTabParam]);

  const hasUser = Boolean(user);
  const loadCounts = useCallback(async () => {
    if (!hasUser) return;
    countsAbortRef.current?.abort();
    const controller = new AbortController();
    countsAbortRef.current = controller;

    const [custCount, suppCount] = await Promise.all([
      canAccessCustomers
        ? apiFetch("/customers", {
            params: { page: 1, limit: 1 },
            signal: controller.signal,
          })
            .then((res) =>
              typeof res?.meta?.total === "number" ? res.meta.total : undefined,
            )
            .catch((err) => {
              if (err?.name === "AbortError") throw err;
              return undefined;
            })
        : Promise.resolve(undefined),
      canAccessVendors
        ? apiFetch("/suppliers", {
            params: { page: 1, limit: 1 },
            signal: controller.signal,
          })
            .then((res) =>
              typeof res?.meta?.total === "number" ? res.meta.total : undefined,
            )
            .catch((err) => {
              if (err?.name === "AbortError") throw err;
              return undefined;
            })
        : Promise.resolve(undefined),
    ]).catch((err) => {
      if (err?.name === "AbortError") return [undefined, undefined] as const;
      return [undefined, undefined] as const;
    });

    if (controller.signal.aborted) return;
    setTabCounts({ customers: custCount, suppliers: suppCount });
  }, [hasUser, canAccessCustomers, canAccessVendors]);

  useEffect(() => {
    void loadCounts();
    return () => countsAbortRef.current?.abort();
  }, [loadCounts]);

  const refreshAll = useCallback(() => {
    void loadData();
    void loadCounts();
  }, [loadData, loadCounts]);

  useAutoRefresh(refreshAll);

  const openNewCustomerForm = () => {
    setEditingCustomerId(null);
    setSelectedCustomer(null);
    setCustomerModalOpen(true);
  };

  const openCustomerEditForm = (customer: any) => {
    setEditingCustomerId(customer.id);
    setSelectedCustomer(customer);
    setCustomerModalOpen(true);
  };

  const openNewSupplierForm = () => {
    setEditingSupplierId(null);
    setSelectedSupplier(null);
    setSupplierModalOpen(true);
  };

  const openSupplierEditForm = (supplier: any) => {
    setEditingSupplierId(supplier.id);
    setSelectedSupplier(supplier);
    setSupplierModalOpen(true);
  };

  const handleCreateCustomer = async (form: CustomerPartnerFormData) => {
    try {
      setSubmitting(true);
      await apiFetch(
        editingCustomerId ? `/customers/${editingCustomerId}` : "/customers",
        {
          method: editingCustomerId ? "PATCH" : "POST",
          body: JSON.stringify({
            name: form.name,
            gstin: form.gstin || (editingCustomerId ? null : undefined),
            billingStreet: form.billingAddresses[0]?.address || "",
            billingCity: form.billingAddresses[0]?.city || "",
            billingState: form.billingAddresses[0]?.state || "",
            billingStateCode: form.billingAddresses[0]?.stateCode || "",
            billingPincode: form.billingAddresses[0]?.pincode || "",
            billingAddresses: form.billingAddresses.map(
              ({ address, state, stateCode, city, pincode }) => ({
                address,
                state,
                stateCode,
                city,
                pincode,
              }),
            ),
            phone: form.phone,
            creditLimit: Number(form.creditLimit || 0),
            openingBalance: Number(form.openingBalance || 0),
            openingBalanceType: form.openingBalanceType,
            openingBalanceDate: form.openingBalanceDate,
          }),
        },
      );
      toast({
        type: "success",
        title: editingCustomerId ? "Customer Updated" : "Customer Registered",
        message: editingCustomerId
          ? `${form.name} updated.`
          : `${form.name} added.`,
      });
      setCustomerModalOpen(false);
      setEditingCustomerId(null);
      setSelectedCustomer(null);
      refreshAll();
    } catch (err: any) {
      toast({
        type: "error",
        title: editingCustomerId
          ? "Failed to update customer"
          : "Failed to add customer",
        message: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateSupplier = async (form: SupplierPartnerFormData) => {
    try {
      setSubmitting(true);
      await apiFetch(
        editingSupplierId ? `/suppliers/${editingSupplierId}` : "/suppliers",
        {
          method: editingSupplierId ? "PATCH" : "POST",
          body: JSON.stringify({
            ...form,
            gstin: form.gstin || (editingSupplierId ? null : undefined),
            openingBalance: Number(form.openingBalance || 0),
            openingBalanceType: form.openingBalanceType,
            openingBalanceDate: form.openingBalanceDate,
          }),
        },
      );
      toast({
        type: "success",
        title: editingSupplierId ? "Supplier Updated" : "Supplier Registered",
        message: editingSupplierId
          ? `${form.name} updated.`
          : `${form.name} added.`,
      });
      setSupplierModalOpen(false);
      setEditingSupplierId(null);
      setSelectedSupplier(null);
      refreshAll();
    } catch (err: any) {
      toast({
        type: "error",
        title: editingSupplierId
          ? "Failed to update supplier"
          : "Failed to add supplier",
        message: err.message,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteCustomer = async (customer: any) => {
    if (
      !window.confirm(
        `Delete ${customer.name} from the active customer list? Existing invoices will be kept.`,
      )
    ) {
      return;
    }

    try {
      await apiFetch(`/customers/${customer.id}`, { method: "DELETE" });
      toast({
        type: "success",
        title: "Customer Deleted",
        message: `${customer.name} was removed.`,
      });
      refreshAll();
    } catch (err: any) {
      toast({
        type: "error",
        title: "Failed to delete customer",
        message: err.message,
      });
    }
  };

  const handleDeleteSupplier = async (supplier: any) => {
    if (
      !window.confirm(
        `Delete ${supplier.name} from the active supplier list? Existing invoices will be kept.`,
      )
    ) {
      return;
    }

    try {
      await apiFetch(`/suppliers/${supplier.id}`, { method: "DELETE" });
      toast({
        type: "success",
        title: "Supplier Deleted",
        message: `${supplier.name} was removed.`,
      });
      refreshAll();
    } catch (err: any) {
      toast({
        type: "error",
        title: "Failed to delete supplier",
        message: err.message,
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-text-primary">
            {t("page_partnersTitle")}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={refreshAll}
            icon={<RefreshCw className="w-3.5 h-3.5" />}
          >
            Refresh
          </Button>
          {activeTab === "customers" && canAccessCustomers ? (
            <Button
              size="sm"
              variant="primary"
              onClick={openNewCustomerForm}
              icon={<UserPlus className="w-3.5 h-3.5" />}
            >
              Add Customer
            </Button>
          ) : activeTab === "suppliers" && canAccessVendors ? (
            <Button
              size="sm"
              variant="primary"
              onClick={openNewSupplierForm}
              icon={<Building className="w-3.5 h-3.5" />}
            >
              Add Supplier
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <Tabs
          tabs={[
            {
              id: "customers",
              label: "Customers (Debtors)",
              count: tabCounts.customers,
            },
            {
              id: "suppliers",
              label: "Suppliers (Creditors)",
              count: tabCounts.suppliers,
            },
          ]}
          activeTab={activeTab}
          onChange={(nextTab) => {
            setPage(1);
            setActiveTab(nextTab);
            const next = new URLSearchParams(searchParams.toString());
            next.set("tab", nextTab);
            router.replace(`${pathname}?${next.toString()}`, { scroll: false });
          }}
        />

        <div className="w-64">
          <Input
            placeholder="Search partners..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            prefixIcon={<Search className="w-3.5 h-3.5" />}
          />
        </div>
      </div>

      {loading ? (
        <div className="space-y-2">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      ) : activeTab === "customers" ? (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Customer Name</TableHead>
              <TableHead>GSTIN</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>State Code</TableHead>
              <TableHead className="text-center whitespace-nowrap">
                Outstanding Due
              </TableHead>
              <TableHead className="min-w-[190px] pl-5 pr-3 text-center">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {customers.length === 0 ? (
              <TableEmptyState message="No customers found. Click 'Add Customer' to register a new buyer." />
            ) : (
              customers.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="font-medium text-text-primary">
                    {c.name}
                  </TableCell>
                  <TableCell className="font-mono text-text-secondary">
                    {c.gstin || "Unregistered"}
                  </TableCell>
                  <TableCell className="text-xs font-mono">{c.phone}</TableCell>
                  <TableCell className="text-text-secondary">
                    {getCustomerBillingStateCodes(c) || '-'}
                  </TableCell>
                  <TableCell className="text-center font-mono font-semibold text-accent">
                    ₹ {Number(c.outstandingBalance).toFixed(2)}
                  </TableCell>
                  <TableCell className="min-w-[190px] pl-5 pr-3">
                    <div className="flex items-center justify-center gap-1">
                      {canEditPartners && <Button
                        size="sm"
                        variant="outline"
                        icon={<Pencil className="h-3.5 w-3.5" />}
                        onClick={() => openCustomerEditForm(c)}
                      >
                        Edit
                      </Button>}
                      {canDeletePartners && <Button
                        size="sm"
                        variant="danger"
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        onClick={() => handleDeleteCustomer(c)}
                      >
                        Delete
                      </Button>}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Supplier Name</TableHead>
              <TableHead>Company</TableHead>
              <TableHead>GSTIN</TableHead>
              <TableHead>Contact</TableHead>
              <TableHead>Location</TableHead>
              <TableHead className="text-center">Payable Balance</TableHead>
              <TableHead className="min-w-[190px] pl-5 pr-3 text-center">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {suppliers.length === 0 ? (
              <TableEmptyState
                message={
                  search
                    ? "No suppliers match your search."
                    : "No suppliers yet. Register a supplier."
                }
              />
            ) : (
              suppliers.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium text-text-primary">
                    {s.name}
                  </TableCell>
                  <TableCell className="text-text-secondary">
                    {s.companyName || "-"}
                  </TableCell>
                  <TableCell className="font-mono text-text-secondary">
                    {s.gstin || "Unregistered"}
                  </TableCell>
                  <TableCell className="text-xs font-mono">{s.phone}</TableCell>
                  <TableCell className="text-text-secondary">
                    {[s.city, s.stateCode].filter(Boolean).join(", ") || "-"}
                  </TableCell>
                  <TableCell className="text-center font-mono font-semibold text-red-600 dark:text-red-400">
                    ₹ {Number(s.outstandingBalance).toFixed(2)}
                  </TableCell>
                  <TableCell className="min-w-[190px] pl-5 pr-3">
                    <div className="flex items-center justify-center gap-1">
                      {canEditPartners && <Button
                        size="sm"
                        variant="outline"
                        icon={<Pencil className="h-3.5 w-3.5" />}
                        onClick={() => openSupplierEditForm(s)}
                      >
                        Edit
                      </Button>}
                      {canDeletePartners && <Button
                        size="sm"
                        variant="danger"
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                        onClick={() => handleDeleteSupplier(s)}
                      >
                        Delete
                      </Button>}
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
            </TableBody>
          </Table>
        )}

      <DataTablePagination
        currentPage={page}
        pageSize={pageSize}
        totalRecords={activeTab === "customers" ? customerMeta.total : supplierMeta.total}
        totalPages={activeTab === "customers" ? customerMeta.totalPages : supplierMeta.totalPages}
        onPageChange={setPage}
        onPageSizeChange={(nextSize) => {
          setPage(1);
          setPageSize(nextSize);
        }}
        recordLabel={activeTab === "customers" ? "customers" : "suppliers"}
      />

      <CustomerRegistrationDialog
        isOpen={customerModalOpen}
        onClose={() => {
          setCustomerModalOpen(false);
          setEditingCustomerId(null);
          setSelectedCustomer(null);
        }}
        customer={selectedCustomer}
        submitting={submitting}
        onSubmit={handleCreateCustomer}
      />

      <SupplierRegistrationDialog
        isOpen={supplierModalOpen}
        onClose={() => {
          setSupplierModalOpen(false);
          setEditingSupplierId(null);
          setSelectedSupplier(null);
        }}
        supplier={selectedSupplier}
        submitting={submitting}
        onSubmit={handleCreateSupplier}
      />

    </div>
  );
}
