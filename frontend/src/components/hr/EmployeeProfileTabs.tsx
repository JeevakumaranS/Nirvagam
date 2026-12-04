'use client';

import React, { useEffect, useState } from 'react';
import {
  AttendanceStatus,
  EmployeeHRProfile,
  LeaveType,
  PayrollComplianceConfig,
  calculatePayrollBreakdown,
  employeeProfileService,
  saveGlobalComplianceConfig,
} from '@/services/hr/employee-profile.service';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CalendarPicker } from '@/components/ui/calendar-picker';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/components/ui/toast';
import {
  Activity,
  Award,
  Building2,
  CalendarCheck,
  CalendarOff,
  Check,
  IndianRupee,
  Percent,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';

type ProfileTab =
  | 'overview'
  | 'attendance'
  | 'leaves'
  | 'salary'
  | 'commission'
  | 'performance'
  | 'activity'
  | 'branches';

interface EmployeeProfileTabsProps {
  member: {
    id: string;
    name: string;
    role?: string | null;
    designation?: string | null;
    branchName?: string | null;
    joiningDate?: string | null;
  };
  availableBranches: string[];
  overviewContent: React.ReactNode;
}

const fmtINR = (n: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(n || 0);

export function EmployeeProfileTabs({
  member,
  availableBranches,
  overviewContent,
}: EmployeeProfileTabsProps) {
  const { toast } = useToast();
  const [tab, setTab] = useState<ProfileTab>('overview');
  const [profile, setProfile] = useState<EmployeeHRProfile | null>(null);

  // Attendance quick punch
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('PRESENT');
  const [attIn, setAttIn] = useState('09:00');
  const [attOut, setAttOut] = useState('18:00');

  // Leave form
  const [leaveType, setLeaveType] = useState<LeaveType>('CASUAL');
  const [leaveFrom, setLeaveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [leaveTo, setLeaveTo] = useState(new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState('');

  // Salary edit
  const [editingSalary, setEditingSalary] = useState(false);
  const [basicInput, setBasicInput] = useState('');
  const [hraInput, setHraInput] = useState('');
  const [allowancesInput, setAllowancesInput] = useState('');

  // Review form
  const [revPeriod, setRevPeriod] = useState('Q4 2026');
  const [revRating, setRevRating] = useState('4.5');
  const [revGoals, setRevGoals] = useState('95');
  const [revSummary, setRevSummary] = useState('');

  // Activity filter
  const [actFilter, setActFilter] = useState<string>('ALL');

  // Branch transfer
  const [transferBranch, setTransferBranch] = useState(member.branchName || availableBranches[0] || 'Chennai HQ');
  const [shiftInput, setShiftInput] = useState('General Shift (09:00 – 18:00)');

  useEffect(() => {
    setTab('overview');
    const loaded = employeeProfileService.getProfile({
      employeeId: member.id,
      name: member.name,
      role: (member.designation || member.role) ?? undefined,
      branchName: member.branchName ?? undefined,
      joiningDate: member.joiningDate ?? undefined,
    });
    setProfile(loaded);
    setBasicInput(String(loaded.salary.basic));
    setHraInput(String(loaded.salary.hra));
    setAllowancesInput(String(loaded.salary.allowances));
    setTransferBranch(loaded.primaryBranchName);
    setShiftInput(loaded.shiftName);
  }, [member.id, member.name, member.role, member.designation, member.branchName, member.joiningDate]);

  if (!profile) return null;

  const update = (fn: (prev: EmployeeHRProfile) => EmployeeHRProfile) => {
    const next = employeeProfileService.updateProfile(member.id, fn);
    setProfile(next);
    return next;
  };

  const breakdown = calculatePayrollBreakdown(profile.salary, profile.compliance);

  const tabs: Array<{ id: ProfileTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'overview', label: 'Overview', icon: User },
    { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
    { id: 'leaves', label: 'Leaves', icon: CalendarOff },
    { id: 'salary', label: 'Salary & Compliance', icon: IndianRupee },
    { id: 'commission', label: 'Commission', icon: Percent },
    { id: 'performance', label: 'Performance', icon: Award },
    { id: 'activity', label: 'Activity Log', icon: Activity },
    { id: 'branches', label: 'Branch Assignment', icon: Building2 },
  ];

  const handleMarkAttendance = () => {
    const today = new Date().toISOString().slice(0, 10);
    update((p) => ({
      ...p,
      attendance: [
        {
          id: `att-${Date.now()}`,
          date: today,
          checkIn: attIn,
          checkOut: attOut,
          hoursWorked: attStatus === 'HALF_DAY' ? 4.5 : attStatus === 'ABSENT' ? 0 : 9,
          status: attStatus,
          branchName: p.primaryBranchName,
        },
        ...p.attendance,
      ],
      activityLog: [
        {
          id: `act-${Date.now()}`,
          timestamp: `${today} ${attIn}`,
          category: 'ATTENDANCE',
          action: `Marked ${attStatus}`,
          detail: `${attIn} - ${attOut} at ${p.primaryBranchName}`,
        },
        ...p.activityLog,
      ],
    }));
    toast({ type: 'success', title: 'Attendance recorded' });
  };

  const handleApplyLeave = () => {
    if (!leaveReason.trim()) {
      toast({ type: 'error', title: 'Enter leave reason' });
      return;
    }
    const d1 = new Date(leaveFrom);
    const d2 = new Date(leaveTo);
    const days = Math.max(1, Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24)) + 1);
    update((p) => ({
      ...p,
      leaveRequests: [
        {
          id: `lv-${Date.now()}`,
          type: leaveType,
          fromDate: leaveFrom,
          toDate: leaveTo,
          days,
          reason: leaveReason.trim(),
          status: 'PENDING',
          appliedAt: new Date().toISOString().slice(0, 10),
        },
        ...p.leaveRequests,
      ],
      activityLog: [
        {
          id: `act-${Date.now()}`,
          timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
          category: 'LEAVE',
          action: `Applied ${leaveType} leave`,
          detail: `${days} day(s): ${leaveFrom} to ${leaveTo}`,
        },
        ...p.activityLog,
      ],
    }));
    setLeaveReason('');
    toast({ type: 'success', title: 'Leave request submitted' });
  };

  const handleLeaveDecision = (id: string, decision: 'APPROVED' | 'REJECTED') => {
    update((p) => {
      const req = p.leaveRequests.find((r) => r.id === id);
      const balances =
        decision === 'APPROVED' && req
          ? p.leaveBalances.map((b) =>
              b.type === req.type ? { ...b, used: b.used + req.days } : b,
            )
          : p.leaveBalances;
      return {
        ...p,
        leaveBalances: balances,
        leaveRequests: p.leaveRequests.map((r) =>
          r.id === id ? { ...r, status: decision } : r,
        ),
        activityLog: [
          {
            id: `act-${Date.now()}`,
            timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
            category: 'LEAVE',
            action: `Leave ${decision.toLowerCase()}`,
            detail: req ? `${req.type} (${req.days}d)` : id,
          },
          ...p.activityLog,
        ],
      };
    });
    toast({ type: 'success', title: `Leave ${decision.toLowerCase()}` });
  };

  const updateCompliance = (patch: Partial<PayrollComplianceConfig>) => {
    const nextComp = { ...profile.compliance, ...patch };
    saveGlobalComplianceConfig(nextComp);
    update((p) => ({
      ...p,
      compliance: nextComp,
      activityLog: [
        {
          id: `act-${Date.now()}`,
          timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
          category: 'PAYROLL',
          action: 'Updated Payroll Compliance settings',
          detail: `Statutory compliance ${nextComp.enabled ? 'enabled' : 'disabled'}`,
        },
        ...p.activityLog,
      ],
    }));
  };

  const branchChoices = Array.from(
    new Set([...availableBranches, ...profile.assignedBranches, profile.primaryBranchName].filter(Boolean)),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 border-b border-border pb-3">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                active
                  ? 'bg-accent text-white shadow-xs'
                  : 'bg-surface-secondary/70 text-text-secondary hover:text-text-primary'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'overview' && overviewContent}

      {tab === 'attendance' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[11px] text-text-secondary">Present</div>
              <div className="text-base font-bold text-emerald-600">
                {profile.attendance.filter((a) => a.status === 'PRESENT').length}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[11px] text-text-secondary">Late / Half-Day</div>
              <div className="text-base font-bold text-amber-600">
                {profile.attendance.filter((a) => a.status === 'LATE' || a.status === 'HALF_DAY').length}
              </div>
            </div>
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[11px] text-text-secondary">Punctuality</div>
              <div className="text-base font-bold text-accent">{profile.attendancePunctuality}%</div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface-secondary/30 p-3 space-y-2.5">
            <div className="text-xs font-semibold text-text-primary">Mark Today&apos;s Attendance</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <select
                value={attStatus}
                onChange={(e) => setAttStatus(e.target.value as AttendanceStatus)}
                className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text-primary"
              >
                <option value="PRESENT">Present</option>
                <option value="LATE">Late</option>
                <option value="HALF_DAY">Half Day</option>
                <option value="ABSENT">Absent</option>
                <option value="ON_LEAVE">On Leave</option>
              </select>
              <Input type="time" value={attIn} onChange={(e) => setAttIn(e.target.value)} />
              <Input type="time" value={attOut} onChange={(e) => setAttOut(e.target.value)} />
              <Button type="button" size="sm" onClick={handleMarkAttendance}>
                Save Punch
              </Button>
            </div>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border bg-surface text-xs">
            {profile.attendance.map((rec) => (
              <div key={rec.id} className="flex items-center justify-between px-3 py-2.5">
                <div>
                  <span className="font-mono font-semibold text-text-primary">{rec.date}</span>
                  <span className="ml-2 text-text-secondary">
                    {rec.checkIn} – {rec.checkOut} ({rec.hoursWorked}h)
                  </span>
                </div>
                <Badge
                  size="sm"
                  variant={
                    rec.status === 'PRESENT'
                      ? 'success'
                      : rec.status === 'ABSENT'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {rec.status}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'leaves' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {profile.leaveBalances.map((lb) => (
              <div key={lb.type} className="rounded-lg border border-border bg-surface p-3">
                <div className="text-[11px] font-medium text-text-secondary">{lb.label}</div>
                <div className="mt-1 flex items-baseline justify-between">
                  <span className="text-base font-bold text-text-primary">
                    {Math.max(0, lb.allocated - lb.used)} left
                  </span>
                  <span className="text-[11px] text-text-tertiary">
                    {lb.used}/{lb.allocated} used
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-border bg-surface-secondary/30 p-3 space-y-2.5">
            <div className="text-xs font-semibold text-text-primary">Apply / Record Leave</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                className="rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs text-text-primary"
              >
                <option value="CASUAL">Casual Leave</option>
                <option value="SICK">Sick Leave</option>
                <option value="EARNED">Earned Leave</option>
                <option value="UNPAID">Unpaid Leave</option>
              </select>
              <CalendarPicker
                mode="range"
                from={leaveFrom}
                to={leaveTo}
                onChange={({ from, to }) => {
                  setLeaveFrom(from);
                  setLeaveTo(to);
                }}
                aria-label="Leave date range"
              />
            </div>
            <div className="flex gap-2">
              <Input
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="Reason for leave..."
              />
              <Button type="button" size="sm" onClick={handleApplyLeave}>
                Submit
              </Button>
            </div>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border bg-surface text-xs">
            {profile.leaveRequests.map((lv) => (
              <div key={lv.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
                <div>
                  <div className="font-semibold text-text-primary">
                    {lv.type} • {lv.days} day(s)
                  </div>
                  <div className="text-text-secondary">
                    {lv.fromDate} → {lv.toDate} • {lv.reason}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Badge
                    size="sm"
                    variant={
                      lv.status === 'APPROVED'
                        ? 'success'
                        : lv.status === 'REJECTED'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {lv.status}
                  </Badge>
                  {lv.status === 'PENDING' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleLeaveDecision(lv.id, 'APPROVED')}
                        className="rounded p-1 text-emerald-600 hover:bg-emerald-500/10"
                        title="Approve"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLeaveDecision(lv.id, 'REJECTED')}
                        className="rounded p-1 text-rose-500 hover:bg-rose-500/10"
                        title="Reject"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'salary' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-bold text-text-primary">Monthly Salary Structure</div>
                <div className="text-[11px] text-text-secondary">
                  Bank: {profile.salary.bankAccount} ({profile.salary.ifsc}) • Effective{' '}
                  {profile.salary.effectiveFrom}
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  if (editingSalary) {
                    update((p) => ({
                      ...p,
                      salary: {
                        ...p.salary,
                        basic: Math.max(0, Number(basicInput || 0)),
                        hra: Math.max(0, Number(hraInput || 0)),
                        allowances: Math.max(0, Number(allowancesInput || 0)),
                      },
                    }));
                    toast({ type: 'success', title: 'Salary structure updated' });
                  }
                  setEditingSalary(!editingSalary);
                }}
              >
                {editingSalary ? 'Save Structure' : 'Edit Salary'}
              </Button>
            </div>

            {editingSalary ? (
              <div className="grid grid-cols-3 gap-2">
                <Input
                  label="Basic (₹)"
                  type="number"
                  value={basicInput}
                  onChange={(e) => setBasicInput(e.target.value)}
                />
                <Input
                  label="HRA (₹)"
                  type="number"
                  value={hraInput}
                  onChange={(e) => setHraInput(e.target.value)}
                />
                <Input
                  label="Allowances (₹)"
                  type="number"
                  value={allowancesInput}
                  onChange={(e) => setAllowancesInput(e.target.value)}
                />
              </div>
            ) : (
              <div className="grid grid-cols-4 gap-2 text-xs">
                <div>
                  <span className="text-text-secondary block">Basic</span>
                  <strong className="font-mono">{fmtINR(profile.salary.basic)}</strong>
                </div>
                <div>
                  <span className="text-text-secondary block">HRA</span>
                  <strong className="font-mono">{fmtINR(profile.salary.hra)}</strong>
                </div>
                <div>
                  <span className="text-text-secondary block">Allowances</span>
                  <strong className="font-mono">{fmtINR(profile.salary.allowances)}</strong>
                </div>
                <div>
                  <span className="text-text-secondary block">Gross Pay</span>
                  <strong className="font-mono text-accent">{fmtINR(breakdown.gross)}</strong>
                </div>
              </div>
            )}
          </div>

          {/* Separate Configurable Feature Set: Payroll Compliance & Statutory Deductions */}
          <div className="rounded-xl border border-accent/30 bg-accent/5 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-accent" />
                <div>
                  <div className="text-xs font-bold text-text-primary">
                    Payroll Compliance &amp; Statutory Deductions
                  </div>
                  <div className="text-[11px] text-text-secondary">
                    Separate configurable feature set (PF, ESI, PT, TDS, LWF)
                  </div>
                </div>
              </div>
              <Switch
                checked={profile.compliance.enabled}
                onChange={(checked) => updateCompliance({ enabled: checked })}
              />
            </div>

            {profile.compliance.enabled ? (
              <div className="space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-2">
                    <span>PF ({profile.compliance.pfEmployeeRate}% Basic)</span>
                    <input
                      type="checkbox"
                      checked={profile.compliance.pfEnabled}
                      onChange={(e) => updateCompliance({ pfEnabled: e.target.checked })}
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-2">
                    <span>ESI ({profile.compliance.esiEmployeeRate}% ≤ ₹21k)</span>
                    <input
                      type="checkbox"
                      checked={profile.compliance.esiEnabled}
                      onChange={(e) => updateCompliance({ esiEnabled: e.target.checked })}
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-2">
                    <span>Prof. Tax ({fmtINR(profile.compliance.ptAmount)})</span>
                    <input
                      type="checkbox"
                      checked={profile.compliance.ptEnabled}
                      onChange={(e) => updateCompliance({ ptEnabled: e.target.checked })}
                    />
                  </label>
                  <label className="flex items-center justify-between rounded-lg border border-border bg-surface px-2.5 py-2">
                    <span>TDS ({profile.compliance.tdsRate}% Gross)</span>
                    <input
                      type="checkbox"
                      checked={profile.compliance.tdsEnabled}
                      onChange={(e) => updateCompliance({ tdsEnabled: e.target.checked })}
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2">
                  <span className="text-text-secondary">
                    Statutory Deductions: <strong className="text-rose-500">-{fmtINR(breakdown.totalDeductions)}</strong>
                  </span>
                  <span className="font-mono text-sm font-bold text-emerald-600">
                    Net Take-Home: {fmtINR(breakdown.netPay)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-3 py-2 text-xs">
                <span className="text-text-secondary">Statutory deductions disabled</span>
                <span className="font-mono text-sm font-bold text-emerald-600">
                  Net Pay: {fmtINR(breakdown.gross)}
                </span>
              </div>
            )}

            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const monthLabel = new Date().toLocaleDateString('en-IN', {
                    month: 'short',
                    year: 'numeric',
                  });
                  update((p) => ({
                    ...p,
                    salaryPayouts: [
                      {
                        id: `pay-${Date.now()}`,
                        month: monthLabel,
                        gross: breakdown.gross,
                        totalDeductions: breakdown.totalDeductions,
                        netPaid: breakdown.netPay,
                        paidOn: new Date().toISOString().slice(0, 10),
                        status: 'PAID',
                      },
                      ...p.salaryPayouts,
                    ],
                  }));
                  toast({ type: 'success', title: `Salary payout recorded (${fmtINR(breakdown.netPay)})` });
                }}
              >
                Record Monthly Payout
              </Button>
            </div>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border bg-surface text-xs">
            {profile.salaryPayouts.map((pay) => (
              <div key={pay.id} className="flex items-center justify-between px-3 py-2">
                <div>
                  <span className="font-semibold text-text-primary">{pay.month}</span>
                  <span className="ml-2 text-text-tertiary">Paid {pay.paidOn}</span>
                </div>
                <div className="font-mono">
                  <span className="text-text-secondary mr-2">Gross {fmtINR(pay.gross)}</span>
                  <strong className="text-emerald-600">{fmtINR(pay.netPaid)}</strong>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'commission' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-text-primary">Commission Rule</span>
              <Switch
                checked={profile.commissionConfig.enabled}
                onChange={(checked) =>
                  update((p) => ({
                    ...p,
                    commissionConfig: { ...p.commissionConfig, enabled: checked },
                  }))
                }
              />
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <span className="text-text-secondary block">Rate</span>
                <strong className="font-mono">{profile.commissionConfig.ratePercent}%</strong>
              </div>
              <div>
                <span className="text-text-secondary block">Monthly Target</span>
                <strong className="font-mono">{fmtINR(profile.commissionConfig.monthlyTarget)}</strong>
              </div>
              <div>
                <span className="text-text-secondary block">Target Bonus</span>
                <strong className="font-mono">{fmtINR(profile.commissionConfig.bonusOnTarget)}</strong>
              </div>
            </div>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border bg-surface text-xs">
            {profile.commissionEntries.map((c) => (
              <div key={c.id} className="flex items-center justify-between px-3 py-2.5">
                <div>
                  <div className="font-semibold text-text-primary">{c.period}</div>
                  <div className="text-text-secondary">
                    Sales: {fmtINR(c.salesAchieved)} → Commission: <strong>{fmtINR(c.commissionEarned)}</strong>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge size="sm" variant={c.status === 'PAID' ? 'success' : 'warning'}>
                    {c.status}
                  </Badge>
                  {c.status === 'PENDING' && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        update((p) => ({
                          ...p,
                          commissionEntries: p.commissionEntries.map((x) =>
                            x.id === c.id
                              ? { ...x, status: 'PAID', paidOn: new Date().toISOString().slice(0, 10) }
                              : x,
                          ),
                        }));
                        toast({ type: 'success', title: 'Commission marked as paid' });
                      }}
                    >
                      Mark Paid
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'performance' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[11px] text-text-secondary">Overall Score</div>
              <div className="text-base font-bold text-accent">{profile.performanceScore} / 5</div>
            </div>
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[11px] text-text-secondary">Punctuality</div>
              <div className="text-base font-bold text-emerald-600">{profile.attendancePunctuality}%</div>
            </div>
            <div className="rounded-lg border border-border bg-surface p-2.5">
              <div className="text-[11px] text-text-secondary">Customer Rating</div>
              <div className="text-base font-bold text-text-primary">{profile.customerRating} ★</div>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-surface-secondary/30 p-3 space-y-2">
            <div className="text-xs font-semibold text-text-primary">Add Performance Review</div>
            <div className="grid grid-cols-3 gap-2">
              <Input value={revPeriod} onChange={(e) => setRevPeriod(e.target.value)} placeholder="Period" />
              <Input
                type="number"
                step="0.1"
                min="1"
                max="5"
                value={revRating}
                onChange={(e) => setRevRating(e.target.value)}
                placeholder="Rating (1-5)"
              />
              <Input
                type="number"
                value={revGoals}
                onChange={(e) => setRevGoals(e.target.value)}
                placeholder="Goals %"
              />
            </div>
            <div className="flex gap-2">
              <Input
                value={revSummary}
                onChange={(e) => setRevSummary(e.target.value)}
                placeholder="Appraisal notes & goals..."
              />
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  if (!revSummary.trim()) return;
                  const rating = Math.min(5, Math.max(1, Number(revRating || 4)));
                  update((p) => ({
                    ...p,
                    performanceScore: rating,
                    reviews: [
                      {
                        id: `rev-${Date.now()}`,
                        period: revPeriod,
                        rating,
                        reviewer: 'Manager',
                        summary: revSummary.trim(),
                        goalsMetPercent: Number(revGoals || 90),
                        createdAt: new Date().toISOString().slice(0, 10),
                      },
                      ...p.reviews,
                    ],
                  }));
                  setRevSummary('');
                  toast({ type: 'success', title: 'Performance review added' });
                }}
              >
                Add
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            {profile.reviews.map((r) => (
              <div key={r.id} className="rounded-xl border border-border bg-surface p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-text-primary">
                    {r.period} • {r.rating} ★ ({r.goalsMetPercent}% goals)
                  </span>
                  <span className="text-text-tertiary">{r.createdAt}</span>
                </div>
                <p className="text-text-secondary">{r.summary}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'activity' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'AUTH', 'SALES', 'ATTENDANCE', 'LEAVE', 'PAYROLL', 'BRANCH'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setActFilter(cat)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                  actFilter === cat
                    ? 'bg-accent text-white'
                    : 'bg-surface-secondary text-text-secondary'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="divide-y divide-border rounded-xl border border-border bg-surface text-xs">
            {profile.activityLog
              .filter((a) => actFilter === 'ALL' || a.category === actFilter)
              .map((act) => (
                <div key={act.id} className="flex items-start justify-between gap-2 px-3 py-2.5">
                  <div>
                    <div className="font-semibold text-text-primary">{act.action}</div>
                    <div className="text-text-secondary">{act.detail}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <Badge size="sm" variant="neutral">
                      {act.category}
                    </Badge>
                    <div className="mt-0.5 font-mono text-[10px] text-text-tertiary">
                      {act.timestamp}
                    </div>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {tab === 'branches' && (
        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3 text-xs">
            <div>
              <div className="font-bold text-text-primary">Primary Branch &amp; Shift</div>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <select
                  value={transferBranch}
                  onChange={(e) => setTransferBranch(e.target.value)}
                  className="rounded-lg border border-border bg-surface px-2.5 py-2 text-xs text-text-primary"
                >
                  {branchChoices.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                <Input value={shiftInput} onChange={(e) => setShiftInput(e.target.value)} />
              </div>
              <div className="mt-2 flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const today = new Date().toISOString().slice(0, 10);
                    update((p) => ({
                      ...p,
                      primaryBranchName: transferBranch,
                      shiftName: shiftInput,
                      assignedBranches: Array.from(new Set([transferBranch, ...p.assignedBranches])),
                      branchHistory: [
                        {
                          id: `bh-${Date.now()}`,
                          branchName: transferBranch,
                          role: member.designation || member.role || 'Staff',
                          shift: shiftInput,
                          effectiveFrom: today,
                          assignedBy: 'Admin',
                        },
                        ...p.branchHistory,
                      ],
                      activityLog: [
                        {
                          id: `act-${Date.now()}`,
                          timestamp: `${today} 12:00`,
                          category: 'BRANCH',
                          action: `Assigned to ${transferBranch}`,
                          detail: `Shift: ${shiftInput}`,
                        },
                        ...p.activityLog,
                      ],
                    }));
                    toast({ type: 'success', title: 'Branch assignment updated' });
                  }}
                >
                  Update Branch Assignment
                </Button>
              </div>
            </div>

            <div className="border-t border-border pt-2.5">
              <div className="mb-1.5 font-semibold text-text-secondary">
                Multi-Branch Access Permissions
              </div>
              <div className="flex flex-wrap gap-2">
                {branchChoices.map((b) => {
                  const hasAccess = profile.assignedBranches.includes(b);
                  return (
                    <button
                      key={b}
                      type="button"
                      onClick={() =>
                        update((p) => ({
                          ...p,
                          assignedBranches: hasAccess
                            ? p.assignedBranches.filter((x) => x !== b)
                            : [...p.assignedBranches, b],
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        hasAccess
                          ? 'border-accent bg-accent/10 text-accent'
                          : 'border-border bg-surface text-text-secondary'
                      }`}
                    >
                      {hasAccess ? '✓ ' : ''}
                      {b}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="divide-y divide-border rounded-xl border border-border bg-surface text-xs">
            {profile.branchHistory.map((bh) => (
              <div key={bh.id} className="flex items-center justify-between px-3 py-2">
                <div>
                  <div className="font-semibold text-text-primary">{bh.branchName}</div>
                  <div className="text-text-secondary">
                    {bh.role} • {bh.shift}
                  </div>
                </div>
                <span className="font-mono text-text-tertiary">{bh.effectiveFrom}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
