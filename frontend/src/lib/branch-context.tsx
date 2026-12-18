"use client";

import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from "react";
import { apiFetch, setApiBranchScope } from "./api";
import { useAuth } from "./auth-context";

export interface BranchSummary {
  id: string;
  name: string;
  code: string;
  stateCode?: string;
  isHeadOffice?: boolean;
}

interface BranchContextValue {
  isHeadOffice: boolean;
  branches: BranchSummary[];
  selectedBranchId: string; // "ALL" or branch UUID
  selectedBranch: BranchSummary | null;
  scopeLabel: string;
  loadingBranches: boolean;
  setSelectedBranchId: (branchId: string) => void;
  refreshBranches: () => Promise<void>;
}

const STORAGE_KEY_PREFIX = "nirvagam_selected_branch_";

const BranchContext = createContext<BranchContextValue>({
  isHeadOffice: false,
  branches: [],
  selectedBranchId: "ALL",
  selectedBranch: null,
  scopeLabel: "All Branches",
  loadingBranches: false,
  setSelectedBranchId: () => undefined,
  refreshBranches: async () => undefined,
});

export function BranchProvider({ children }: { children: React.ReactNode }) {
  const { user, activeBusiness } = useAuth();
  const isHeadOffice = Boolean(user?.isHeadOffice);
  const lockedBranchId = !isHeadOffice
    ? activeBusiness?.branchId || user?.branchId || ""
    : "";

  const [branches, setBranches] = useState<BranchSummary[]>([]);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [selectedBranchId, setSelectedBranchState] = useState<string>("ALL");

  const userId = user?.id || null;
  const storageKey = userId ? `${STORAGE_KEY_PREFIX}${userId}` : null;

  const refreshBranches = useCallback(async () => {
    if (!userId || !isHeadOffice) {
      setBranches([]);
      return;
    }
    setLoadingBranches(true);
    try {
      const res = await apiFetch<any>("/products/inventory/branches");
      const list = Array.isArray(res) ? res : Array.isArray(res?.data) ? res.data : [];
      // Head Office entity itself must NOT appear as a selectable branch
      const realBranches: BranchSummary[] = list
        .filter((b: any) => !b.isHeadOffice)
        .map((b: any) => ({
          id: String(b.id),
          name: String(b.name || b.branchName || b.code || b.id),
          code: String(b.code || ""),
          stateCode: b.stateCode ? String(b.stateCode) : undefined,
          isHeadOffice: false,
        }));
      setBranches(realBranches);
    } catch {
      // Preserve existing branches on transient/rate-limit errors so selection does not snap back to ALL
    } finally {
      setLoadingBranches(false);
    }
  }, [userId, isHeadOffice]);

  // Restore saved branch for HO or lock to assigned branch for branch users before child effects fetch
  useLayoutEffect(() => {
    if (!userId) {
      setSelectedBranchState("ALL");
      setApiBranchScope(null);
      return;
    }
    if (!isHeadOffice) {
      const next = lockedBranchId || "";
      setSelectedBranchState(next);
      setApiBranchScope(null);
      return;
    }
    let saved = "ALL";
    if (storageKey && typeof window !== "undefined") {
      try {
        saved = localStorage.getItem(storageKey) || "ALL";
      } catch {
        saved = "ALL";
      }
    }
    setSelectedBranchState(saved);
    setApiBranchScope(saved);
  }, [userId, isHeadOffice, lockedBranchId, storageKey]);

  useEffect(() => {
    void refreshBranches();
  }, [refreshBranches]);

  // Validate selected branch when branch list loads; fall back to ALL if deleted/deactivated/HO
  useEffect(() => {
    if (!isHeadOffice || loadingBranches || branches.length === 0) return;
    if (selectedBranchId !== "ALL" && !branches.some((b) => b.id === selectedBranchId)) {
      setSelectedBranchState("ALL");
      setApiBranchScope("ALL");
      if (storageKey && typeof window !== "undefined") {
        try {
          localStorage.setItem(storageKey, "ALL");
        } catch {
          // ignore
        }
      }
    }
  }, [isHeadOffice, loadingBranches, branches, selectedBranchId, storageKey]);

  const setSelectedBranchId = useCallback(
    (nextId: string) => {
      if (!isHeadOffice) return;
      const valid =
        nextId === "ALL" || branches.length === 0 || branches.some((b) => b.id === nextId)
          ? nextId
          : "ALL";
      setSelectedBranchState(valid);
      if (storageKey && typeof window !== "undefined") {
        try {
          localStorage.setItem(storageKey, valid);
        } catch {
          // ignore
        }
      }
      setApiBranchScope(valid);
    },
    [isHeadOffice, branches, storageKey],
  );

  const selectedBranch = useMemo(
    () =>
      isHeadOffice && selectedBranchId !== "ALL"
        ? branches.find((b) => b.id === selectedBranchId) || null
        : null,
    [isHeadOffice, branches, selectedBranchId],
  );

  const scopeLabel = useMemo(() => {
    if (!isHeadOffice) {
      return activeBusiness?.branchName || "Assigned Branch";
    }
    if (selectedBranchId === "ALL" || !selectedBranch) {
      return "All Branches";
    }
    return selectedBranch.name;
  }, [isHeadOffice, activeBusiness?.branchName, selectedBranchId, selectedBranch]);

  return (
    <BranchContext.Provider
      value={{
        isHeadOffice,
        branches,
        selectedBranchId,
        selectedBranch,
        scopeLabel,
        loadingBranches,
        setSelectedBranchId,
        refreshBranches,
      }}
    >
      {children}
    </BranchContext.Provider>
  );
}

export function useBranchScope() {
  return useContext(BranchContext);
}
