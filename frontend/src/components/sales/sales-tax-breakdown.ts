export interface TaxBreakdownRow {
  id: string;
  label: string;
  sacCode?: string;
  amount?: number;
  discountAmount?: number;
  taxableAmount: number;
  gstRate: number;
  isCompositeSupply?: boolean;
  cgstRate: number;
  cgstAmount: number;
  sgstRate: number;
  sgstAmount: number;
  igstRate: number;
  igstAmount: number;
  cessRate?: number;
  cessAmount?: number;
  totalAmount: number;
}

const roundHalfUp = (v: number) =>
  Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

function inferSacCode(name: string, explicitSac?: unknown): string {
  const clean = String(explicitSac || "").trim();
  if (clean) return clean;
  const lower = name.toLowerCase();
  if (lower.includes("pack")) return "998549";
  if (lower.includes("deliver") || lower.includes("freight") || lower.includes("ship")) {
    return "996511";
  }
  return "999799";
}

/**
 * Normalizes invoice-level additional charges (or legacy lump-sum additionalCharges)
 * into per-charge GST breakdown rows using paise precision half-up rounding.
 */
export function buildFreightChargeRows(
  invoice: {
    additionalCharges?: unknown;
    additionalChargeLines?: unknown;
  },
  options: {
    isInterState: boolean;
    isTaxExempt?: boolean;
    principalSupplyRate?: number;
  },
): TaxBreakdownRow[] {
  const { isInterState, isTaxExempt = false, principalSupplyRate = 0 } = options;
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
              sacCode: "996511",
            },
          ]
        : [];

  return sourceLines.map((charge: any, index: number): TaxBreakdownRow => {
    const grossAmount = roundHalfUp(Number(charge.amount || 0));
    const discountAmount = roundHalfUp(Math.max(0, Number(charge.discountAmount || 0)));
    const taxableAmount = roundHalfUp(Math.max(0, grossAmount - discountAmount));
    const isCompositeSupply = Boolean(charge.isCompositeSupply);
    const rate = isTaxExempt
      ? 0
      : isCompositeSupply
        ? principalSupplyRate
        : Number(charge.gstRate || 0);
    const halfRate = rate / 2;
    const cgst = isInterState ? 0 : roundHalfUp((taxableAmount * halfRate) / 100);
    const sgst = isInterState ? 0 : roundHalfUp((taxableAmount * halfRate) / 100);
    const igst = isInterState ? roundHalfUp((taxableAmount * rate) / 100) : 0;
    const cessRate = isTaxExempt ? 0 : Number(charge.cessRate || 0);
    const cessAmount = cessRate > 0 ? roundHalfUp((taxableAmount * cessRate) / 100) : 0;
    const label = String(
      charge.name || charge.type || "Freight / Extra charge",
    );

    return {
      id: `${label}-${index}`,
      label,
      sacCode: inferSacCode(label, charge.sacCode || charge.sac),
      amount: grossAmount,
      discountAmount,
      taxableAmount,
      gstRate: rate,
      isCompositeSupply,
      cgstRate: isInterState ? 0 : halfRate,
      cgstAmount: cgst,
      sgstRate: isInterState ? 0 : halfRate,
      sgstAmount: sgst,
      igstRate: isInterState ? rate : 0,
      igstAmount: igst,
      cessRate,
      cessAmount,
      totalAmount: roundHalfUp(taxableAmount + cgst + sgst + igst + cessAmount),
    };
  });
}
