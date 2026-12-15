import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  CustomerRegistrationDialog,
  SupplierRegistrationDialog,
} from "./PartnerRegistrationDialogs";

describe("partner registration dialogs", () => {
  it("suggests the GSTIN state for a customer and keeps the state code read-only", async () => {
    render(
      <CustomerRegistrationDialog
        isOpen
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText(/GSTIN/), {
      target: { value: "33AAAAA0000A1Z5" },
    });

    await waitFor(() => {
      expect(screen.getByLabelText("State code")).toHaveValue("33");
    });
    expect(screen.getByLabelText("State code")).toHaveAttribute("readonly");
  });

  it("suggests the GSTIN state for a supplier and keeps the state code read-only", async () => {
    render(
      <SupplierRegistrationDialog
        isOpen
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );

    fireEvent.change(screen.getByLabelText(/GSTIN/), {
      target: { value: "33AAAAA0000A1Z5" },
    });

    await waitFor(() => {
      expect(screen.getByLabelText("State code")).toHaveValue("33");
    });
    expect(screen.getByLabelText("State code")).toHaveAttribute("readonly");
  });

  it("labels required and optional fields consistently", () => {
    render(
      <>
        <CustomerRegistrationDialog
          isOpen
          onClose={() => undefined}
          onSubmit={() => undefined}
        />
        <SupplierRegistrationDialog
          isOpen
          onClose={() => undefined}
          onSubmit={() => undefined}
        />
      </>,
    );

    expect(screen.getByLabelText(/Customer name/)).toBeRequired();
    expect(screen.getByLabelText(/Supplier name/)).toBeRequired();
    expect(screen.getByLabelText(/Company name/)).toBeRequired();
    expect(screen.getAllByText("(optional)").length).toBeGreaterThan(0);
  });

  it("allows additional billing addresses to be added and removed", () => {
    render(
      <CustomerRegistrationDialog
        isOpen
        onClose={() => undefined}
        onSubmit={() => undefined}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Add another address" }));

    expect(
      screen.getByRole("button", { name: "Remove address 2" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remove address 1" }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Remove address 2" }));

    expect(
      screen.queryByRole("button", { name: "Remove address 2" }),
    ).not.toBeInTheDocument();
  });

  it("uses the same control and state-selector heights in both forms", () => {
    render(
      <>
        <CustomerRegistrationDialog
          isOpen
          onClose={() => undefined}
          onSubmit={() => undefined}
        />
        <SupplierRegistrationDialog
          isOpen
          onClose={() => undefined}
          onSubmit={() => undefined}
        />
      </>,
    );

    const customerName = screen.getByLabelText(/Customer name/);
    const supplierName = screen.getByLabelText(/Supplier name/);
    expect(customerName.className).toBe(supplierName.className);
    expect(customerName.className).toContain("!h-10");
    expect(customerName.className).toContain("!text-sm");

    const stateSelectors = screen.getAllByRole("button", { name: "State" });
    expect(stateSelectors[0].className).toBe(stateSelectors[1].className);
    expect(stateSelectors[0].className).toContain("!h-10");
    expect(stateSelectors[0].className).toContain("!text-sm");
  });
});
