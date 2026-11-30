'use client';

import React, { useMemo, useState } from 'react';
import { AccountType } from '@/services/accounting/types';
import { AccountingState, accountingService } from '@/services/accounting/accounting.service';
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

export function CoaView({ state, branchId, canManage, onRefresh, onOpenLedger }: CoaViewProps) {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<AccountType | 'ALL'>('ALL');
  const [showNewAccount, setShowNewAccount] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [groupId, setGroupId] = useState(state.accountGroups[0]?.id || '');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [isBank, setIsBank] = useState(false);
  const [isCash, setIsCash] = useState(false);

  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupType, setNewGroupType] = useState<AccountType>('EXPENSE');

  const balances = useMemo(() => {
    const map = new Map<string, number>();
    const today = new Date().toISOString().slice(0, 10);
    for (const acc of state.accounts) {
      const gl = accountingService.getGeneralLedger(acc.id, '2026-04-01', today, branchId);
      map.set(acc.id, gl.closingBalance);
    }
    return map;
  }, [state, branchId]);

  const handleCreateAccount = () => {
    try {
      accountingService.createAccount({
        code,
        name,
        groupId,
        openingBalance: Number(openingBalance || 0),
        isBank,
        isCash,
      });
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

  const handleCreateGroup = () => {
    try {
      accountingService.createAccountGroup(newGroupName, newGroupType);
      toast({ title: 'Account group created', type: 'success' });
      setShowNewGroup(false);
      setNewGroupName('');
      onRefresh();
    } catch (err) {
      toast({
        title: 'Error',
        message: err instanceof Error ? err.message : 'Unable to create group',
        type: 'error',
      });
    }
  };

  const handleToggle = (id: string) => {
    try {
      accountingService.toggleAccountActive(id);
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

  const handleDelete = (id: string) => {
    if (!window.confirm('Delete this account? Only unused non-system accounts can be deleted.')) {
      return;
    }
    try {
      accountingService.deleteAccount(id);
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-text-primary">Chart of Accounts</h2>
          <p className="text-xs text-text-secondary">
            5 protected top-level types • {state.accountGroups.length} account groups •{' '}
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
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowNewGroup(true)}
              >
                <Plus className="mr-1.5 h-4 w-4" /> New Group
              </Button>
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
          className="rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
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
        groups={state.accountGroups}
        accounts={state.accounts}
        balances={balances}
        search={search}
        typeFilter={typeFilter}
        canManage={canManage}
        onToggleActive={handleToggle}
        onDelete={handleDelete}
        onViewLedger={onOpenLedger}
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
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            >
              {state.accountGroups.map((g) => (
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
            <Button type="button" onClick={handleCreateAccount}>
              Create Account
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={showNewGroup}
        onClose={() => setShowNewGroup(false)}
        title="New Account Group"
        maxWidth="sm"
      >
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">Group Name *</label>
            <Input
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="e.g. Digital Marketing"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-text-secondary">
              Top-Level Type *
            </label>
            <select
              value={newGroupType}
              onChange={(e) => setNewGroupType(e.target.value as AccountType)}
              className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-text-primary"
            >
              <option value="ASSET">Asset</option>
              <option value="LIABILITY">Liability</option>
              <option value="INCOME">Income</option>
              <option value="EXPENSE">Expense</option>
              <option value="EQUITY">Equity</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setShowNewGroup(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleCreateGroup}>
              Create Group
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
