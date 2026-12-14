import { AuthUser } from '@nirvagam/shared';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

describe('ReportsController', () => {
  const getReportDataset = jest.fn();
  const controller = new ReportsController({
    getReportDataset,
  } as unknown as ReportsService);

  beforeEach(() => {
    getReportDataset.mockReset();
  });

  it('loads the full business dataset for business owners', async () => {
    const user = {
      businessId: 'business-id',
      branchId: 'branch-id',
      roles: ['BUSINESS_OWNER'],
    } as AuthUser;

    await controller.getReportDataset(user);

    expect(getReportDataset).toHaveBeenCalledWith('business-id', undefined);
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
});
