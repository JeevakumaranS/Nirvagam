import { ForbiddenException } from '@nestjs/common';
import { AuthUser } from '@nirvagam/shared';
import { AccountingController } from './accounting.controller';

describe('AccountingController manual transaction mutations', () => {
  it('allows a business owner to edit manual transactions and delete categories', async () => {
    const accountingService = {
      updateExpenseTransaction: jest.fn().mockResolvedValue({ id: 'expense-1' }),
      deleteExpenseTransaction: jest.fn().mockResolvedValue({ deleted: true }),
      deleteAccount: jest.fn().mockResolvedValue({ deleted: true }),
    };
    const controller = new AccountingController(accountingService as any);
    const user = {
      id: 'owner-1',
      email: 'owner@example.test',
      firstName: 'Business',
      lastName: 'Owner',
      tenantId: 'tenant-1',
      businessId: 'business-1',
      roles: ['BUSINESS_OWNER'],
      permissions: [],
    } as AuthUser;
    const dto = {
      narration: 'Updated expense',
      lines: [],
    } as any;

    await controller.updateExpenseTransaction(user, 'expense-1', dto);
    await controller.deleteExpenseTransaction(user, 'expense-1');
    await controller.deleteAccount(user, 'income-category-1');

    expect(accountingService.updateExpenseTransaction).toHaveBeenCalledWith(
      'business-1',
      'expense-1',
      dto,
      'owner-1',
    );
    expect(accountingService.deleteExpenseTransaction).toHaveBeenCalledWith(
      'business-1',
      'expense-1',
      'owner-1',
    );
    expect(accountingService.deleteAccount).toHaveBeenCalledWith(
      'business-1',
      'income-category-1',
      'owner-1',
      true,
    );
  });

  it('still requires accounting edit permission for other roles', async () => {
    const accountingService = {
      deleteExpenseTransaction: jest.fn(),
      deleteAccount: jest.fn(),
    };
    const controller = new AccountingController(accountingService as any);
    const user = {
      id: 'user-1',
      email: 'user@example.test',
      firstName: 'Test',
      lastName: 'User',
      tenantId: 'tenant-1',
      businessId: 'business-1',
      roles: [],
      permissions: [],
    } as AuthUser;

    await expect(
      controller.deleteExpenseTransaction(user, 'expense-1'),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      controller.deleteAccount(user, 'income-category-1'),
    ).rejects.toThrow(ForbiddenException);
    expect(accountingService.deleteExpenseTransaction).not.toHaveBeenCalled();
    expect(accountingService.deleteAccount).not.toHaveBeenCalled();
  });
});
