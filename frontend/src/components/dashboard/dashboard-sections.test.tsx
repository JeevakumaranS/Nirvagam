import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  LowStockAlertsSection,
  RecentActivitySection,
  TopSellingProductsSection,
} from "./dashboard-sections";

describe("dashboard sections", () => {
  it("opens the matching invoice from a sales activity row", () => {
    const html = renderToStaticMarkup(
      <RecentActivitySection
        recentInvoices={[
          {
            id: "invoice-123",
            invoiceNumber: "INV-001",
            invoiceDate: "2026-12-01",
            dueDate: "2026-12-31",
            grandTotal: 118,
            paidAmount: 0,
            outstandingAmount: 118,
            status: "POSTED",
            invoiceType: "TAX_INVOICE",
            isDraft: false,
            customerName: "Example Customer",
          },
        ]}
        recentTransactions={[
          {
            id: "sale-invoice-123",
            reference: "INV-001",
            date: "2026-12-01",
            type: "SALE",
            partyName: "Example Customer",
            description: "Tax Invoice",
            paymentMethod: "INVOICE",
            amount: 118,
            status: "POSTED",
            moduleHref: "/sales",
          },
        ]}
        formatCurrency={(value) => String(value)}
        formatDate={(value) => value}
      />,
    );

    expect(html).toContain('href="/sales/invoice-123"');
    expect(html).not.toContain('href="/sales"');
  });

  it("keeps the Top-Selling Products heading on one line", () => {
    const html = renderToStaticMarkup(
      <TopSellingProductsSection
        items={[]}
        t={(key) => (key === "topSellingProducts" ? "Top-Selling Products" : key)}
        formatCurrency={(value) => String(value)}
      />,
    );

    expect(html).toContain("whitespace-nowrap");
  });

  it("shows four low-stock alerts and links to the full report", () => {
    const html = renderToStaticMarkup(
      <LowStockAlertsSection
        items={Array.from({ length: 5 }, (_, index) => ({
          variantId: `variant-${index + 1}`,
          productId: `product-${index + 1}`,
          productName: `Product ${index + 1}`,
          variantName: "Standard",
          sku: `SKU-${index + 1}`,
          currentStock: 1,
          minStockLevel: 5,
          status: "LOW_STOCK" as const,
        }))}
        totalCount={5}
        t={(key) => key}
      />,
    );

    expect(html).toContain('href="/reports/low-stock"');
    expect(html).toContain("Product 4");
    expect(html).not.toContain("Product 5");
  });
});
