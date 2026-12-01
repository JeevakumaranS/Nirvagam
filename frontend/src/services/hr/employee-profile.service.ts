export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY' | 'ON_LEAVE';
export type LeaveType = 'CASUAL' | 'SICK' | 'EARNED' | 'UNPAID';
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface AttendanceRecord {
  id: string;
  date: string;
  checkIn: string;
  checkOut: string;
  hoursWorked: number;
  status: AttendanceStatus;
  branchName: string;
  note?: string;
}

export interface LeaveBalance {
  type: LeaveType;
  label: string;
  allocated: number;
  used: number;
}

export interface LeaveRequest {
  id: string;
  type: LeaveType;
  fromDate: string;
  toDate: string;
  days: number;
  reason: string;
  status: LeaveStatus;
  appliedAt: string;
}

export interface SalaryStructure {
  basic: number;
  hra: number;
  allowances: number;
  effectiveFrom: string;
  payCycle: 'MONTHLY' | 'BIWEEKLY';
  bankAccount: string;
  ifsc: string;
}

export interface SalaryPayout {
  id: string;
  month: string;
  gross: number;
  totalDeductions: number;
  netPaid: number;
  paidOn: string;
  status: 'PAID' | 'PROCESSED';
}

export interface PayrollComplianceConfig {
  enabled: boolean; // master toggle for separate configurable compliance feature set
  pfEnabled: boolean;
  pfEmployeeRate: number; // % of basic
  pfEmployerRate: number; // % of basic
  esiEnabled: boolean;
  esiEmployeeRate: number; // % of gross (if gross <= 21000)
  esiEmployerRate: number;
  esiWageCeiling: number;
  ptEnabled: boolean;
  ptAmount: number; // fixed monthly professional tax
  tdsEnabled: boolean;
  tdsRate: number; // % of gross
  lwfEnabled: boolean;
  lwfAmount: number;
}

export interface SalesCommissionConfig {
  enabled: boolean;
  ratePercent: number;
  monthlyTarget: number;
  bonusOnTarget: number;
}

export interface SalesCommissionEntry {
  id: string;
  period: string;
  salesAchieved: number;
  commissionEarned: number;
  status: 'PENDING' | 'PAID';
  paidOn?: string;
}

export interface PerformanceReview {
  id: string;
  period: string;
  rating: number; // 1-5
  reviewer: string;
  summary: string;
  goalsMetPercent: number;
  createdAt: string;
}

export interface EmployeeActivityItem {
  id: string;
  timestamp: string;
  category: 'AUTH' | 'SALES' | 'ATTENDANCE' | 'LEAVE' | 'PAYROLL' | 'BRANCH';
  action: string;
  detail: string;
}

export interface BranchAssignmentHistory {
  id: string;
  branchName: string;
  role: string;
  shift: string;
  effectiveFrom: string;
  assignedBy: string;
}

export interface EmployeeHRProfile {
  employeeId: string;
  attendance: AttendanceRecord[];
  leaveBalances: LeaveBalance[];
  leaveRequests: LeaveRequest[];
  salary: SalaryStructure;
  salaryPayouts: SalaryPayout[];
  compliance: PayrollComplianceConfig;
  commissionConfig: SalesCommissionConfig;
  commissionEntries: SalesCommissionEntry[];
  performanceScore: number;
  attendancePunctuality: number;
  customerRating: number;
  reviews: PerformanceReview[];
  activityLog: EmployeeActivityItem[];
  primaryBranchName: string;
  assignedBranches: string[];
  shiftName: string;
  branchHistory: BranchAssignmentHistory[];
}

const HR_STORAGE_KEY = 'nirvagam_employee_hr_v1';
const GLOBAL_COMPLIANCE_KEY = 'nirvagam_payroll_compliance_config_v1';

export const DEFAULT_COMPLIANCE_CONFIG: PayrollComplianceConfig = {
  enabled: true,
  pfEnabled: true,
  pfEmployeeRate: 12,
  pfEmployerRate: 12,
  esiEnabled: true,
  esiEmployeeRate: 0.75,
  esiEmployerRate: 3.25,
  esiWageCeiling: 21000,
  ptEnabled: true,
  ptAmount: 200,
  tdsEnabled: false,
  tdsRate: 5,
  lwfEnabled: false,
  lwfAmount: 20,
};

