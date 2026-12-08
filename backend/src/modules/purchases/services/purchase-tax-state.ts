type StateCodeValue = string | null | undefined;

function normalizeStateCode(value: StateCodeValue): string {
  const normalized = String(value ?? '').trim();
  return /^\d{2}$/.test(normalized) ? normalized : '';
}

function stateCodeFromGstin(gstin: StateCodeValue): string {
  const prefix = String(gstin ?? '').trim().slice(0, 2);
  return /^\d{2}$/.test(prefix) ? prefix : '';
}

/** Resolve buyer/supplier state codes used by purchase GST calculation. */
export function resolvePurchaseTaxStateCodes(input: {
  businessStateCode?: StateCodeValue;
  branchStateCode?: StateCodeValue;
  supplierStateCode?: StateCodeValue;
  supplierGstin?: StateCodeValue;
}) {
  const businessStateCode =
    normalizeStateCode(input.businessStateCode) || normalizeStateCode(input.branchStateCode);
  const supplierStateCode =
    stateCodeFromGstin(input.supplierGstin) ||
    normalizeStateCode(input.supplierStateCode) ||
    businessStateCode;

  return { businessStateCode, supplierStateCode };
}
