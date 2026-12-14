"use client";

import React, { useState, useEffect } from "react";
import { apiFetch } from "@/lib/api";
import { useAutoRefresh } from "@/hooks/useAutoRefresh";
import { useI18n } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs } from "@/components/ui/tabs";
import { Modal } from "@/components/ui/modal";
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
  Plus,
  X,
  MapPin,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { INDIAN_STATES } from "@/lib/indian-states";
import { validateGstin, validatePincodeForState } from "@/lib/indian-validation";

const EMPTY_CUSTOMER_FORM = {
  name: "",
  companyName: "",
  phone: "",
  email: "",
  gstin: "",
  billingStreet: "",
  billingState: "",
  billingStateCode: "",
  billingPincode: "",
  creditLimit: "0",
  openingBalance: "0",
};

const EMPTY_SUPPLIER_FORM = {
  name: "",
  companyName: "",
  phone: "",
  email: "",
  gstin: "",
  addressStreet: "",
  city: "",
  state: "",
  stateCode: "",
  pincode: "",
  openingBalance: "0",
};

function getPartnerValidationError(
  phone: string,
  gstin: string,
  stateCode?: string,
  pincode?: string,
  city?: string,
) {
  if (!/^\d{10}$/.test(phone)) {
    return "Phone number must contain exactly 10 digits.";
  }
  const gstinErr = validateGstin(gstin, stateCode, "GSTIN");
  if (gstinErr) return gstinErr;
  const pinErr = validatePincodeForState(pincode, stateCode, city, "Pincode");
  if (pinErr) return pinErr;
  return null;
}

function getStateByCode(code: string) {
  return INDIAN_STATES.find((state) => state.code === code.trim().padStart(2, "0"));
}

