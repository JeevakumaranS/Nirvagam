import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import PartnersPage from "./page";
import { apiFetch } from "@/lib/api";

const mockReplace = jest.fn();
const mockToast = jest.fn();
const mockUser = {
  id: "user-1",
  roles: ["BUSINESS_OWNER"],
  permissions: ["*:*"],
};
let mockSearchParams = new URLSearchParams();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => "/partners",
  useSearchParams: () => mockSearchParams,
}));

jest.mock("@/lib/api", () => ({
  apiFetch: jest.fn(),
}));

jest.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    user: mockUser,
  }),
}));

jest.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (key: string) => (key === "page_partnersTitle" ? "Customers & Vendors" : key),
  }),
}));

jest.mock("@/components/ui/toast", () => ({
  useToast: () => ({ toast: mockToast }),
}));

jest.mock("@/hooks/useAutoRefresh", () => ({
  useAutoRefresh: jest.fn(),
}));

const mockedApiFetch = apiFetch as jest.Mock;

describe("PartnersPage tab count badges", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSearchParams = new URLSearchParams();
  });

  it("fetches both tab counts on load without flashing 0, persists ?tab=suppliers, and keeps counts consistent across search & mutations", async () => {
    let resolveSupplierCount!: (val: any) => void;
    let supplierTotal = 7;

    mockedApiFetch.mockImplementation((url: string, opts?: any) => {
      if (url === "/customers" && opts?.params?.limit === 1) {
        return Promise.resolve({ data: [], meta: { total: 12, totalPages: 12 } });
      }
      if (url === "/suppliers" && opts?.params?.limit === 1) {
        return new Promise((resolve) => {
          resolveSupplierCount = resolve;
        });
      }
      if (url === "/customers") {
        return Promise.resolve({
          data: [
            {
              id: "c1",
              name: "Customer 1",
              phone: "9876543210",
              openingBalance: 0,
              outstandingBalance: 0,
              invoiceCount: 0,
            },
          ],
          meta: { total: 12, totalPages: 2 },
        });
      }
      if (url === "/suppliers") {
        return Promise.resolve({
          data: [
            {
              id: "s1",
              name: "Supplier 1",
              companyName: "Sup Co",
              phone: "9876500001",
              state: "Tamil Nadu",
              stateCode: "33",
              openingBalance: 0,
              outstandingBalance: 0,
              invoiceCount: 0,
            },
          ],
          meta: { total: supplierTotal, totalPages: 1 },
        });
      }
      if (url === "/suppliers/s1" && opts?.method === "DELETE") {
        supplierTotal = 6;
        return Promise.resolve({ success: true });
      }
      return Promise.resolve({ data: [] });
    });

    render(<PartnersPage />);

    const customersTab = () => screen.getByRole("button", { name: /Customers \(Debtors\)/ });
    const suppliersTab = () => screen.getByRole("button", { name: /Suppliers \(Creditors\)/ });

    // Check 4: While counts are still pending, no "0" badge is shown on either tab
    await waitFor(() => {
      expect(mockedApiFetch).toHaveBeenCalledWith(
        "/suppliers",
        expect.objectContaining({ params: { page: 1, limit: 1 } }),
      );
    });
    expect(within(customersTab()).queryByText("0")).toBeNull();
    expect(within(suppliersTab()).queryByText("0")).toBeNull();

    // Resolve supplier count -> Check 1: both badges show 12 and 7 without switching tabs
    await act(async () => {
      resolveSupplierCount({ data: [], meta: { total: 7, totalPages: 7 } });
    });
    await waitFor(() => {
      expect(within(customersTab()).getByText("12")).toBeTruthy();
      expect(within(suppliersTab()).getByText("7")).toBeTruthy();
    });

    // Check 5: Searching does not clear or change overall badge counts
    fireEvent.change(screen.getByPlaceholderText("Search partners..."), {
      target: { value: "NonExistent" },
    });
    expect(within(customersTab()).getByText("12")).toBeTruthy();
    expect(within(suppliersTab()).getByText("7")).toBeTruthy();

    // Check 2: Refresh with ?tab=suppliers opens Suppliers tab and shows both badges
    cleanup();
    mockSearchParams = new URLSearchParams("tab=suppliers");
    mockedApiFetch.mockImplementation((url: string, opts?: any) => {
      if (url === "/customers" && opts?.params?.limit === 1) {
        return Promise.resolve({ data: [], meta: { total: 12, totalPages: 12 } });
      }
      if (url === "/suppliers" && opts?.params?.limit === 1) {
        return Promise.resolve({ data: [], meta: { total: supplierTotal, totalPages: supplierTotal } });
      }
      if (url === "/suppliers") {
        return Promise.resolve({
          data: [
            {
              id: "s1",
              name: "Supplier 1",
              companyName: "Sup Co",
              phone: "9876500001",
              state: "Tamil Nadu",
              stateCode: "33",
              openingBalance: 0,
              outstandingBalance: 0,
              invoiceCount: 0,
            },
          ],
          meta: { total: supplierTotal, totalPages: 1 },
        });
      }
      if (url === "/suppliers/s1" && opts?.method === "DELETE") {
        supplierTotal = 6;
        return Promise.resolve({ success: true });
      }
      return Promise.resolve({ data: [] });
    });

    render(<PartnersPage />);
    await waitFor(() => {
      expect(screen.getByText("Supplier 1")).toBeTruthy();
    });
    expect(within(customersTab()).getByText("12")).toBeTruthy();
    expect(within(suppliersTab()).getByText("7")).toBeTruthy();

    // Check 3: Deleting a supplier refreshes counts immediately (7 -> 6)
    jest.spyOn(window, "confirm").mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => {
      expect(within(suppliersTab()).getByText("6")).toBeTruthy();
    });
  });
});
