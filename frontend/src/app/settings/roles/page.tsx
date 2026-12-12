'use client';

import React, { useState, useEffect, useRef } from 'react';
import { apiFetch } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { Shield, Check, ChevronRight, Plus, Pencil, Trash2, UsersRound } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/components/ui/toast';
import { useI18n } from '@/lib/i18n';

const POS_PERMISSION_ACTIONS = [
  'manage_shift',
  'manage_settings',
  'checkout',
  'hold_bill',
  'customer_create',
  'print_receipt',
  'sales_history',
  'process_return',
];

const ACCOUNTING_PERMISSION_LABELS: Record<string, string> = {
  export_print: 'Export & Print',
  account_create: 'Create Accounts',
  financial_year_create: 'Create Financial Year',
  entry_create: 'Create Entries',
  payables_pay: 'Pay Payables',
  entry_edit: 'Edit Entries',
  entry_delete: 'Delete Entries',
  entry_reverse: 'Reverse Entries',
};
const ACCOUNTING_PERMISSION_ACTIONS = [
  'export_print', 'account_create', 'financial_year_create', 'entry_create',
  'payables_pay', 'entry_edit', 'entry_delete', 'entry_reverse',
];
const INVENTORY_PERMISSION_LABELS: Record<string, string> = {
  product_create: 'Create Products',
  product_edit: 'Edit Products',
  product_delete: 'Delete Products',
  stock_adjust: 'Stock Movements',
  stock_transfer: 'Transfer Stock',
  stock_import_export: 'Import & Export Stock',
};
const INVENTORY_PERMISSION_ACTIONS = Object.keys(INVENTORY_PERMISSION_LABELS);
const SALES_PERMISSION_LABELS: Record<string, string> = {
  document_create: 'Create Sales Documents',
  document_edit: 'Edit Sales Documents',
  document_cancel: 'Cancel Sales Documents',
  payment_record: 'Record Payments',
  adjustment_process: 'Process Returns & Adjustments',
  print_export: 'Print & Export',
};
const SALES_PERMISSION_ACTIONS = Object.keys(SALES_PERMISSION_LABELS);
const PARTNERS_PERMISSION_LABELS: Record<string, string> = {
  customers: 'Customer Creation',
  vendors: 'Supplier Creation',
  edit: 'Edit',
  delete: 'Delete',
};
const PARTNERS_PERMISSION_ACTIONS = Object.keys(PARTNERS_PERMISSION_LABELS);
const PURCHASES_PERMISSION_LABELS: Record<string, string> = {
  direct_purchase_invoice: 'Direct Purchase Invoice',
  purchase_request: 'Purchase Request',
  purchase_order: 'Purchase Orders',
  goods_received: 'Goods Received',
  purchase_invoice: 'Purchase Invoice',
  print_export: 'Print & Export',
  edit: 'Edit',
  cancel: 'Cancel',
  reverse: 'Reverse',
};
const PURCHASES_PERMISSION_ACTIONS = Object.keys(PURCHASES_PERMISSION_LABELS);
const SETTINGS_PERMISSION_LABELS: Record<string, string> = {
  measurement_units: 'Measurement Units',
  additional_charges: 'Additional Charges',
  invoice_templates: 'Invoice Templates',
};
const SETTINGS_PERMISSION_ACTIONS = Object.keys(SETTINGS_PERMISSION_LABELS);
const TEAM_PERMISSION_LABELS: Record<string, string> = {
  member_create: 'Add Team Members',
  member_edit: 'Edit Team Members',
  member_delete: 'Remove Team Members',
};
const TEAM_PERMISSION_ACTIONS = Object.keys(TEAM_PERMISSION_LABELS);
const BUSINESS_PROFILE_PERMISSION_LABELS: Record<string, string> = {
  profile_edit: 'Edit Business Profile',
  branch_create: 'Create Branches',
  branch_edit: 'Edit Branches',
};
const BUSINESS_PROFILE_PERMISSION_ACTIONS = Object.keys(BUSINESS_PROFILE_PERMISSION_LABELS);
const ROLE_ACCESS_PERMISSION_LABELS: Record<string, string> = {
  role_create: 'Create Roles',
  role_edit: 'Edit Roles',
  permission_manage: 'Manage Permissions',
  role_delete: 'Delete Roles',
};
const ROLE_ACCESS_PERMISSION_ACTIONS = Object.keys(ROLE_ACCESS_PERMISSION_LABELS);