function getStateByInput(value: string) {
  const query = value.trim().toLowerCase();
  return INDIAN_STATES.find(
    (state) => state.code === query.padStart(2, "0") || state.name.toLowerCase() === query,
  );
}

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
  const [activeTab, setActiveTab] = useState("customers");
  const [customers, setCustomers] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  // Modals
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | null>(
    null,
  );
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);

  // Forms
  const [custForm, setCustForm] = useState({ ...EMPTY_CUSTOMER_FORM });
  const [suppForm, setSuppForm] = useState({ ...EMPTY_SUPPLIER_FORM });
  const [billingAddresses, setBillingAddresses] = useState([
    { address: "", state: "", stateCode: "" },
  ]);
  const [openStateDropdownIndex, setOpenStateDropdownIndex] = useState<
    number | null
  >(null);

  const { toast } = useToast();

  const loadData = async () => {
    try {
      setLoading(true);
      const [custRes, suppRes] = await Promise.all([
        apiFetch("/customers", { params: { search } }),
        apiFetch("/suppliers", { params: { search } }),
      ]);
      setCustomers(custRes?.data || []);
      setSuppliers(suppRes?.data || []);
    } catch (err: any) {
      toast({ type: "error", title: "Error", message: err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [search]);

  useAutoRefresh(loadData);

  const openNewCustomerForm = () => {
    setEditingCustomerId(null);
    setCustForm({ ...EMPTY_CUSTOMER_FORM });
    setBillingAddresses([{ address: "", state: "", stateCode: "" }]);
    setCustomerModalOpen(true);
  };

  const openCustomerEditForm = (customer: any) => {
    setEditingCustomerId(customer.id);
    setCustForm({
      name: customer.name || "",
      companyName: customer.companyName || "",
      phone: String(customer.phone || "")
        .replace(/\D/g, "")
        .slice(-10),
      email: customer.email || "",
      gstin: customer.gstin || "",
      billingStreet: customer.billingStreet || "",
      billingState: customer.billingState || "",
      billingStateCode: customer.billingStateCode || "",
      billingPincode: customer.billingPincode || "",
      creditLimit: String(customer.creditLimit ?? 0),
      openingBalance: String(customer.openingBalance ?? 0),
    });
    const savedAddresses = Array.isArray(customer.billingAddresses)
      ? customer.billingAddresses
      : [];
    setBillingAddresses(
      savedAddresses.length > 0
        ? savedAddresses.map((item: any) => ({
            address: item.address || item.billingStreet || "",
            state: item.state || item.billingState || "",
            stateCode: item.stateCode || item.billingStateCode || "",
          }))
        : [
            {
              address: customer.billingStreet || "",
              state: customer.billingState || "",
              stateCode: customer.billingStateCode || "",
            },
          ],
    );
    setCustomerModalOpen(true);
  };

  const openNewSupplierForm = () => {
    setEditingSupplierId(null);
    setSuppForm({ ...EMPTY_SUPPLIER_FORM });
    setSupplierModalOpen(true);
  };

  const openSupplierEditForm = (supplier: any) => {
    setEditingSupplierId(supplier.id);
    const gstinStateCode = /^\d{2}/.test(String(supplier.gstin || ""))
      ? String(supplier.gstin).slice(0, 2)
      : "";
    const stateCode = gstinStateCode || supplier.stateCode || "";
    const stateFromCode = getStateByCode(stateCode);
    setSuppForm({
      name: supplier.name || "",
      companyName: supplier.companyName || "",
      phone: String(supplier.phone || "")
        .replace(/\D/g, "")
        .slice(-10),
      email: supplier.email || "",
      gstin: supplier.gstin || "",
      addressStreet: supplier.addressStreet || "",
      city: supplier.city || "",
      state: stateFromCode?.name || supplier.state || "",
      stateCode,
      pincode: supplier.pincode || "",
      openingBalance: String(supplier.openingBalance ?? 0),
    });
    setSupplierModalOpen(true);
  };

  const handleCreateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!custForm.name.trim() || !custForm.phone) {
      toast({
        type: "warning",
        title: "Missing details",
        message: "Name and Phone number are required.",
      });
      return;
    }
    const validationError = getPartnerValidationError(
      custForm.phone,
      custForm.gstin,
      billingAddresses[0]?.stateCode,
      custForm.billingPincode,
      custForm.billingStreet,
    );
    if (validationError) {
      toast({
        type: "warning",
        title: "Invalid details",
        message: validationError,
      });
      return;
    }
    const incompleteAddress = billingAddresses.find(
      (billingAddress) =>
        !billingAddress.address.trim() || !billingAddress.stateCode,
    );
    if (!billingAddresses.length || incompleteAddress) {
      toast({
        type: "warning",
        title: "Billing address required",
        message: "Address and State are mandatory for every billing address.",
      });
      return;
    }
    if (
      custForm.gstin &&
      billingAddresses[0].stateCode &&
      custForm.gstin.slice(0, 2) !== billingAddresses[0].stateCode
    ) {
      toast({
        type: "warning",
        title: "GSTIN state mismatch",
        message: `GSTIN state code (${custForm.gstin.slice(0, 2)}) must match billing state (${billingAddresses[0].stateCode}).`,
      });
      return;
    }

    try {
      setSubmitting(true);
      await apiFetch(
        editingCustomerId ? `/customers/${editingCustomerId}` : "/customers",
        {
          method: editingCustomerId ? "PATCH" : "POST",
          body: JSON.stringify({
            ...custForm,
            name: custForm.name.trim(),
            gstin: custForm.gstin || (editingCustomerId ? null : undefined),
            billingStreet: billingAddresses[0].address.trim(),
            billingCity: "",
            billingState: billingAddresses[0].state,
            billingStateCode: billingAddresses[0].stateCode,
            billingAddresses,
            creditLimit: Number(custForm.creditLimit || 0),
            openingBalance: Number(custForm.openingBalance || 0),
          }),
        },
      );
      toast({
        type: "success",
        title: editingCustomerId ? "Customer Updated" : "Customer Registered",
        message: editingCustomerId
          ? `${custForm.name} updated.`
          : `${custForm.name} added.`,
      });
      setCustomerModalOpen(false);
      setEditingCustomerId(null);
      setCustForm({ ...EMPTY_CUSTOMER_FORM });
      setBillingAddresses([{ address: "", state: "", stateCode: "" }]);
      loadData();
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

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !suppForm.name.trim() ||
      !suppForm.companyName.trim() ||
      !suppForm.phone ||
      !suppForm.state.trim() ||
      !/^\d{2}$/.test(suppForm.stateCode.trim())
    ) {
      toast({
        type: "warning",
        title: "Missing details",
        message: "Supplier name, company name, state, and state code are required.",
      });
      return;
    }
    const validationError = getPartnerValidationError(
      suppForm.phone,
      suppForm.gstin,
      suppForm.stateCode,
      suppForm.pincode,
      suppForm.city,
    );
    if (validationError) {
      toast({
        type: "warning",
        title: "Invalid details",
        message: validationError,
      });
      return;
    }
    if (suppForm.gstin && suppForm.gstin.slice(0, 2) !== suppForm.stateCode.trim()) {
      toast({
        type: "warning",
        title: "GSTIN state mismatch",
        message: `GSTIN state code (${suppForm.gstin.slice(0, 2)}) must match the supplier state code (${suppForm.stateCode}).`,
      });
      return;
    }

    try {
      setSubmitting(true);
      await apiFetch(
        editingSupplierId ? `/suppliers/${editingSupplierId}` : "/suppliers",
        {
          method: editingSupplierId ? "PATCH" : "POST",
          body: JSON.stringify({
            ...suppForm,
            name: suppForm.name.trim(),
            companyName: suppForm.companyName.trim(),
            city: suppForm.city.trim(),
            state: suppForm.state.trim(),
            stateCode: suppForm.stateCode.trim(),
            gstin: suppForm.gstin || (editingSupplierId ? null : undefined),
            openingBalance: Number(suppForm.openingBalance || 0),
          }),
        },
      );
      toast({
        type: "success",
        title: editingSupplierId ? "Supplier Updated" : "Supplier Registered",
        message: editingSupplierId
          ? `${suppForm.name} updated.`
          : `${suppForm.name} added.`,
      });
      setSupplierModalOpen(false);
      setEditingSupplierId(null);
      setSuppForm({ ...EMPTY_SUPPLIER_FORM });
      loadData();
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
      loadData();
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
      loadData();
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
          <p className="text-xs text-text-secondary mt-0.5">
            {t("page_partnersSub")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={loadData}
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
              count: customers.length,
            },
            {
              id: "suppliers",
              label: "Suppliers (Creditors)",
              count: suppliers.length,
            },
          ]}
          activeTab={activeTab}
          onChange={setActiveTab}
        />

        <div className="w-64">
          <Input
            placeholder="Search partners..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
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
              <TableEmptyState message="No suppliers found. Click 'Add Supplier' to register a vendor." />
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

      {/* Add Customer Modal */}
      <Modal
        isOpen={customerModalOpen}
        onClose={() => {
          setCustomerModalOpen(false);
          setEditingCustomerId(null);
          setBillingAddresses([{ address: "", state: "", stateCode: "" }]);
        }}
        title={
          editingCustomerId ? "Edit Customer" : "Register Customer (Debtor)"
        }
        description={
          editingCustomerId
            ? "Update customer details."
            : "Creates customer profile with billing address and credit terms."
        }
      >
        <form onSubmit={handleCreateCustomer} className="space-y-3">
          <div>
            <Input
              label="Customer *"
              maxLength={30}
              value={custForm.name}
              onChange={(e) =>
                setCustForm({ ...custForm, name: e.target.value })
              }
              placeholder="e.g. Ramesh Textiles"
              required
            />
            {custForm.name.length > 30 && (
              <p className="mt-1 text-[11px] text-red-600">
                Name exceeds 30 characters.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <Input
                label="Phone Number *"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                pattern="[0-9]{10}"
                value={custForm.phone}
                onChange={(e) =>
                  setCustForm({
                    ...custForm,
                    phone: e.target.value.replace(/\D/g, ""),
                  })
                }
                placeholder="9876543210"
                required
              />
              {custForm.phone.length > 10 && (
                <p className="mt-1 text-[11px] text-red-600">
                  Phone exceeds 10 digits.
                </p>
              )}
            </div>
            <div>
              <Input
                label="GSTIN"
                maxLength={15}
                pattern="[A-Za-z0-9]{15}"
                value={custForm.gstin}
                onChange={(e) =>
                  setCustForm({
                    ...custForm,
                    gstin: e.target.value
                      .toUpperCase()
                      .replace(/[^A-Z0-9]/g, ""),
                  })
                }
                placeholder="33AAAAA0000A1Z5"
              />
              {custForm.gstin.length > 15 && (
                <p className="mt-1 text-[11px] text-red-600">
                  GSTIN exceeds 15 characters.
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                <MapPin className="h-3.5 w-3.5" />
                <span>Billing Address *</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() =>
                  setBillingAddresses((addresses) => [
                    ...addresses,
                    { address: "", state: "", stateCode: "" },
                  ])
                }
                icon={<Plus className="h-3.5 w-3.5" />}
              >
                Add
              </Button>
            </div>

            {billingAddresses.map((billingAddress, index) => (
              <div
                key={index}
                className="rounded-lg border border-border p-2.5 space-y-2"
              >
                {billingAddresses.length > 1 && (
                  <div className="flex justify-end -mb-1">
                    <button
                      type="button"
                      aria-label={`Remove billing address ${index + 1}`}
                      onClick={() =>
                        setBillingAddresses((addresses) =>
                          addresses.filter(
                            (_, itemIndex) => itemIndex !== index,
                          ),
                        )
                      }
                      className="flex h-5 w-5 translate-y-5 -translate-x-2 items-center justify-center rounded text-red-600 hover:bg-red-50"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[minmax(0,1fr)_220px]">
                  <div>
                    <Input
                      label="Address *"
                      maxLength={50}
                      value={billingAddress.address}
                      onChange={(e) =>
                        setBillingAddresses((addresses) =>
                          addresses.map((item, itemIndex) =>
                            itemIndex === index
                              ? { ...item, address: e.target.value }
                              : item,
                          ),
                        )
                      }
                      placeholder="Door / street / area"
                      required
                    />
                    {billingAddress.address.length > 50 && (
                      <p className="mt-1 text-[11px] text-red-600">
                        Address exceeds 50 characters.
                      </p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-text-secondary">
                      State * (GST Code)
                    </label>
                    <div className="flex items-center gap-1">
                      <div className="relative min-w-0 flex-1">
                        <input
                          value={
                            billingAddress.stateCode
                              ? `${billingAddress.state} (${billingAddress.stateCode})`
                              : billingAddress.state
                          }
                          onFocus={(e) => {
                            e.currentTarget.select();
                            setOpenStateDropdownIndex(index);
                          }}
                          onChange={(e) => {
                            setOpenStateDropdownIndex(index);
                            setBillingAddresses((addresses) =>
                              addresses.map((item, itemIndex) =>
                                itemIndex === index
                                  ? {
                                      ...item,
                                      state: e.target.value,
                                      stateCode: "",
                                    }
                                  : item,
                              ),
                            );
                          }}
                          onKeyDown={(e) => {
                            if (e.key !== "Enter") return;
                            const query = billingAddress.state.toLowerCase();
                            if (!query.trim()) {
                              e.preventDefault();
                              return;
                            }
                            const firstMatch = INDIAN_STATES.find(
                              (state) =>
                                state.name.toLowerCase().includes(query) ||
                                state.code.includes(query),
                            );
                            if (!firstMatch) return;
                            e.preventDefault();
                            setBillingAddresses((addresses) =>
                              addresses.map((item, itemIndex) =>
                                itemIndex === index
                                  ? {
                                      ...item,
                                      state: firstMatch.name,
                                      stateCode: firstMatch.code,
                                    }
                                  : item,
                              ),
                            );
                            setOpenStateDropdownIndex(null);
                          }}
                          onBlur={() => setOpenStateDropdownIndex(null)}
                          placeholder="Search state"
                          required
                          className="w-full h-8 px-2.5 text-xs bg-surface text-text-primary rounded-sm border border-border focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/35"
                        />
                        {openStateDropdownIndex === index &&
                          billingAddress.state.trim() && (
                            <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-40 overflow-y-auto rounded-md border border-border bg-surface py-1 shadow-lg">
                              {INDIAN_STATES.filter((state) => {
                                const query =
                                  billingAddress.state.toLowerCase();
                                return (
                                  state.name.toLowerCase().includes(query) ||
                                  state.code.includes(query)
                                );
                              }).map((state, optionIndex) => (
                                <button
                                  key={state.code}
                                  type="button"
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => {
                                    setBillingAddresses((addresses) =>
                                      addresses.map((item, itemIndex) =>
                                        itemIndex === index
                                          ? {
                                              ...item,
                                              state: state.name,
                                              stateCode: state.code,
                                            }
                                          : item,
                                      ),
                                    );
                                    setOpenStateDropdownIndex(null);
                                  }}
                                  className={`block w-full px-2.5 py-1.5 text-left text-xs ${
                                    optionIndex === 0
                                      ? "bg-accent/10 text-accent"
                                      : "text-text-primary hover:bg-surface-secondary"
                                  }`}
                                >
                                  {state.name} ({state.code})
                                </button>
                              ))}
                            </div>
                          )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Input
              label="Credit Limit (₹)"
              type="number"
              step="0.01"
              value={custForm.creditLimit}
              onChange={(e) =>
                setCustForm({ ...custForm, creditLimit: e.target.value })
              }
              onClick={(e) => e.currentTarget.select()}
            />
            <Input
              label="Opening Bal (₹)"
              type="number"
              step="0.01"
              value={custForm.openingBalance}
              onChange={(e) =>
                setCustForm({ ...custForm, openingBalance: e.target.value })
              }
              onClick={(e) => e.currentTarget.select()}
            />
          </div>

          <div className="pt-3 flex justify-end gap-2 border-t border-border">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setCustomerModalOpen(false);
                setEditingCustomerId(null);
                setBillingAddresses([
                  { address: "", state: "", stateCode: "" },
                ]);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              {editingCustomerId ? "Save Changes" : "Save Customer"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Add Supplier Modal */}
      <Modal
        isOpen={supplierModalOpen}
        onClose={() => {
          setSupplierModalOpen(false);
          setEditingSupplierId(null);
        }}
        title={
          editingSupplierId
            ? "Edit Supplier"
            : "Register Vendor / Supplier (Creditor)"
        }
        description={
          editingSupplierId
            ? "Update supplier details."
            : "Creates supplier profile for purchasing and Accounts Payable tracking."
        }
      >
        <form onSubmit={handleCreateSupplier} className="space-y-3">
          <div>
            <Input
              label="Supplier Name *"
              maxLength={50}
              value={suppForm.name}
              onChange={(e) =>
                setSuppForm({ ...suppForm, name: e.target.value })
              }
              placeholder="e.g. Tirupur Cotton Mills"
              required
            />
            {suppForm.name.length === 50 && (
              <p className="mt-1 text-[11px] text-red-600">
                Maximum 50 characters reached.
              </p>
            )}
          </div>

          <Input
            label="Company Name *"
            value={suppForm.companyName}
            onChange={(e) =>
              setSuppForm({ ...suppForm, companyName: e.target.value })
            }
            required
          />

          <div className="grid grid-cols-2 gap-2.5">
            <Input
              label="Phone Number *"
              type="tel"
              inputMode="numeric"
              maxLength={10}
              pattern="[0-9]{10}"
              value={suppForm.phone}
              onChange={(e) =>
                setSuppForm({
                  ...suppForm,
                  phone: e.target.value.replace(/\D/g, "").slice(0, 10),
                })
              }
              placeholder="9789012345"
              required
            />
            <Input
              label="GSTIN"
              maxLength={15}
              pattern="[A-Za-z0-9]{15}"
              value={suppForm.gstin}
              onChange={(e) => {
                const gstin = e.target.value
                  .toUpperCase()
                  .replace(/[^A-Z0-9]/g, "")
                  .slice(0, 15);
                const gstinState = getStateByCode(gstin.slice(0, 2));
                setSuppForm((prev) => ({
                  ...prev,
                  gstin,
                  stateCode: gstinState?.code || prev.stateCode,
                  state: gstinState?.name || prev.state,
                }));
              }}
              placeholder="33AABCS5432G1Z1"
            />
          </div>

          <div>
            <Input
              label="Address"
              maxLength={500}
              value={suppForm.addressStreet}
              onChange={(e) =>
                setSuppForm({ ...suppForm, addressStreet: e.target.value })
              }
              placeholder="Optional"
            />
            {suppForm.addressStreet.length === 500 && (
              <p className="mt-1 text-[11px] text-red-600">
                Maximum 500 characters reached.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <Input
                label="Location"
                maxLength={30}
                value={suppForm.city}
                onChange={(e) =>
                  setSuppForm({ ...suppForm, city: e.target.value })
                }
                placeholder="e.g. Tirupur"
              />
              {suppForm.city.length === 30 && (
                <p className="mt-1 text-[11px] text-red-600">
                  Maximum 30 characters reached.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Input
                label="State *"
                value={suppForm.state}
                onChange={(e) => {
                  const value = e.target.value;
                  const match = getStateByInput(value);
                  setSuppForm((prev) => ({
                    ...prev,
                    state: value,
                    stateCode: match?.code || "",
                  }));
                }}
                placeholder="Tamil Nadu"
                required
              />
              <Input
                label="State Code *"
                value={suppForm.stateCode}
                inputMode="numeric"
                maxLength={2}
                pattern="[0-9]{2}"
                onChange={(e) => {
                  const value = e.target.value.replace(/\D/g, "").slice(0, 2);
                  const match = getStateByCode(value);
                  setSuppForm((prev) => ({
                    ...prev,
                    stateCode: value,
                    state: match?.name || prev.state,
                  }));
                }}
                placeholder="33"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Input
              label="Payable Balance (₹)"
              type="number"
              step="0.01"
              value={suppForm.openingBalance}
              onChange={(e) =>
                setSuppForm({ ...suppForm, openingBalance: e.target.value })
              }
              onClick={(e) => e.currentTarget.select()}
            />
          </div>

          <div className="pt-3 flex justify-end gap-2 border-t border-border">
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setSupplierModalOpen(false);
                setEditingSupplierId(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={submitting}>
              {editingSupplierId ? "Save Changes" : "Save Supplier"}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
