import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { AuthUser } from '@nirvagam/shared';

export interface BranchScope {
  isHeadOffice: boolean;
  allowedBranchIds: string[];
  activeBranchId?: string;
  hasNoBranchAccess: boolean;
}

export function resolveBranchScope(
  user?: AuthUser | null,
  requestedBranchId?: string,
): BranchScope {
  if (!user) {
    return {
      isHeadOffice: false,
      allowedBranchIds: [],
      activeBranchId: undefined,
      hasNoBranchAccess: true,
    };
  }
  const isHeadOffice = Boolean(
    user.isHeadOffice ||
      user.roles?.some((r) => ['BUSINESS_OWNER', 'BUSINESS_ADMIN'].includes(r)),
  );
  if (isHeadOffice) {
    const cleanReq = requestedBranchId?.trim() || undefined;
    return {
      isHeadOffice: true,
      allowedBranchIds: cleanReq ? [cleanReq] : [],
      activeBranchId: cleanReq || user.branchId,
      hasNoBranchAccess: false,
    };
  }
  const assigned = Array.from(
    new Set(
      (user.allowedBranchIds && user.allowedBranchIds.length > 0
        ? user.allowedBranchIds
        : user.branchId
          ? [user.branchId]
          : []
      ).filter(Boolean),
    ),
  );
  if (assigned.length === 0) {
    return {
      isHeadOffice: false,
      allowedBranchIds: [],
      activeBranchId: undefined,
      hasNoBranchAccess: true,
    };
  }
  const primary =
    user.branchId && assigned.includes(user.branchId)
      ? user.branchId
      : assigned[0];
  return {
    isHeadOffice: false,
    allowedBranchIds: assigned,
    activeBranchId: primary,
    hasNoBranchAccess: false,
  };
}

export function buildBranchWhereFilter(
  scope: BranchScope,
  field = 'branchId',
): Record<string, any> {
  if (scope.hasNoBranchAccess) {
    return { [field]: { in: [] } };
  }
  if (scope.isHeadOffice) {
    return scope.allowedBranchIds.length === 1
      ? { [field]: scope.allowedBranchIds[0] }
      : {};
  }
  return scope.allowedBranchIds.length === 1
    ? { [field]: scope.allowedBranchIds[0] }
    : { [field]: { in: scope.allowedBranchIds } };
}

export function resolveWriteBranchId(
  user?: AuthUser | null,
  requestedBranchId?: string,
): string {
  const scope = resolveBranchScope(user, requestedBranchId);
  if (scope.hasNoBranchAccess || !scope.activeBranchId) {
    throw new ForbiddenException(
      'No branch is assigned to your account. Contact your administrator.',
    );
  }
  return scope.activeBranchId;
}

export function assertRecordBranchAccess(
  user: AuthUser | null | undefined,
  recordBranchId: string | null | undefined,
  resourceLabel = 'Record',
): void {
  const scope = resolveBranchScope(user);
  if (scope.hasNoBranchAccess) {
    throw new NotFoundException(`${resourceLabel} not found`);
  }
  if (scope.isHeadOffice) return;
  if (!recordBranchId || !scope.allowedBranchIds.includes(recordBranchId)) {
    throw new NotFoundException(`${resourceLabel} not found`);
  }
}
