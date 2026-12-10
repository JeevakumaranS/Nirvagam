export interface TaxBreakdownRow {
  id: string;
  label: string;
  taxableAmount: number;
  gstRate: number;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  totalAmount: number;
}

/**
 * Normalizes invoice-level additional charges (or legacy lump-sum additionalCharges)
 * into per-charge GST breakdown rows.
 */
export function buildFreightChargeRows(
  invoice: {
    additionalCharges?: unknown;
    additionalChargeLines?: unknown;
  },
  options: { isInterState: boolean; isTaxExempt?: boolean },
): TaxBreakdownRow[] {
  const { isInterState, isTaxExempt = false } = options;
  const rawLines = Array.isArray(invoice.additionalChargeLines)
    ? invoice.additionalChargeLines.filter(
        (charge: any) => Number(charge?.amount || 0) > 0,
      )
    : [];

  const sourceLines =
    rawLines.length > 0
      ? rawLines
      : Number(invoice.additionalCharges || 0) > 0
        ? [
            {
              name: "Freight / Additional charges",
              amount: invoice.additionalCharges,
              gstRate: 0,
            },
          ]
        : [];

  return sourceLines.map((charge: any, index: number): TaxBreakdownRow => {
    const amount = Number(charge.amount || 0);
    const rate = isTaxExempt ? 0 : Number(charge.gstRate || 0);
    const tax = rate > 0 ? Number(((amount * rate) / 100).toFixed(2)) : 0;
    const halfRate = rate / 2;
    const cgst = isInterState ? 0 : Number((tax / 2).toFixed(2));
    const sgst = isInterState ? 0 : Number((tax - cgst).toFixed(2));
    const label = String(
      charge.name || charge.type || "Freight / Extra charge",
    );

    return {
      id: `${label}-${index}`,
      label,
      taxableAmount: amount,
      gstRate: rate,
      cgstRate: isInterState ? 0 : halfRate,
      cgstAmount: cgst,
      sgstRate: isInterState ? 0 : halfRate,
      sgstAmount: sgst,
      igstRate: isInterState ? rate : 0,
      igstAmount: isInterState ? tax : 0,
      totalAmount: amount + tax,
    };
  });
}