export function calculatePayrollBreakdown(
  salary: SalaryStructure,
  compliance: PayrollComplianceConfig,
) {
  const gross = Math.round((salary.basic + salary.hra + salary.allowances) * 100) / 100;
  if (!compliance.enabled) {
    return {
      gross,
      pfEmployee: 0,
      pfEmployer: 0,
      esiEmployee: 0,
      esiEmployer: 0,
      pt: 0,
      tds: 0,
      lwf: 0,
      totalDeductions: 0,
      netPay: gross,
    };
  }

  const pfEmployee = compliance.pfEnabled
    ? Math.round(((salary.basic * compliance.pfEmployeeRate) / 100) * 100) / 100
    : 0;
  const pfEmployer = compliance.pfEnabled
    ? Math.round(((salary.basic * compliance.pfEmployerRate) / 100) * 100) / 100
    : 0;
  const esiApplicable = compliance.esiEnabled && gross <= compliance.esiWageCeiling;
  const esiEmployee = esiApplicable
    ? Math.round(((gross * compliance.esiEmployeeRate) / 100) * 100) / 100
    : 0;
  const esiEmployer = esiApplicable
    ? Math.round(((gross * compliance.esiEmployerRate) / 100) * 100) / 100
    : 0;
  const pt = compliance.ptEnabled ? compliance.ptAmount : 0;
  const tds = compliance.tdsEnabled
    ? Math.round(((gross * compliance.tdsRate) / 100) * 100) / 100
    : 0;
  const lwf = compliance.lwfEnabled ? compliance.lwfAmount : 0;

  const totalDeductions = Math.round((pfEmployee + esiEmployee + pt + tds + lwf) * 100) / 100;
  const netPay = Math.max(0, Math.round((gross - totalDeductions) * 100) / 100);

  return {
    gross,
    pfEmployee,
    pfEmployer,
    esiEmployee,
    esiEmployer,
    pt,
    tds,
    lwf,
    totalDeductions,
    netPay,
  };
}

function hashSeed(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) % 10000;
  }
  return h;
}

function createSeedProfile(params: {
  employeeId: string;
  name: string;
  role?: string;
  branchName?: string;
  joiningDate?: string;
}): EmployeeHRProfile {
  const seed = hashSeed(params.employeeId + params.name);
  const branch = params.branchName || 'Chennai HQ';
  const isManager = (params.role || '').toLowerCase().includes('manager') || (params.role || '').toLowerCase().includes('owner');
  const basic = isManager ? 28000 + (seed % 5) * 2000 : 14000 + (seed % 4) * 1500;
  const hra = Math.round(basic * 0.4);
  const allowances = isManager ? 6000 : 3000;

  const globalCompliance = getGlobalComplianceConfig();
  const salary: SalaryStructure = {
    basic,
    hra,
    allowances,
    effectiveFrom: params.joiningDate ? params.joiningDate.slice(0, 10) : '2026-04-01',
    payCycle: 'MONTHLY',
    bankAccount: `XXXX${String(1000 + (seed % 8999))}`,
    ifsc: 'HDFC0001204',
  };
  const breakdown = calculatePayrollBreakdown(salary, globalCompliance);

  const today = new Date();
  const fmtDate = (daysAgo: number) => {
    const d = new Date(today);
    d.setDate(d.getDate() - daysAgo);
    return d.toISOString().slice(0, 10);
  };

  return {
    employeeId: params.employeeId,
    attendance: [
      { id: 'att-1', date: fmtDate(1), checkIn: '09:04', checkOut: '18:12', hoursWorked: 9.1, status: 'PRESENT', branchName: branch },
      { id: 'att-2', date: fmtDate(2), checkIn: '09:28', checkOut: '18:05', hoursWorked: 8.6, status: 'LATE', branchName: branch, note: 'Traffic delay' },
      { id: 'att-3', date: fmtDate(3), checkIn: '08:58', checkOut: '18:02', hoursWorked: 9.0, status: 'PRESENT', branchName: branch },
      { id: 'att-4', date: fmtDate(4), checkIn: '09:01', checkOut: '13:30', hoursWorked: 4.5, status: 'HALF_DAY', branchName: branch },
      { id: 'att-5', date: fmtDate(5), checkIn: '09:00', checkOut: '18:15', hoursWorked: 9.2, status: 'PRESENT', branchName: branch },
    ],
    leaveBalances: [
      { type: 'CASUAL', label: 'Casual Leave (CL)', allocated: 12, used: 2 },
      { type: 'SICK', label: 'Sick Leave (SL)', allocated: 8, used: 1 },
      { type: 'EARNED', label: 'Earned Leave (EL)', allocated: 15, used: 3 },
    ],
    leaveRequests: [
      {
        id: 'lv-1',
        type: 'CASUAL',
        fromDate: fmtDate(14),
        toDate: fmtDate(13),
        days: 2,
        reason: 'Family function',
        status: 'APPROVED',
        appliedAt: fmtDate(18),
      },
      {
        id: 'lv-2',
        type: 'SICK',
        fromDate: fmtDate(32),
        toDate: fmtDate(32),
        days: 1,
        reason: 'Fever',
        status: 'APPROVED',
        appliedAt: fmtDate(32),
      },
    ],
    salary,
    salaryPayouts: [
      {
        id: 'pay-1',
        month: 'Nov 2026',
        gross: breakdown.gross,
        totalDeductions: breakdown.totalDeductions,
        netPaid: breakdown.netPay,
        paidOn: '2026-11-30',
        status: 'PAID',
      },
      {
        id: 'pay-2',
        month: 'Oct 2026',
        gross: breakdown.gross,
        totalDeductions: breakdown.totalDeductions,
        netPaid: breakdown.netPay,
        paidOn: '2026-10-31',
        status: 'PAID',
      },
    ],
    compliance: { ...globalCompliance },
    commissionConfig: {
      enabled: true,
      ratePercent: isManager ? 1.5 : 2.0,
      monthlyTarget: isManager ? 500000 : 250000,
      bonusOnTarget: isManager ? 5000 : 2500,
    },
    commissionEntries: [
      {
        id: 'com-1',
        period: 'Nov 2026',
        salesAchieved: isManager ? 540000 : 275000,
        commissionEarned: isManager ? 8100 : 5500,
        status: 'PENDING',
      },
      {
        id: 'com-2',
        period: 'Oct 2026',
        salesAchieved: isManager ? 495000 : 240000,
        commissionEarned: isManager ? 7425 : 4800,
        status: 'PAID',
        paidOn: '2026-11-05',
      },
    ],
    performanceScore: 4.4,
    attendancePunctuality: 94,
    customerRating: 4.7,
    reviews: [
      {
        id: 'rev-1',
        period: 'Q3 2026',
        rating: 4.5,
        reviewer: 'Branch Owner',
        summary: 'Consistent billing accuracy, strong customer rapport, and timely closing.',
        goalsMetPercent: 96,
        createdAt: '2026-10-15',
      },
    ],
    activityLog: [
      {
        id: 'act-1',
        timestamp: `${fmtDate(0)} 09:15`,
        category: 'AUTH',
        action: 'Signed in to workspace',
        detail: `Session started at ${branch}`,
      },
      {
        id: 'act-2',
        timestamp: `${fmtDate(1)} 17:42`,
        category: 'SALES',
        action: 'Processed POS / Sales Invoice',
        detail: 'Completed customer checkout & GST billing',
      },
      {
        id: 'act-3',
        timestamp: `${fmtDate(1)} 09:04`,
        category: 'ATTENDANCE',
        action: 'Checked in',
        detail: `On-time check-in at ${branch}`,
      },
      {
        id: 'act-4',
        timestamp: `${fmtDate(14)} 10:20`,
        category: 'LEAVE',
        action: 'Leave approved',
        detail: '2 days Casual Leave approved',
      },
    ],
    primaryBranchName: branch,
    assignedBranches: [branch],
    shiftName: 'General Shift (09:00 – 18:00)',
    branchHistory: [
      {
        id: 'bh-1',
        branchName: branch,
        role: params.role || 'Staff Member',
        shift: 'General Shift (09:00 – 18:00)',
        effectiveFrom: params.joiningDate ? params.joiningDate.slice(0, 10) : '2026-04-01',
        assignedBy: 'Workspace Owner',
      },
    ],
  };
}

