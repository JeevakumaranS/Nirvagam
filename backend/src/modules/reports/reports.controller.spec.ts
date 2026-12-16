import { AuthUser } from '@nirvagam/shared';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

describe('ReportsController', () => {
  const getReportDataset = jest.fn();
  const getDashboardKpis = jest.fn();
  const controller = new ReportsController({
    getReportDataset,
    getDashboardKpis,
  } as unknown as ReportsService);

  beforeEach(() => {
    getReportDataset.mockReset();
    getDashboardKpis.mockReset();
  });

  it('loads the full business dataset for Head Office users', async () => {
    const user = {
      businessId: 'business-id',
      branchId: 'branch-id',
      isHeadOffice: true,
      roles: ['BUSINESS_OWNER'],
    } as AuthUser;

    await controller.getReportDataset(user);

    expect(getReportDataset).toHaveBeenCalledWith('business-id', undefined);
  });

  it('restricts non-Head-Office BUSINESS_OWNER to their assigned branch', async () => {
    const user = {
      businessId: 'business-id',
      branchId: 'branch-A',
      isHeadOffice: false,
      roles: ['BUSINESS_OWNER'],
    } as AuthUser;

    await controller.getReportDataset(user, 'branch-B');
    expect(getReportDataset).toHaveBeenLastCalledWith('business-id', 'branch-A');

    await controller.getDashboardKpis(user, 'month', undefined, undefined, undefined, 'ALL');
    expect(getDashboardKpis).toHaveBeenLastCalledWith('business-id', 'branch-A', {
      period: 'month',
      startDate: undefined,
      endDate: undefined,
      granularity: undefined,
    });
  });

  it('keeps report data scoped to the assigned branch for other users', async () => {
    const user = {
      businessId: 'business-id',
      branchId: 'branch-id',
      roles: ['BRANCH_MANAGER'],
    } as AuthUser;

    await controller.getReportDataset(user);

    expect(getReportDataset).toHaveBeenCalledWith('business-id', 'branch-id');
  });

  it('ignores tampered branchId query for branch users on getDashboardKpis', async () => {
    const userA = {
      id: 'user-a',
      businessId: 'business-id',
      branchId: 'branch-A',
      roles: ['BRANCH_MANAGER'],
    } as AuthUser;

    await controller.getDashboardKpis(userA, 'custom', '2026-11-01', '2026-11-30', 'daily', 'branch-B');

    expect(getDashboardKpis).toHaveBeenCalledWith(
      'business-id',
      'branch-A',
      {
        period: 'custom',
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        granularity: 'daily',
      },
    );
  });

  it('allows Head Office user to switch between ALL (consolidated) and a specific branch on getDashboardKpis', async () => {
    const owner = {
      id: 'owner-1',
      businessId: 'business-id',
      branchId: 'branch-A',
      isHeadOffice: true,
      roles: ['BUSINESS_OWNER'],
    } as AuthUser;

    await controller.getDashboardKpis(owner, 'month', undefined, undefined, undefined, 'ALL');
    expect(getDashboardKpis).toHaveBeenLastCalledWith('business-id', undefined, {
      period: 'month',
      startDate: undefined,
      endDate: undefined,
      granularity: undefined,
    });

    await controller.getDashboardKpis(owner, 'month', undefined, undefined, undefined, 'branch-B');
    expect(getDashboardKpis).toHaveBeenLastCalledWith('business-id', 'branch-B', {
      period: 'month',
      startDate: undefined,
      endDate: undefined,
      granularity: undefined,
    });
  });
});
