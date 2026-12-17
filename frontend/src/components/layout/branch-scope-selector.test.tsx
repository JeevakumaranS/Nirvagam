import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { BranchScopeSelector } from './branch-scope-selector';

let mockAuthState: any = {
  user: null,
  loading: true,
};

let mockBranchState: any = {
  isHeadOffice: false,
  branches: [
    { id: 'b-nkl', name: 'Pothys Namakkal', code: 'NKL' },
    { id: 'b-slm', name: 'Pothys Salem', code: 'SLM' },
    { id: 'b-try', name: 'Pothys Trichy', code: 'TRY' },
  ],
  selectedBranchId: 'ALL',
  scopeLabel: 'All Branches',
  setSelectedBranchId: jest.fn(),
};

jest.mock('@/lib/auth-context', () => ({
  useAuth: () => mockAuthState,
}));

jest.mock('@/lib/branch-context', () => ({
  useBranchScope: () => mockBranchState,
}));

describe('BranchScopeSelector', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders nothing while auth state is loading (no flicker)', () => {
    mockAuthState = { user: null, loading: true };
    mockBranchState = { ...mockBranchState, isHeadOffice: false };
    const { container } = render(<BranchScopeSelector />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing in the DOM for branch-level users', () => {
    mockAuthState = {
      user: { id: 'u-branch', isHeadOffice: false, branchId: 'b-try' },
      loading: false,
    };
    mockBranchState = { ...mockBranchState, isHeadOffice: false };
    const { container } = render(<BranchScopeSelector />);
    expect(container.firstChild).toBeNull();
  });

  it('renders custom popover for Head Office users, supports keyboard nav, and shows active styling when filtered', () => {
    const setSelectedBranchId = jest.fn();
    mockAuthState = {
      user: { id: 'u-ho', isHeadOffice: true },
      loading: false,
    };
    mockBranchState = {
      isHeadOffice: true,
      branches: [
        { id: 'b-nkl', name: 'Pothys Namakkal', code: 'NKL' },
        { id: 'b-slm', name: 'Pothys Salem', code: 'SLM' },
      ],
      selectedBranchId: 'ALL',
      scopeLabel: 'All Branches',
      setSelectedBranchId,
    };

    const { rerender } = render(<BranchScopeSelector />);
    const trigger = screen.getByRole('button', { name: 'Branch scope: All Branches' });
    expect(trigger.className).toContain('bg-surface');
    expect(trigger.className).not.toContain('bg-accent/10');

    // Open with keyboard ArrowDown, move to Pothys Namakkal, press Enter
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    expect(screen.getByRole('listbox', { name: 'Select branch scope' })).toBeTruthy();
    expect(screen.getByText('Consolidated')).toBeTruthy();
    expect(screen.getByText('Pothys Salem')).toBeTruthy();

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    expect(setSelectedBranchId).toHaveBeenCalledWith('b-nkl');

    // Re-render with specific branch selected -> active styling
    mockBranchState = {
      ...mockBranchState,
      selectedBranchId: 'b-slm',
      scopeLabel: 'Pothys Salem',
    };
    rerender(<BranchScopeSelector />);
    const activeTrigger = screen.getByRole('button', { name: 'Branch scope: Pothys Salem' });
    expect(activeTrigger.className).toContain('bg-accent/10');
    expect(activeTrigger.className).toContain('border-accent/40');
  });
});