function loadAllProfiles(): Record<string, EmployeeHRProfile> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(HR_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, EmployeeHRProfile>) : {};
  } catch {
    return {};
  }
}

function saveAllProfiles(map: Record<string, EmployeeHRProfile>) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(HR_STORAGE_KEY, JSON.stringify(map));
}

export function getGlobalComplianceConfig(): PayrollComplianceConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_COMPLIANCE_CONFIG };
  try {
    const raw = localStorage.getItem(GLOBAL_COMPLIANCE_KEY);
    return raw
      ? { ...DEFAULT_COMPLIANCE_CONFIG, ...(JSON.parse(raw) as Partial<PayrollComplianceConfig>) }
      : { ...DEFAULT_COMPLIANCE_CONFIG };
  } catch {
    return { ...DEFAULT_COMPLIANCE_CONFIG };
  }
}

export function saveGlobalComplianceConfig(config: PayrollComplianceConfig) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(GLOBAL_COMPLIANCE_KEY, JSON.stringify(config));
}

export const employeeProfileService = {
  getProfile(params: {
    employeeId: string;
    name: string;
    role?: string;
    branchName?: string;
    joiningDate?: string;
  }): EmployeeHRProfile {
    const all = loadAllProfiles();
    if (all[params.employeeId]) {
      return all[params.employeeId];
    }
    const created = createSeedProfile(params);
    all[params.employeeId] = created;
    saveAllProfiles(all);
    return created;
  },

  updateProfile(employeeId: string, updater: (prev: EmployeeHRProfile) => EmployeeHRProfile): EmployeeHRProfile {
    const all = loadAllProfiles();
    const current = all[employeeId];
    if (!current) {
      throw new Error('Employee HR profile not initialized');
    }
    const next = updater(current);
    all[employeeId] = next;
    saveAllProfiles(all);
    return next;
  },
};
