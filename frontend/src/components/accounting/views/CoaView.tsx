'use client';

import React, { useMemo, useState } from 'react';
import { AccountGroup, AccountType } from '@/services/accounting/types';
import { AccountingState } from '@/services/accounting/accounting.service';
import { apiFetch } from '@/lib/api';
import { AccountTree } from '../AccountTree';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { useToast } from '@/components/ui/toast';
import { Plus, Search, Download } from 'lucide-react';
import { exportToCsv } from '../format';

interface CoaViewProps {
  state: AccountingState;
  branchId: string;
  canManage: boolean;
  onRefresh: () => void;
  onOpenLedger: (accountId: string) => void;
}

const PRIMARY_ACCOUNT_GROUPS: AccountGroup[] = [
  { id: 'db-group-ASSET', name: 'Assets', type: 'ASSET', isSystem: true },
  { id: 'db-group-LIABILITY', name: 'Liabilities', type: 'LIABILITY', isSystem: true },
  { id: 'db-group-EQUITY', name: 'Equity', type: 'EQUITY', isSystem: true },
  { id: 'db-group-INCOME', name: 'Income', type: 'INCOME', isSystem: true },
  { id: 'db-group-EXPENSE', name: 'Expenses', type: 'EXPENSE', isSystem: true },
];