export default function RolesSettingsPage() {
  const { t } = useI18n();
  const [roles, setRoles] = useState<any[]>([]);
  const [permissions, setPermissions] = useState<Record<string, any[]>>({});
  const [selectedRole, setSelectedRole] = useState<any>(null);
  const [editedPermissionIds, setEditedPermissionIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [roleManagerOpen, setRoleManagerOpen] = useState(false);
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [roleModalMode, setRoleModalMode] = useState<'create' | 'edit'>('create');
  const [editingRole, setEditingRole] = useState<any>(null);
  const [roleFormSaving, setRoleFormSaving] = useState(false);
  const [roleForm, setRoleForm] = useState({ name: '', description: '' });
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});
  const [posExpanded, setPosExpanded] = useState(false);
  const [accountingExpanded, setAccountingExpanded] = useState(false);
  const [inventoryExpanded, setInventoryExpanded] = useState(false);
  const [salesExpanded, setSalesExpanded] = useState(false);
  const [partnersExpanded, setPartnersExpanded] = useState(false);
  const [purchasesExpanded, setPurchasesExpanded] = useState(false);
  const [settingsExpanded, setSettingsExpanded] = useState(false);
  const [teamExpanded, setTeamExpanded] = useState(false);
  const [businessProfileExpanded, setBusinessProfileExpanded] = useState(false);
  const [roleAccessExpanded, setRoleAccessExpanded] = useState(false);
  const { user } = useAuth();
  const { toast } = useToast();
  const canManageRoles = Boolean(
    user?.roles?.some((role) => {
      const normalized = String(role).trim().toUpperCase().replace(/\s+/g, '_');
      return normalized === 'BUSINESS_OWNER' || normalized === 'BUSINESS_ADMIN';
    })
  );
  const canEditRole = (role: any) =>
    Boolean(
      canManageRoles &&
        role &&
        (!role.isSystem || role.businessId == null)
    );
  const canEditSelectedRole = canEditRole(selectedRole);
  const rolePermissionIds = new Set(editedPermissionIds);
  const posPermissionActions = (permissions.pos || []).filter((permission) => POS_PERMISSION_ACTIONS.includes(permission.action));
  const accessTerminalPermission = (permissions.pos || []).find((permission) => permission.action === 'access_terminal');
  const posPermissionIds = posPermissionActions.map((permission) => permission.id);
  const selectedPosCount = posPermissionIds.filter((id) => rolePermissionIds.has(id)).length;
  const allPosSelected = posPermissionIds.length > 0 && selectedPosCount === posPermissionIds.length;
  const posSelectAllRef = useRef<HTMLInputElement>(null);
  const accountingSelectAllRef = useRef<HTMLInputElement>(null);
  const inventorySelectAllRef = useRef<HTMLInputElement>(null);
  const salesSelectAllRef = useRef<HTMLInputElement>(null);
  const partnersSelectAllRef = useRef<HTMLInputElement>(null);
  const purchasesSelectAllRef = useRef<HTMLInputElement>(null);
  const settingsSelectAllRef = useRef<HTMLInputElement>(null);
  const teamSelectAllRef = useRef<HTMLInputElement>(null);
  const businessProfileSelectAllRef = useRef<HTMLInputElement>(null);
  const roleAccessSelectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (posSelectAllRef.current) posSelectAllRef.current.indeterminate = selectedPosCount > 0 && !allPosSelected;
  }, [selectedPosCount, allPosSelected]);
  const accountingPermissionActions = (permissions.accounting || []).filter((permission) => ACCOUNTING_PERMISSION_ACTIONS.includes(permission.action));
  const accountingAccessPermission = (permissions.accounting || []).find((permission) => permission.action === 'access_accounting');
  const accountingPermissionIds = accountingPermissionActions.map((permission) => permission.id);
  const selectedAccountingCount = accountingPermissionIds.filter((id) => rolePermissionIds.has(id)).length;
  const allAccountingSelected = accountingPermissionIds.length > 0 && selectedAccountingCount === accountingPermissionIds.length;
  useEffect(() => {
    if (accountingSelectAllRef.current) accountingSelectAllRef.current.indeterminate = selectedAccountingCount > 0 && !allAccountingSelected;
  }, [selectedAccountingCount, allAccountingSelected]);
  const inventoryPermissionActions = (permissions.inventory || []).filter((permission) => INVENTORY_PERMISSION_ACTIONS.includes(permission.action));
  const inventoryAccessPermission = (permissions.inventory || []).find((permission) => permission.action === 'access_inventory');
  const inventoryPermissionIds = inventoryPermissionActions.map((permission) => permission.id);
  const selectedInventoryCount = inventoryPermissionIds.filter((id) => rolePermissionIds.has(id)).length;
  const allInventorySelected = inventoryPermissionIds.length > 0 && selectedInventoryCount === inventoryPermissionIds.length;
  useEffect(() => {
    if (inventorySelectAllRef.current) inventorySelectAllRef.current.indeterminate = selectedInventoryCount > 0 && !allInventorySelected;
  }, [selectedInventoryCount, allInventorySelected]);
  const salesPermissionActions = (permissions.sales || []).filter((permission) => SALES_PERMISSION_ACTIONS.includes(permission.action));
  const salesAccessPermission = (permissions.sales || []).find((permission) => permission.action === 'access_sales_billing');
  const salesPermissionIds = salesPermissionActions.map((permission) => permission.id);
  const selectedSalesCount = salesPermissionIds.filter((id) => rolePermissionIds.has(id)).length;
  const allSalesSelected = salesPermissionIds.length > 0 && selectedSalesCount === salesPermissionIds.length;
  useEffect(() => {
    if (salesSelectAllRef.current) salesSelectAllRef.current.indeterminate = selectedSalesCount > 0 && !allSalesSelected;
  }, [selectedSalesCount, allSalesSelected]);
  const partnersPermissionActions = (permissions.partners || []).filter((permission) => PARTNERS_PERMISSION_ACTIONS.includes(permission.action));
  const partnersAccessPermission = (permissions.partners || []).find((permission) => permission.action === 'access_customers_vendors');
  const partnersPermissionIds = partnersPermissionActions.map((permission) => permission.id);
  const selectedPartnersCount = partnersPermissionIds.filter((id) => rolePermissionIds.has(id)).length;
  const allPartnersSelected = partnersPermissionIds.length > 0 && selectedPartnersCount === partnersPermissionIds.length;
  useEffect(() => {
    if (partnersSelectAllRef.current) partnersSelectAllRef.current.indeterminate = selectedPartnersCount > 0 && !allPartnersSelected;
  }, [selectedPartnersCount, allPartnersSelected]);
  const purchasesPermissionActions = (permissions.purchases || []).filter((permission) => PURCHASES_PERMISSION_ACTIONS.includes(permission.action));
  const purchasesAccessPermission = (permissions.purchases || []).find((permission) => permission.action === 'access_purchases');
  const purchasesPermissionIds = purchasesPermissionActions.map((permission) => permission.id);
  const selectedPurchasesCount = purchasesPermissionIds.filter((id) => rolePermissionIds.has(id)).length;
  const allPurchasesSelected = purchasesPermissionIds.length > 0 && selectedPurchasesCount === purchasesPermissionIds.length;
  useEffect(() => {
    if (purchasesSelectAllRef.current) purchasesSelectAllRef.current.indeterminate = selectedPurchasesCount > 0 && !allPurchasesSelected;
  }, [selectedPurchasesCount, allPurchasesSelected]);
  const settingsPermissionActions = (permissions.settings || []).filter((permission) => SETTINGS_PERMISSION_ACTIONS.includes(permission.action));
  const settingsAccessPermission = (permissions.settings || []).find((permission) => permission.action === 'access_settings');
  const settingsPermissionIds = settingsPermissionActions.map((permission) => permission.id);
  const selectedSettingsCount = settingsPermissionIds.filter((id) => rolePermissionIds.has(id)).length;
  const allSettingsSelected = settingsPermissionIds.length > 0 && selectedSettingsCount === settingsPermissionIds.length;
  useEffect(() => {
    if (settingsSelectAllRef.current) settingsSelectAllRef.current.indeterminate = selectedSettingsCount > 0 && !allSettingsSelected;
  }, [selectedSettingsCount, allSettingsSelected]);
  const teamPermissionActions = (permissions.team || []).filter((permission) => TEAM_PERMISSION_ACTIONS.includes(permission.action));
  const teamAccessPermission = (permissions.team || []).find((permission) => permission.action === 'access_team_members');
  const teamPermissionIds = teamPermissionActions.map((permission) => permission.id);
  const selectedTeamCount = teamPermissionIds.filter((id) => rolePermissionIds.has(id)).length;
  const allTeamSelected = teamPermissionIds.length > 0 && selectedTeamCount === teamPermissionIds.length;
  useEffect(() => {
    if (teamSelectAllRef.current) teamSelectAllRef.current.indeterminate = selectedTeamCount > 0 && !allTeamSelected;
  }, [selectedTeamCount, allTeamSelected]);
  const businessProfilePermissionActions = (permissions.business_profile || []).filter((permission) => BUSINESS_PROFILE_PERMISSION_ACTIONS.includes(permission.action));
  const businessProfileAccessPermission = (permissions.business_profile || []).find((permission) => permission.action === 'access_business_profile');
  const businessProfilePermissionIds = businessProfilePermissionActions.map((permission) => permission.id);
  const selectedBusinessProfileCount = businessProfilePermissionIds.filter((id) => rolePermissionIds.has(id)).length;
  const allBusinessProfileSelected = businessProfilePermissionIds.length > 0 && selectedBusinessProfileCount === businessProfilePermissionIds.length;
  useEffect(() => {
    if (businessProfileSelectAllRef.current) businessProfileSelectAllRef.current.indeterminate = selectedBusinessProfileCount > 0 && !allBusinessProfileSelected;
  }, [selectedBusinessProfileCount, allBusinessProfileSelected]);
  const roleAccessPermissionActions = (permissions.roles_access || []).filter((permission) => ROLE_ACCESS_PERMISSION_ACTIONS.includes(permission.action));
  const roleAccessAccessPermission = (permissions.roles_access || []).find((permission) => permission.action === 'access_roles');
  const roleAccessPermissionIds = roleAccessPermissionActions.map((permission) => permission.id);
  const selectedRoleAccessCount = roleAccessPermissionIds.filter((id) => rolePermissionIds.has(id)).length;
  const allRoleAccessSelected = roleAccessPermissionIds.length > 0 && selectedRoleAccessCount === roleAccessPermissionIds.length;
  useEffect(() => {
    if (roleAccessSelectAllRef.current) roleAccessSelectAllRef.current.indeterminate = selectedRoleAccessCount > 0 && !allRoleAccessSelected;
  }, [selectedRoleAccessCount, allRoleAccessSelected]);
  const allPermissionIds = Object.values(permissions).flat().map((permission) => permission.id);
  const isAllAccess =
    allPermissionIds.length > 0 && allPermissionIds.every((permissionId) => rolePermissionIds.has(permissionId));
  const originalPermissionIds = new Set(
    selectedRole?.rolePermissions?.map((rp: any) => rp.permissionId || rp.permission?.id).filter(Boolean) || []
  );
  const hasUnsavedChanges =
    editedPermissionIds.length !== originalPermissionIds.size ||
    editedPermissionIds.some((permissionId) => !originalPermissionIds.has(permissionId));

  const formatRoleName = (name?: string) =>
    name
      ? name
          .split(/[_\s]+/)
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
          .join(' ')
      : '';

  useEffect(() => {
    async function loadRolesAndPermissions() {
      try {
        setLoading(true);
        const [rolesRes, permsRes] = await Promise.all([
          apiFetch('/roles'),
          apiFetch('/roles/permissions'),
        ]);
        setRoles(rolesRes || []);
        setPermissions(permsRes || {});
        const firstPredefinedRole = rolesRes?.find((role: any) => role.isSystem);
        if (firstPredefinedRole) {
          setSelectedRole(firstPredefinedRole);
          setEditedPermissionIds(
            firstPredefinedRole.rolePermissions
              ?.map((rp: any) => rp.permissionId || rp.permission?.id)
              .filter(Boolean) || []
          );
        }
        // Start with permission categories collapsed.
        if (permsRes) {
          const initialExpanded: Record<string, boolean> = {};
          Object.keys(permsRes).forEach((key) => {
            initialExpanded[key] = false;
          });
          setExpandedCategories(initialExpanded);
        }
      } catch (err: any) {
        toast({ type: 'error', title: 'Unable to load roles', message: err.message });
      } finally {
        setLoading(false);
      }
    }
    loadRolesAndPermissions();
  }, [toast]);

  const selectRole = (role: any) => {
    setSelectedRole(role);
    setEditedPermissionIds(
      role.rolePermissions?.map((rp: any) => rp.permissionId || rp.permission?.id).filter(Boolean) || []
    );
  };

  const togglePermission = (permissionId: string) => {
    setEditedPermissionIds((current) =>
      current.includes(permissionId)
        ? current.filter((id) => id !== permissionId)
        : [...current, permissionId]
    );
  };

  const togglePosPermission = (permission: any) => {
    setEditedPermissionIds((current) => {
      if (current.includes(permission.id)) {
        const next = current.filter((id) => id !== permission.id);
        return posPermissionIds.some((id) => next.includes(id)) || !accessTerminalPermission
          ? next
          : next.filter((id) => id !== accessTerminalPermission.id);
      }
      const next = [...current, permission.id];
      return accessTerminalPermission && !next.includes(accessTerminalPermission.id)
        ? [...next, accessTerminalPermission.id]
        : next;
    });
  };

  const toggleAllPosPermissions = () => {
    setEditedPermissionIds((current) => {
      const allPosIds = accessTerminalPermission
        ? [...posPermissionIds, accessTerminalPermission.id]
        : posPermissionIds;
      return allPosSelected
        ? current.filter((id) => !allPosIds.includes(id))
        : Array.from(new Set([...current, ...allPosIds]));
    });
  };

  const toggleAccountingPermission = (permissionId: string) => {
    setEditedPermissionIds((current) => {
      if (current.includes(permissionId)) {
        const next = current.filter((id) => id !== permissionId);
        return accountingPermissionIds.some((id) => next.includes(id)) || !accountingAccessPermission
          ? next
          : next.filter((id) => id !== accountingAccessPermission.id);
      }
      const next = [...current, permissionId];
      return accountingAccessPermission && !next.includes(accountingAccessPermission.id)
        ? [...next, accountingAccessPermission.id]
        : next;
    });
  };

  const toggleAllAccountingPermissions = () => {
    setEditedPermissionIds((current) => {
      const allAccountingIds = accountingAccessPermission
        ? [...accountingPermissionIds, accountingAccessPermission.id]
        : accountingPermissionIds;
      return allAccountingSelected
        ? current.filter((id) => !allAccountingIds.includes(id))
        : Array.from(new Set([...current, ...allAccountingIds]));
    });
  };

  const toggleInventoryPermission = (permissionId: string) => {
    setEditedPermissionIds((current) => {
      if (current.includes(permissionId)) {
        const next = current.filter((id) => id !== permissionId);
        return inventoryPermissionIds.some((id) => next.includes(id)) || !inventoryAccessPermission
          ? next
          : next.filter((id) => id !== inventoryAccessPermission.id);
      }
      const next = [...current, permissionId];
      return inventoryAccessPermission && !next.includes(inventoryAccessPermission.id)
        ? [...next, inventoryAccessPermission.id]
        : next;
    });
  };

  const toggleAllInventoryPermissions = () => {
    setEditedPermissionIds((current) => {
      const allIds = inventoryAccessPermission ? [...inventoryPermissionIds, inventoryAccessPermission.id] : inventoryPermissionIds;
      return allInventorySelected ? current.filter((id) => !allIds.includes(id)) : Array.from(new Set([...current, ...allIds]));
    });
  };

  const toggleSalesPermission = (permissionId: string) => {
    setEditedPermissionIds((current) => {
      if (current.includes(permissionId)) {
        const next = current.filter((id) => id !== permissionId);
        return salesPermissionIds.some((id) => next.includes(id)) || !salesAccessPermission ? next : next.filter((id) => id !== salesAccessPermission.id);
      }
      const next = [...current, permissionId];
      return salesAccessPermission && !next.includes(salesAccessPermission.id) ? [...next, salesAccessPermission.id] : next;
    });
  };

  const toggleAllSalesPermissions = () => {
    setEditedPermissionIds((current) => {
      const allIds = salesAccessPermission ? [...salesPermissionIds, salesAccessPermission.id] : salesPermissionIds;
      return allSalesSelected ? current.filter((id) => !allIds.includes(id)) : Array.from(new Set([...current, ...allIds]));
    });
  };

  const togglePartnersPermission = (permissionId: string) => {
    setEditedPermissionIds((current) => {
      if (current.includes(permissionId)) {
        const next = current.filter((id) => id !== permissionId);
        return partnersPermissionIds.some((id) => next.includes(id)) || !partnersAccessPermission ? next : next.filter((id) => id !== partnersAccessPermission.id);
      }
      const next = [...current, permissionId];
      return partnersAccessPermission && !next.includes(partnersAccessPermission.id) ? [...next, partnersAccessPermission.id] : next;
    });
  };

  const toggleAllPartnersPermissions = () => {
    setEditedPermissionIds((current) => {
      const allIds = partnersAccessPermission ? [...partnersPermissionIds, partnersAccessPermission.id] : partnersPermissionIds;
      return allPartnersSelected ? current.filter((id) => !allIds.includes(id)) : Array.from(new Set([...current, ...allIds]));
    });
  };

  const togglePurchasesPermission = (permissionId: string) => {
    setEditedPermissionIds((current) => {
      if (current.includes(permissionId)) {
        const next = current.filter((id) => id !== permissionId);
        return purchasesPermissionIds.some((id) => next.includes(id)) || !purchasesAccessPermission ? next : next.filter((id) => id !== purchasesAccessPermission.id);
      }
      const next = [...current, permissionId];
      return purchasesAccessPermission && !next.includes(purchasesAccessPermission.id) ? [...next, purchasesAccessPermission.id] : next;
    });
  };

  const toggleAllPurchasesPermissions = () => {
    setEditedPermissionIds((current) => {
      const allIds = purchasesAccessPermission ? [...purchasesPermissionIds, purchasesAccessPermission.id] : purchasesPermissionIds;
      return allPurchasesSelected ? current.filter((id) => !allIds.includes(id)) : Array.from(new Set([...current, ...allIds]));
    });
  };

  const toggleSettingsPermission = (permissionId: string) => {
    setEditedPermissionIds((current) => {
      if (current.includes(permissionId)) {
        const next = current.filter((id) => id !== permissionId);
        return settingsPermissionIds.some((id) => next.includes(id)) || !settingsAccessPermission
          ? next
          : next.filter((id) => id !== settingsAccessPermission.id);
      }
      const next = [...current, permissionId];
      return settingsAccessPermission && !next.includes(settingsAccessPermission.id)
        ? [...next, settingsAccessPermission.id]
        : next;
    });
  };

  const toggleAllSettingsPermissions = () => {
    setEditedPermissionIds((current) => {
      const allIds = settingsAccessPermission ? [...settingsPermissionIds, settingsAccessPermission.id] : settingsPermissionIds;
      return allSettingsSelected
        ? current.filter((id) => !allIds.includes(id))
        : Array.from(new Set([...current, ...allIds]));
    });
  };

  const toggleTeamPermission = (permissionId: string) => {
    setEditedPermissionIds((current) => {
      if (current.includes(permissionId)) {
        const next = current.filter((id) => id !== permissionId);
        return teamPermissionIds.some((id) => next.includes(id)) || !teamAccessPermission
          ? next
          : next.filter((id) => id !== teamAccessPermission.id);
      }
      const next = [...current, permissionId];
      return teamAccessPermission && !next.includes(teamAccessPermission.id)
        ? [...next, teamAccessPermission.id]
        : next;
    });
  };

  const toggleAllTeamPermissions = () => {
    setEditedPermissionIds((current) => {
      const allIds = teamAccessPermission ? [...teamPermissionIds, teamAccessPermission.id] : teamPermissionIds;
      return allTeamSelected ? current.filter((id) => !allIds.includes(id)) : Array.from(new Set([...current, ...allIds]));
    });
  };

  const toggleBusinessProfilePermission = (permissionId: string) => {
    setEditedPermissionIds((current) => {
      if (current.includes(permissionId)) {
        const next = current.filter((id) => id !== permissionId);
        return businessProfilePermissionIds.some((id) => next.includes(id)) || !businessProfileAccessPermission
          ? next
          : next.filter((id) => id !== businessProfileAccessPermission.id);
      }
      const next = [...current, permissionId];
      return businessProfileAccessPermission && !next.includes(businessProfileAccessPermission.id)
        ? [...next, businessProfileAccessPermission.id]
        : next;
    });
  };

  const toggleAllBusinessProfilePermissions = () => {
    setEditedPermissionIds((current) => {
      const allIds = businessProfileAccessPermission ? [...businessProfilePermissionIds, businessProfileAccessPermission.id] : businessProfilePermissionIds;
      return allBusinessProfileSelected ? current.filter((id) => !allIds.includes(id)) : Array.from(new Set([...current, ...allIds]));
    });
  };

  const toggleRoleAccessPermission = (permissionId: string) => {
    setEditedPermissionIds((current) => {
      if (current.includes(permissionId)) {
        const next = current.filter((id) => id !== permissionId);
        return roleAccessPermissionIds.some((id) => next.includes(id)) || !roleAccessAccessPermission
          ? next
          : next.filter((id) => id !== roleAccessAccessPermission.id);
      }
      const next = [...current, permissionId];
      return roleAccessAccessPermission && !next.includes(roleAccessAccessPermission.id)
        ? [...next, roleAccessAccessPermission.id]
        : next;
    });
  };

  const toggleAllRoleAccessPermissions = () => {
    setEditedPermissionIds((current) => {
      const allIds = roleAccessAccessPermission ? [...roleAccessPermissionIds, roleAccessAccessPermission.id] : roleAccessPermissionIds;
      return allRoleAccessSelected ? current.filter((id) => !allIds.includes(id)) : Array.from(new Set([...current, ...allIds]));
    });
  };

  const savePermissions = async () => {
    if (!selectedRole || !canEditSelectedRole) return;

    try {
      setSaving(true);
      const updatedRole = await apiFetch(`/roles/${selectedRole.id}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissionIds: editedPermissionIds }),
      });
      setSelectedRole(updatedRole);
      setRoles((current) => current.map((role) => role.id === updatedRole.id ? updatedRole : role));
      setEditedPermissionIds(
        updatedRole.rolePermissions?.map((rp: any) => rp.permissionId || rp.permission?.id).filter(Boolean) || []
      );
      toast({
        type: 'success',
        title: 'Role access updated',
        message: selectedRole.isSystem
          ? 'Changes apply to all tenants using this predefined role.'
          : 'Changes apply to users assigned this role in your business.',
      });
    } catch (err: any) {
      toast({ type: 'error', title: 'Unable to update role access', message: err.message });
    } finally {
      setSaving(false);
    }
  };

  const openCreateRole = () => {
    setRoleModalMode('create');
    setEditingRole(null);
    setRoleForm({ name: '', description: '' });
    setRoleModalOpen(true);
  };

  const openEditRole = (role: any) => {
    if (!canEditRole(role)) return;
    setRoleModalMode('edit');
    setEditingRole(role);
    setRoleForm({ name: role.name, description: role.description || '' });
    setRoleModalOpen(true);
  };

  const saveRoleDetails = async (event: React.FormEvent) => {
    event.preventDefault();
    const name = roleForm.name.trim();
    if (!name) {
      toast({ type: 'warning', title: 'Role name required', message: 'Enter a name for this role.' });
      return;
    }

    try {
      setRoleFormSaving(true);
      const isCreating = roleModalMode === 'create';
      const updatedRole = await apiFetch(isCreating ? '/roles' : `/roles/${editingRole.id}`, {
        method: isCreating ? 'POST' : 'PATCH',
        body: JSON.stringify({
          name,
          description: roleForm.description.trim() || null,
        }),
      });

      if (isCreating) {
        setRoles((current) => [...current, updatedRole]);
        setSelectedRole(updatedRole);
        setEditedPermissionIds([]);
      } else {
        setRoles((current) => current.map((role) => role.id === updatedRole.id ? updatedRole : role));
        if (selectedRole?.id === updatedRole.id) {
          selectRole(updatedRole);
        }
      }

      setRoleModalOpen(false);
      toast({
        type: 'success',
        title: isCreating ? 'Role created' : 'Role updated',
        message: isCreating ? 'Set its access permissions in the matrix.' : 'Role details saved.',
      });
    } catch (err: any) {
      toast({ type: 'error', title: 'Unable to save role', message: err.message });
    } finally {
      setRoleFormSaving(false);
    }
  };

  const deleteRole = async (role: any) => {
    if (!canEditRole(role) || hasUnsavedChanges) return;

    const warning = role.isSystem
      ? 'This predefined role is shared globally. It can only be deleted if no user in any tenant is assigned to it.'
      : 'This role can only be deleted if no user in this business is assigned to it.';
    if (!window.confirm(`${warning}\n\nDelete "${formatRoleName(role.name)}"?`)) return;

    try {
      const deletedId = role.id;
      await apiFetch(`/roles/${deletedId}`, { method: 'DELETE' });
      const nextRoles = roles.filter((role) => role.id !== deletedId);
      setRoles(nextRoles);
      if (selectedRole?.id === deletedId) {
        if (nextRoles.length > 0) {
          selectRole(nextRoles[0]);
        } else {
          setSelectedRole(null);
          setEditedPermissionIds([]);
        }
      }
      toast({ type: 'success', title: 'Role deleted', message: 'The role was removed.' });
    } catch (err: any) {
      toast({ type: 'error', title: 'Unable to delete role', message: err.message });
    }
  };

  const toggleCategory = (category: string) => {
    setExpandedCategories((prev) => ({
      ...prev,
      [category]: !prev[category],
    }));
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56 rounded-md" />
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <div className="space-y-2">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-14 w-full rounded-lg" />
            ))}
          </div>
          <div className="lg:col-span-3 space-y-3">
            <Skeleton className="h-20 w-full rounded-xl" />
            <Skeleton className="h-44 w-full rounded-xl" />
            <Skeleton className="h-44 w-full rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
    <div className="h-full min-h-0 flex flex-col space-y-6">
      {/* Page Title */}
      <div className="shrink-0 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-[17px] font-semibold text-text-primary tracking-[-0.01em]">
            {t('page_rolesTitle')}
          </h2>
          <p className="text-[12px] text-text-secondary mt-0.5">
            {t('page_rolesSub')}
          </p>
        </div>
        {canManageRoles && (
          <Button
            size="sm"
            variant="primary"
            disabled={hasUnsavedChanges || saving || roleFormSaving}
            icon={<UsersRound className="w-3.5 h-3.5" />}
            onClick={() => setRoleManagerOpen(true)}
          >
            Custom Roles
          </Button>
        )}
      </div>

      <div className="flex-1 min-h-0 grid grid-cols-1 grid-rows-2 lg:grid-cols-4 lg:grid-rows-1 gap-6 items-stretch overflow-hidden">
        {/* Left Column: Clean Role List Rows */}
        <div className="lg:col-span-1 min-h-0 flex flex-col gap-2">
          <div className="shrink-0 px-2 pb-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-text-secondary">
            Roles ({roles.length})
          </div>
          <div className="flex-1 min-h-0 space-y-1 overflow-y-auto overscroll-contain pr-1">
            {roles.length === 0 ? (
              <div className="p-3 text-xs text-text-secondary">No roles are available.</div>
            ) : roles.map((r) => {
              const isSelected = selectedRole?.id === r.id;
              return (
                <button
                  key={r.id}
                  onClick={() => selectRole(r)}
                  disabled={saving || (hasUnsavedChanges && !isSelected)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border transition-all duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] ${
                    isSelected
                      ? 'bg-accent/12 border-accent/30 text-accent shadow-none font-medium'
                      : 'bg-transparent border-transparent text-text-primary hover:bg-black/5 dark:hover:bg-white/5 active:scale-[0.99]'
                  } disabled:cursor-not-allowed disabled:opacity-60`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium tracking-[-0.01em] truncate">
                      {formatRoleName(r.name)}
                    </span>
                  </div>
                  {r.description && (
                    <p className="text-[12px] text-text-secondary truncate mt-0.5">
                      {r.description}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Column: Permission Matrix with Staggered Entry on Role Change */}
        <div key={selectedRole?.id} className="lg:col-span-3 min-h-0 flex flex-col gap-4 animate-matrix-in">
          {/* Sticky Blurred Role Header */}
          <div className="shrink-0 macos-vibrancy p-4 rounded-xl border border-border/80 shadow-card flex items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-accent stroke-[1.5]" />
                <h3 className="text-[15px] font-semibold text-text-primary tracking-[-0.01em] truncate">
                  {selectedRole ? formatRoleName(selectedRole.name) : 'Select a role'}
                </h3>
              </div>
              {selectedRole?.description && (
                <p className="text-[12px] text-text-secondary mt-0.5 truncate">
                  {selectedRole.description}
                </p>
              )}
            </div>
            <div className="shrink-0 flex flex-wrap items-center justify-end gap-2">
              {canEditSelectedRole && hasUnsavedChanges && (
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={saving}
                    onClick={() => selectRole(selectedRole)}
                  >
                    Cancel
                  </Button>
                  <Button size="sm" variant="primary" loading={saving} onClick={savePermissions}>
                    Save changes
                  </Button>
                </>
              )}
              {isAllAccess ? (
                <Badge size="sm" variant="accent">Full Access</Badge>
              ) : (
                <Badge size="sm" variant="neutral">Restricted Role</Badge>
              )}
            </div>
          </div>

          {/* Collapsible Permission Category Cards */}
          <div className="flex-1 min-h-0 space-y-3 overflow-y-auto overscroll-contain pr-1">
            {Object.entries(permissions).filter(() => false).map(([resource, actions], catIdx) => {
              const isExpanded = expandedCategories[resource] ?? false;
              const grantedCount = actions.filter(
                (act) => rolePermissionIds.has(act.id)
              ).length;

              return (
                <div
                  key={resource}
                  className="bg-surface border border-border/80 rounded-[10px] shadow-card overflow-hidden transition-all duration-[200ms]"
                  style={{ animationDelay: `${catIdx * 30}ms` }}
                >
                  {/* Category Header Accordion Button */}
                  <button
                    type="button"
                    onClick={() => toggleCategory(resource)}
                    className="w-full flex items-center justify-between px-4 py-3 bg-surface hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition-colors text-left select-none"
                  >
                    <div className="flex items-center gap-2.5">
                      <ChevronRight
                        className={`w-4 h-4 text-text-secondary stroke-[1.5] transition-transform duration-[200ms] ease-[cubic-bezier(0.2,0,0,1)] ${
                          isExpanded ? 'rotate-90' : 'rotate-0'
                        }`}
                      />
                      <span className="text-[13px] font-semibold text-text-primary uppercase tracking-[0.02em]">
                        {resource.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-text-secondary">
                        {grantedCount} / {actions.length} granted
                      </span>
                    </div>
                  </button>

                  {/* 60fps Zero-Jank CSS Grid Collapsible Body */}
                  <div
                    className="accordion-grid"
                    data-expanded={isExpanded}
                  >
                    <div className="overflow-hidden">
                      <div className="p-4 pt-4 border-t border-border/60 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                        {actions.map((act) => {
                          const hasPerm = rolePermissionIds.has(act.id);

                          return (
                            <button
                              type="button"
                              key={act.id}
                              aria-pressed={hasPerm}
                              disabled={!canEditSelectedRole || saving}
                              onClick={() => togglePermission(act.id)}
                              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-[12px] border text-left transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-60 ${
                                hasPerm
                                  ? 'bg-accent/10 text-accent border-accent/25 font-medium'
                                  : 'bg-black/[0.02] dark:bg-white/[0.02] text-text-secondary border-border/60 hover:border-border'
                              }`}
                            >
                              <span className="capitalize tracking-tight truncate">
                                {act.action.replace(/_/g, ' ').toLowerCase()}
                              </span>

                              {/* macOS check indicator */}
                              <div
                                className={`w-4 h-4 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                                  hasPerm
                                    ? 'bg-accent text-white'
                                    : 'border border-border/80 bg-background/50'
                                }`}
                              >
                                {hasPerm && <Check className="w-2.5 h-2.5 stroke-[2.5]" />}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
            <div className="bg-surface border border-border/80 rounded-[10px] shadow-card overflow-hidden transition-all duration-[200ms]">
              <div className="w-full flex items-center justify-between px-4 py-3 bg-surface">
                <button
                  type="button"
                  onClick={() => setPosExpanded((current) => !current)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left select-none"
                  aria-expanded={posExpanded}
                >
                  <ChevronRight className={`w-4 h-4 text-text-secondary stroke-[1.5] transition-transform duration-[200ms] ${posExpanded ? 'rotate-90' : ''}`} />
                  <div className="min-w-0">
                    <span className="block text-[13px] font-semibold text-text-primary uppercase tracking-[0.02em]">POS</span>
                  </div>
                </button>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-text-secondary">
                    {selectedPosCount} / {posPermissionIds.length} granted
                  </span>
                  <label className="flex items-center gap-2 text-[12px] text-text-secondary whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                    <input ref={posSelectAllRef} type="checkbox" checked={allPosSelected} disabled={!canEditSelectedRole || saving || posPermissionIds.length === 0} onChange={toggleAllPosPermissions} className="h-4 w-4 accent-[var(--accent)]" aria-label="Select all POS permissions" />
                    Select All
                  </label>
                </div>
              </div>
              <div className="accordion-grid" data-expanded={posExpanded}>
                <div className="overflow-hidden">
                  <div className="p-4 pt-4 border-t border-border/60 space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                      {POS_PERMISSION_ACTIONS.map((action) => posPermissionActions.find((permission) => permission.action === action)).filter(Boolean).map((permission: any) => {
                        const checked = rolePermissionIds.has(permission.id);
                        return <label key={permission.id} className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-[12px] border cursor-pointer ${checked ? 'bg-accent/10 text-accent border-accent/25 font-medium' : 'bg-black/[0.02] dark:bg-white/[0.02] text-text-secondary border-border/60'} ${!canEditSelectedRole || saving ? 'opacity-60 cursor-not-allowed' : ''}`}><input type="checkbox" checked={checked} disabled={!canEditSelectedRole || saving} onChange={() => togglePosPermission(permission)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" /><span className="capitalize tracking-tight truncate">{permission.action.replace(/_/g, ' ')}</span></label>;
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-surface border border-border/80 rounded-[10px] shadow-card overflow-hidden transition-all duration-[200ms]">
              <div className="w-full flex items-center justify-between px-4 py-3 bg-surface"><button type="button" onClick={() => setPurchasesExpanded((current) => !current)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left select-none" aria-expanded={purchasesExpanded}><ChevronRight className={`w-4 h-4 text-text-secondary transition-transform ${purchasesExpanded ? 'rotate-90' : ''}`} /><span className="text-[13px] font-semibold text-text-primary uppercase tracking-[0.02em]">PURCHASES &amp; GRN</span></button><div className="flex shrink-0 items-center gap-3"><span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-text-secondary">{selectedPurchasesCount} / {purchasesPermissionIds.length} granted</span><label className="flex items-center gap-2 text-[12px] text-text-secondary whitespace-nowrap" onClick={(event) => event.stopPropagation()}><input ref={purchasesSelectAllRef} type="checkbox" checked={allPurchasesSelected} disabled={!canEditSelectedRole || saving || purchasesPermissionIds.length === 0} onChange={toggleAllPurchasesPermissions} className="h-4 w-4 accent-[var(--accent)]" />Select All</label></div></div>
              <div className="accordion-grid" data-expanded={purchasesExpanded}><div className="overflow-hidden"><div className="p-4 border-t border-border/60 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">{PURCHASES_PERMISSION_ACTIONS.map((action) => purchasesPermissionActions.find((permission) => permission.action === action)).filter(Boolean).map((permission: any) => { const checked = rolePermissionIds.has(permission.id); return <label key={permission.id} className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-[12px] border cursor-pointer ${checked ? 'bg-accent/10 text-accent border-accent/25 font-medium' : 'bg-black/[0.02] dark:bg-white/[0.02] text-text-secondary border-border/60'} ${!canEditSelectedRole || saving ? 'opacity-60 cursor-not-allowed' : ''}`}><input type="checkbox" checked={checked} disabled={!canEditSelectedRole || saving} onChange={() => togglePurchasesPermission(permission.id)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" /><span className="tracking-tight truncate">{PURCHASES_PERMISSION_LABELS[permission.action]}</span></label>; })}</div></div></div>
            </div>
            <div className="bg-surface border border-border/80 rounded-[10px] shadow-card overflow-hidden transition-all duration-[200ms]">
              <div className="w-full flex items-center justify-between px-4 py-3 bg-surface"><button type="button" onClick={() => setPartnersExpanded((current) => !current)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left select-none" aria-expanded={partnersExpanded}><ChevronRight className={`w-4 h-4 text-text-secondary transition-transform ${partnersExpanded ? 'rotate-90' : ''}`} /><span className="text-[13px] font-semibold text-text-primary uppercase tracking-[0.02em]">CUSTOMERS &amp; VENDORS</span></button><div className="flex shrink-0 items-center gap-3"><span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-text-secondary">{selectedPartnersCount} / {partnersPermissionIds.length} granted</span><label className="flex items-center gap-2 text-[12px] text-text-secondary whitespace-nowrap" onClick={(event) => event.stopPropagation()}><input ref={partnersSelectAllRef} type="checkbox" checked={allPartnersSelected} disabled={!canEditSelectedRole || saving || partnersPermissionIds.length === 0} onChange={toggleAllPartnersPermissions} className="h-4 w-4 accent-[var(--accent)]" />Select All</label></div></div>
              <div className="accordion-grid" data-expanded={partnersExpanded}><div className="overflow-hidden"><div className="p-4 border-t border-border/60 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">{PARTNERS_PERMISSION_ACTIONS.map((action) => partnersPermissionActions.find((permission) => permission.action === action)).filter(Boolean).map((permission: any) => { const checked = rolePermissionIds.has(permission.id); return <label key={permission.id} className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-[12px] border cursor-pointer ${checked ? 'bg-accent/10 text-accent border-accent/25 font-medium' : 'bg-black/[0.02] dark:bg-white/[0.02] text-text-secondary border-border/60'} ${!canEditSelectedRole || saving ? 'opacity-60 cursor-not-allowed' : ''}`}><input type="checkbox" checked={checked} disabled={!canEditSelectedRole || saving} onChange={() => togglePartnersPermission(permission.id)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" /><span className="tracking-tight truncate">{PARTNERS_PERMISSION_LABELS[permission.action]}</span></label>; })}</div></div></div>
            </div>
            <div className="bg-surface border border-border/80 rounded-[10px] shadow-card overflow-hidden transition-all duration-[200ms]">
              <div className="w-full flex items-center justify-between px-4 py-3 bg-surface"><button type="button" onClick={() => setSalesExpanded((current) => !current)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left select-none" aria-expanded={salesExpanded}><ChevronRight className={`w-4 h-4 text-text-secondary transition-transform ${salesExpanded ? 'rotate-90' : ''}`} /><span className="text-[13px] font-semibold text-text-primary uppercase tracking-[0.02em]">SALES &amp; BILLING</span></button><div className="flex shrink-0 items-center gap-3"><span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-text-secondary">{selectedSalesCount} / {salesPermissionIds.length} granted</span><label className="flex items-center gap-2 text-[12px] text-text-secondary whitespace-nowrap" onClick={(event) => event.stopPropagation()}><input ref={salesSelectAllRef} type="checkbox" checked={allSalesSelected} disabled={!canEditSelectedRole || saving || salesPermissionIds.length === 0} onChange={toggleAllSalesPermissions} className="h-4 w-4 accent-[var(--accent)]" />Select All</label></div></div>
              <div className="accordion-grid" data-expanded={salesExpanded}><div className="overflow-hidden"><div className="p-4 border-t border-border/60 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">{SALES_PERMISSION_ACTIONS.map((action) => salesPermissionActions.find((permission) => permission.action === action)).filter(Boolean).map((permission: any) => { const checked = rolePermissionIds.has(permission.id); return <label key={permission.id} className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-[12px] border cursor-pointer ${checked ? 'bg-accent/10 text-accent border-accent/25 font-medium' : 'bg-black/[0.02] dark:bg-white/[0.02] text-text-secondary border-border/60'} ${!canEditSelectedRole || saving ? 'opacity-60 cursor-not-allowed' : ''}`}><input type="checkbox" checked={checked} disabled={!canEditSelectedRole || saving} onChange={() => toggleSalesPermission(permission.id)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" /><span className="tracking-tight truncate">{SALES_PERMISSION_LABELS[permission.action]}</span></label>; })}</div></div></div>
            </div>
            <div className="bg-surface border border-border/80 rounded-[10px] shadow-card overflow-hidden transition-all duration-[200ms]">
              <div className="w-full flex items-center justify-between px-4 py-3 bg-surface">
                <button type="button" onClick={() => setInventoryExpanded((current) => !current)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left select-none" aria-expanded={inventoryExpanded}>
                  <ChevronRight className={`w-4 h-4 text-text-secondary transition-transform ${inventoryExpanded ? 'rotate-90' : ''}`} />
                  <span className="text-[13px] font-semibold text-text-primary uppercase tracking-[0.02em]">INVENTORY &amp; STOCK</span>
                </button>
                <div className="flex shrink-0 items-center gap-3"><span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-text-secondary">{selectedInventoryCount} / {inventoryPermissionIds.length} granted</span><label className="flex items-center gap-2 text-[12px] text-text-secondary whitespace-nowrap" onClick={(event) => event.stopPropagation()}><input ref={inventorySelectAllRef} type="checkbox" checked={allInventorySelected} disabled={!canEditSelectedRole || saving || inventoryPermissionIds.length === 0} onChange={toggleAllInventoryPermissions} className="h-4 w-4 accent-[var(--accent)]" />Select All</label></div>
              </div>
              <div className="accordion-grid" data-expanded={inventoryExpanded}><div className="overflow-hidden"><div className="p-4 border-t border-border/60 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {INVENTORY_PERMISSION_ACTIONS.map((action) => inventoryPermissionActions.find((permission) => permission.action === action)).filter(Boolean).map((permission: any) => { const checked = rolePermissionIds.has(permission.id); return <label key={permission.id} className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-[12px] border cursor-pointer ${checked ? 'bg-accent/10 text-accent border-accent/25 font-medium' : 'bg-black/[0.02] dark:bg-white/[0.02] text-text-secondary border-border/60'} ${!canEditSelectedRole || saving ? 'opacity-60 cursor-not-allowed' : ''}`}><input type="checkbox" checked={checked} disabled={!canEditSelectedRole || saving} onChange={() => toggleInventoryPermission(permission.id)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" /><span className="tracking-tight truncate">{INVENTORY_PERMISSION_LABELS[permission.action]}</span></label>; })}
              </div></div></div>
            </div>
            <div className="bg-surface border border-border/80 rounded-[10px] shadow-card overflow-hidden transition-all duration-[200ms]">
              <div className="w-full flex items-center justify-between px-4 py-3 bg-surface">
                <button type="button" onClick={() => setAccountingExpanded((current) => !current)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left select-none" aria-expanded={accountingExpanded}>
                  <ChevronRight className={`w-4 h-4 text-text-secondary stroke-[1.5] transition-transform duration-[200ms] ${accountingExpanded ? 'rotate-90' : ''}`} />
                  <span className="text-[13px] font-semibold text-text-primary uppercase tracking-[0.02em]">ACCOUNTING</span>
                </button>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-text-secondary">{selectedAccountingCount} / {accountingPermissionIds.length} granted</span>
                  <label className="flex items-center gap-2 text-[12px] text-text-secondary whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                    <input ref={accountingSelectAllRef} type="checkbox" checked={allAccountingSelected} disabled={!canEditSelectedRole || saving || accountingPermissionIds.length === 0} onChange={toggleAllAccountingPermissions} className="h-4 w-4 accent-[var(--accent)]" aria-label="Select all accounting permissions" />
                    Select All
                  </label>
                </div>
              </div>
              <div className="accordion-grid" data-expanded={accountingExpanded}>
                <div className="overflow-hidden">
                  <div className="p-4 border-t border-border/60 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {ACCOUNTING_PERMISSION_ACTIONS.map((action) => accountingPermissionActions.find((permission) => permission.action === action)).filter(Boolean).map((permission: any) => {
                      const checked = rolePermissionIds.has(permission.id);
                      return <label key={permission.id} className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-[12px] border cursor-pointer ${checked ? 'bg-accent/10 text-accent border-accent/25 font-medium' : 'bg-black/[0.02] dark:bg-white/[0.02] text-text-secondary border-border/60'} ${!canEditSelectedRole || saving ? 'opacity-60 cursor-not-allowed' : ''}`}><input type="checkbox" checked={checked} disabled={!canEditSelectedRole || saving} onChange={() => toggleAccountingPermission(permission.id)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" /><span className="tracking-tight truncate">{ACCOUNTING_PERMISSION_LABELS[permission.action]}</span></label>;
                    })}
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-surface border border-border/80 rounded-[10px] shadow-card overflow-hidden transition-all duration-[200ms]">
              <div className="w-full flex items-center justify-between px-4 py-3 bg-surface">
                <button type="button" onClick={() => setSettingsExpanded((current) => !current)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left select-none" aria-expanded={settingsExpanded}>
                  <ChevronRight className={`w-4 h-4 text-text-secondary transition-transform ${settingsExpanded ? 'rotate-90' : ''}`} />
                  <span className="text-[13px] font-semibold text-text-primary uppercase tracking-[0.02em]">SETTINGS</span>
                </button>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-text-secondary">{selectedSettingsCount} / {settingsPermissionIds.length} granted</span>
                  <label className="flex items-center gap-2 text-[12px] text-text-secondary whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                    <input ref={settingsSelectAllRef} type="checkbox" checked={allSettingsSelected} disabled={!canEditSelectedRole || saving || settingsPermissionIds.length === 0} onChange={toggleAllSettingsPermissions} className="h-4 w-4 accent-[var(--accent)]" aria-label="Select all settings permissions" />
                    Select All
                  </label>
                </div>
              </div>
              <div className="accordion-grid" data-expanded={settingsExpanded}>
                <div className="overflow-hidden">
                  <div className="p-4 border-t border-border/60 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {SETTINGS_PERMISSION_ACTIONS.map((action) => settingsPermissionActions.find((permission) => permission.action === action)).filter(Boolean).map((permission: any) => {
                      const checked = rolePermissionIds.has(permission.id);
                      return <label key={permission.id} className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-[12px] border cursor-pointer ${checked ? 'bg-accent/10 text-accent border-accent/25 font-medium' : 'bg-black/[0.02] dark:bg-white/[0.02] text-text-secondary border-border/60'} ${!canEditSelectedRole || saving ? 'opacity-60 cursor-not-allowed' : ''}`}><input type="checkbox" checked={checked} disabled={!canEditSelectedRole || saving} onChange={() => toggleSettingsPermission(permission.id)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" /><span className="tracking-tight truncate">{SETTINGS_PERMISSION_LABELS[permission.action]}</span></label>;
                    })}
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-surface border border-border/80 rounded-[10px] shadow-card overflow-hidden transition-all duration-[200ms]">
              <div className="w-full flex items-center justify-between px-4 py-3 bg-surface">
                <button type="button" onClick={() => setTeamExpanded((current) => !current)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left select-none" aria-expanded={teamExpanded}>
                  <ChevronRight className={`w-4 h-4 text-text-secondary transition-transform ${teamExpanded ? 'rotate-90' : ''}`} />
                  <span className="text-[13px] font-semibold text-text-primary uppercase tracking-[0.02em]">TEAM MEMBERS</span>
                </button>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-text-secondary">{selectedTeamCount} / {teamPermissionIds.length} granted</span>
                  <label className="flex items-center gap-2 text-[12px] text-text-secondary whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                    <input ref={teamSelectAllRef} type="checkbox" checked={allTeamSelected} disabled={!canEditSelectedRole || saving || teamPermissionIds.length === 0} onChange={toggleAllTeamPermissions} className="h-4 w-4 accent-[var(--accent)]" aria-label="Select all team member permissions" />
                    Select All
                  </label>
                </div>
              </div>
              <div className="accordion-grid" data-expanded={teamExpanded}>
                <div className="overflow-hidden">
                  <div className="p-4 border-t border-border/60 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {TEAM_PERMISSION_ACTIONS.map((action) => teamPermissionActions.find((permission) => permission.action === action)).filter(Boolean).map((permission: any) => {
                      const checked = rolePermissionIds.has(permission.id);
                      return <label key={permission.id} className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-[12px] border cursor-pointer ${checked ? 'bg-accent/10 text-accent border-accent/25 font-medium' : 'bg-black/[0.02] dark:bg-white/[0.02] text-text-secondary border-border/60'} ${!canEditSelectedRole || saving ? 'opacity-60 cursor-not-allowed' : ''}`}><input type="checkbox" checked={checked} disabled={!canEditSelectedRole || saving} onChange={() => toggleTeamPermission(permission.id)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" /><span className="tracking-tight truncate">{TEAM_PERMISSION_LABELS[permission.action]}</span></label>;
                    })}
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-surface border border-border/80 rounded-[10px] shadow-card overflow-hidden transition-all duration-[200ms]">
              <div className="w-full flex items-center justify-between px-4 py-3 bg-surface">
                <button type="button" onClick={() => setBusinessProfileExpanded((current) => !current)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left select-none" aria-expanded={businessProfileExpanded}>
                  <ChevronRight className={`w-4 h-4 text-text-secondary transition-transform ${businessProfileExpanded ? 'rotate-90' : ''}`} />
                  <span className="text-[13px] font-semibold text-text-primary uppercase tracking-[0.02em]">BUSINESS PROFILE</span>
                </button>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-text-secondary">{selectedBusinessProfileCount} / {businessProfilePermissionIds.length} granted</span>
                  <label className="flex items-center gap-2 text-[12px] text-text-secondary whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                    <input ref={businessProfileSelectAllRef} type="checkbox" checked={allBusinessProfileSelected} disabled={!canEditSelectedRole || saving || businessProfilePermissionIds.length === 0} onChange={toggleAllBusinessProfilePermissions} className="h-4 w-4 accent-[var(--accent)]" aria-label="Select all business profile permissions" />
                    Select All
                  </label>
                </div>
              </div>
              <div className="accordion-grid" data-expanded={businessProfileExpanded}>
                <div className="overflow-hidden">
                  <div className="p-4 border-t border-border/60 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {BUSINESS_PROFILE_PERMISSION_ACTIONS.map((action) => businessProfilePermissionActions.find((permission) => permission.action === action)).filter(Boolean).map((permission: any) => {
                      const checked = rolePermissionIds.has(permission.id);
                      return <label key={permission.id} className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-[12px] border cursor-pointer ${checked ? 'bg-accent/10 text-accent border-accent/25 font-medium' : 'bg-black/[0.02] dark:bg-white/[0.02] text-text-secondary border-border/60'} ${!canEditSelectedRole || saving ? 'opacity-60 cursor-not-allowed' : ''}`}><input type="checkbox" checked={checked} disabled={!canEditSelectedRole || saving} onChange={() => toggleBusinessProfilePermission(permission.id)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" /><span className="tracking-tight truncate">{BUSINESS_PROFILE_PERMISSION_LABELS[permission.action]}</span></label>;
                    })}
                  </div>
                </div>
              </div>
            </div>
            <div className="bg-surface border border-border/80 rounded-[10px] shadow-card overflow-hidden transition-all duration-[200ms]">
              <div className="w-full flex items-center justify-between px-4 py-3 bg-surface">
                <button type="button" onClick={() => setRoleAccessExpanded((current) => !current)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left select-none" aria-expanded={roleAccessExpanded}>
                  <ChevronRight className={`w-4 h-4 text-text-secondary transition-transform ${roleAccessExpanded ? 'rotate-90' : ''}`} />
                  <span className="text-[13px] font-semibold text-text-primary uppercase tracking-[0.02em]">ROLES &amp; ACCESS</span>
                </button>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-black/5 dark:bg-white/10 text-text-secondary">{selectedRoleAccessCount} / {roleAccessPermissionIds.length} granted</span>
                  <label className="flex items-center gap-2 text-[12px] text-text-secondary whitespace-nowrap" onClick={(event) => event.stopPropagation()}>
                    <input ref={roleAccessSelectAllRef} type="checkbox" checked={allRoleAccessSelected} disabled={!canEditSelectedRole || saving || roleAccessPermissionIds.length === 0} onChange={toggleAllRoleAccessPermissions} className="h-4 w-4 accent-[var(--accent)]" aria-label="Select all roles and access permissions" />
                    Select All
                  </label>
                </div>
              </div>
              <div className="accordion-grid" data-expanded={roleAccessExpanded}>
                <div className="overflow-hidden">
                  <div className="p-4 border-t border-border/60 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {ROLE_ACCESS_PERMISSION_ACTIONS.map((action) => roleAccessPermissionActions.find((permission) => permission.action === action)).filter(Boolean).map((permission: any) => {
                      const checked = rolePermissionIds.has(permission.id);
                      return <label key={permission.id} className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-[12px] border cursor-pointer ${checked ? 'bg-accent/10 text-accent border-accent/25 font-medium' : 'bg-black/[0.02] dark:bg-white/[0.02] text-text-secondary border-border/60'} ${!canEditSelectedRole || saving ? 'opacity-60 cursor-not-allowed' : ''}`}><input type="checkbox" checked={checked} disabled={!canEditSelectedRole || saving} onChange={() => toggleRoleAccessPermission(permission.id)} className="h-4 w-4 shrink-0 accent-[var(--accent)]" /><span className="tracking-tight truncate">{ROLE_ACCESS_PERMISSION_LABELS[permission.action]}</span></label>;
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
      <Modal
        isOpen={roleManagerOpen}
        onClose={() => setRoleManagerOpen(false)}
        title="Custom Roles"
        description="Manage predefined and business-specific roles."
        maxWidth="2xl"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-text-secondary">
              Predefined role changes affect every tenant using that role.
            </p>
            <Button
              size="sm"
              variant="primary"
              disabled={hasUnsavedChanges || roleFormSaving}
              icon={<Plus className="w-3.5 h-3.5" />}
              onClick={openCreateRole}
            >
              Add Role
            </Button>
          </div>
          <div className="max-h-[55vh] space-y-2 overflow-y-auto overscroll-contain pr-1">
            {roles.length === 0 ? (
              <div className="rounded-lg border border-border p-4 text-sm text-text-secondary">
                No roles are available.
              </div>
            ) : roles.map((role) => (
              <div
                key={role.id}
                className={`flex items-center gap-3 rounded-lg border p-3 ${
                  selectedRole?.id === role.id
                    ? 'border-accent/30 bg-accent/5'
                    : 'border-border bg-surface'
                }`}
              >
                <button
                  type="button"
                  disabled={saving || hasUnsavedChanges}
                  onClick={() => {
                    selectRole(role);
                    setRoleManagerOpen(false);
                  }}
                  className="min-w-0 flex-1 text-left disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span className="block truncate text-[13px] font-medium text-text-primary">
                    {formatRoleName(role.name)}
                  </span>
                  {role.description && (
                    <span className="block truncate text-xs text-text-secondary">
                      {role.description}
                    </span>
                  )}
                </button>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Edit ${formatRoleName(role.name)}`}
                    title="Edit role"
                    disabled={!canEditRole(role) || saving || hasUnsavedChanges}
                    onClick={() => openEditRole(role)}
                    className="rounded-md p-2 text-text-secondary hover:bg-black/5 hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40 dark:hover:bg-white/5"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${formatRoleName(role.name)}`}
                    title="Delete role"
                    disabled={!canEditRole(role) || saving || hasUnsavedChanges}
                    onClick={() => deleteRole(role)}
                    className="rounded-md p-2 text-text-secondary hover:bg-danger/10 hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Modal>
      <Modal
        isOpen={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        title={roleModalMode === 'create' ? 'Add Custom Role' : 'Edit Role'}
        description={
          roleModalMode === 'create'
            ? 'Create a business-specific role, then assign its permissions.'
            : editingRole?.isSystem
              ? 'Predefined role names are fixed; update the description and access permissions.'
              : 'Update this business-specific role.'
        }
      >
        <form onSubmit={saveRoleDetails} className="space-y-4">
          <Input
            label="Role name"
            value={roleForm.name}
            onChange={(event) => setRoleForm((current) => ({ ...current, name: event.target.value }))}
            disabled={roleModalMode === 'edit' && editingRole?.isSystem}
            required
            maxLength={100}
          />
          <label className="w-full flex flex-col gap-1 text-left text-xs font-medium text-text-secondary">
            Description
            <textarea
              value={roleForm.description}
              onChange={(event) =>
                setRoleForm((current) => ({ ...current, description: event.target.value }))
              }
              maxLength={500}
              rows={3}
              className="w-full p-2.5 text-xs bg-surface text-text-primary rounded-sm border border-border focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/35 resize-y"
            />
          </label>
          <div className="flex justify-end gap-2 border-t border-border pt-3">
            <Button type="button" size="sm" variant="secondary" onClick={() => setRoleModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" variant="primary" loading={roleFormSaving}>
              {roleModalMode === 'create' ? 'Create Role' : 'Save Role'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