export function CoaView({ state, branchId, canManage, onRefresh, onOpenLedger }: CoaViewProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<AccountType | 'ALL'>('ALL');
  const [showNewAccount, setShowNewAccount] = useState(false);
  const [editingAccount, setEditingAccount] = useState<import('@/services/accounting/types').Account | null>(null);
  const accountGroups = PRIMARY_ACCOUNT_GROUPS;

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [groupId, setGroupId] = useState(accountGroups[0].id);
  const [openingBalance, setOpeningBalance] = useState('0');
  const [isBank, setIsBank] = useState(false);
  const [isCash, setIsCash] = useState(false);
  const [editCode, setEditCode] = useState('');
  const [editName, setEditName] = useState('');
  const [editGroupId, setEditGroupId] = useState(accountGroups[0].id);
  const [editIsBank, setEditIsBank] = useState(false);
  const [editIsCash, setEditIsCash] = useState(false);
  const duplicateCode = state.accounts.find(
    (account) => account.code.trim().toLowerCase() === code.trim().toLowerCase(),
  );

  const balances = useMemo(() => {
    const map = new Map<string, number>();
    const today = new Date().toISOString().slice(0, 10);
    for (const acc of state.accounts) map.set(acc.id, acc.balance ?? acc.openingBalance);
    return map;
  }, [state, branchId]);

  const handleCreateAccount = async () => {
    try {
      if (!code.trim()) throw new Error('Enter an account code');
      if (!name.trim()) throw new Error('Enter an account name');
      if (duplicateCode) {
        throw new Error(`Account code ${code.trim()} is already used by ${duplicateCode.name}. Use a different code.`);
      }
      const group = accountGroups.find((item) => item.id === groupId);
      if (!group) throw new Error('Select an account group');
      if (Number(openingBalance || 0) !== 0) throw new Error('Opening balances must be entered through Opening Balances');
      await apiFetch('/accounting/chart-of-accounts', { method: 'POST', body: JSON.stringify({ code, name, group: group.type, isBank, isCash }) });
      toast({ title: 'Account created', type: 'success' });
      setShowNewAccount(false);
      setCode('');
      setName('');
      setOpeningBalance('0');
      onRefresh();
    } catch (err) {
      toast({
        title: 'Error',
        message: err instanceof Error ? err.message : 'Unable to create account',
        type: 'error',
      });
    }
  };

  const handleToggle = async (id: string, active: boolean) => {
    try {
      await apiFetch(`/accounting/chart-of-accounts/${id}/${active ? 'deactivate' : 'activate'}`, { method: 'POST' });
      toast({ title: 'Account status updated', type: 'success' });
      onRefresh();
    } catch (err) {
      toast({
        title: 'Blocked',
        message: err instanceof Error ? err.message : 'Action not allowed',
        type: 'error',
      });
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Delete this account? Only unused non-system accounts can be deleted.')) {
      return;
    }
    try {
      await apiFetch(`/accounting/chart-of-accounts/${id}`, { method: 'DELETE' });
      toast({ title: 'Account deleted', type: 'success' });
      onRefresh();
    } catch (err) {
      toast({
        title: 'Cannot Delete',
        message: err instanceof Error ? err.message : 'Action not allowed',
        type: 'error',
      });
    }
  };

  const openEditAccount = (account: import('@/services/accounting/types').Account) => {
    setEditingAccount(account);
    setEditCode(account.code);
    setEditName(account.name);
    setEditGroupId(accountGroups.find((group) => group.type === account.type)?.id || accountGroups[0].id);
    setEditIsBank(Boolean(account.isBank));
    setEditIsCash(Boolean(account.isCash));
  };

  const handleEditAccount = async () => {
    if (!editingAccount) return;
    try {
      if (!editCode.trim()) throw new Error('Enter an account code');
      if (!editName.trim()) throw new Error('Enter an account name');
      const duplicate = state.accounts.find((account) => account.id !== editingAccount.id && account.code.trim().toLowerCase() === editCode.trim().toLowerCase());
      if (duplicate) throw new Error(`Account code ${editCode.trim()} is already used by ${duplicate.name}`);
      const group = accountGroups.find((item) => item.id === editGroupId);
      if (!group) throw new Error('Select an account group');
      await apiFetch(`/accounting/chart-of-accounts/${editingAccount.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ code: editCode, name: editName, group: group.type, isBank: editIsBank, isCash: editIsCash }),
      });
      toast({ title: 'Account updated', type: 'success' });
      setEditingAccount(null);
      onRefresh();
    } catch (err) {
      toast({ title: 'Unable to update account', message: err instanceof Error ? err.message : 'Request failed', type: 'error' });
    }
  };

  return (
    <div className="space-y-4">
      <div className="accounting-action-bar justify-between">
        <div>
          <h2 className="text-lg font-bold text-text-primary">Chart of Accounts</h2>
          <p className="text-xs text-text-secondary">
              5 protected top-level types • {accountGroups.length} account groups •{' '}
            {state.accounts.length} ledger accounts
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
        onClick={() =>
              exportToCsv(
                'chart-of-accounts.csv',
                ['Code', 'Name', 'Group', 'Type', 'Normal Balance', 'Closing Balance', 'Active'],
                state.accounts.map((a) => [
                  a.code,
                  a.name,
                  a.groupName,
                  a.type,
                  a.normalBalance,
                  balances.get(a.id) ?? a.openingBalance,
                  a.isActive ? 'Yes' : 'No',
                ]),
              )
            }
          >
            <Download className="mr-1.5 h-4 w-4" /> Export CSV
          </Button>
          {canManage && (
            <>
              <Button type="button" size="sm" onClick={() => setShowNewAccount(true)}>
                <Plus className="mr-1.5 h-4 w-4" /> New Account
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-text-tertiary" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search code, name, or group..."
            className="pl-9"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as AccountType | 'ALL')}
          className="accounting-native-select rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
        >
          <option value="ALL">All Types</option>
          <option value="ASSET">Assets</option>
          <option value="LIABILITY">Liabilities</option>
          <option value="EQUITY">Equity</option>
          <option value="INCOME">Income</option>
          <option value="EXPENSE">Expenses</option>
        </select>
      </div>

      <AccountTree
            groups={accountGroups}
        accounts={state.accounts}
        balances={balances}
        search={search}
        typeFilter={typeFilter}
        canManage={canManage}
        onToggleActive={(id) => {
          const account = state.accounts.find((item) => item.id === id);
          void handleToggle(id, Boolean(account?.isActive));
        }}
        onDelete={handleDelete}
        onViewLedger={onOpenLedger}
        onEditAccount={openEditAccount}
      />

      <Modal
        isOpen={showNewAccount}
        onClose={() => setShowNewAccount(false)}
        title="New Ledger Account"
        maxWidth="md"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-text-secondary">Code *</label>
              <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="5400" />
              {duplicateCode && (
                <p className="mt-1 text-xs text-danger">
                  Already used by {duplicateCode.name}. Choose another code.
                </p>
              )}
            </div>
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-text-secondary">
                Account Name *
              </label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Packaging Materials"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Account Group *
            </label>
            <select
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              className="accounting-native-select w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            >
              {accountGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} ({g.type})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Opening Balance (₹)
            </label>
            <Input
              type="number"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
            />
          </div>
          <div className="flex items-center gap-4 text-xs text-text-secondary">
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={isBank} onChange={(e) => setIsBank(e.target.checked)} />
              Bank Account
            </label>
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={isCash} onChange={(e) => setIsCash(e.target.checked)} />
              Cash Account
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setShowNewAccount(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleCreateAccount} disabled={!code.trim() || !name.trim() || Boolean(duplicateCode)}>
              Create Account
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(editingAccount)}
        onClose={() => setEditingAccount(null)}
        title="Edit Ledger Account"
        maxWidth="md"
      >
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-text-secondary">Code *</label>
              <Input value={editCode} disabled={Boolean(editingAccount?.isSystem)} onChange={(e) => setEditCode(e.target.value)} />
            </div>
            <div className="col-span-2">
              <label className="mb-1 block text-xs font-medium text-text-secondary">Account Name *</label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">Account Group *</label>
            <select
              value={editGroupId}
              disabled={Boolean(editingAccount?.isSystem)}
              onChange={(e) => setEditGroupId(e.target.value)}
              className="accounting-native-select w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary disabled:opacity-50"
            >
              {accountGroups.map((group) => <option key={group.id} value={group.id}>{group.name} ({group.type})</option>)}
            </select>
          </div>
          <div className="flex items-center gap-4 text-xs text-text-secondary">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={editIsBank} onChange={(e) => setEditIsBank(e.target.checked)} /> Bank Account</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={editIsCash} onChange={(e) => setEditIsCash(e.target.checked)} /> Cash Account</label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setEditingAccount(null)}>Cancel</Button>
            <Button type="button" onClick={handleEditAccount}>Save Changes</Button>
          </div>
        </div>
      </Modal>

    </div>
  );
}
