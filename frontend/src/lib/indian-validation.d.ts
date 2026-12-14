export declare function isValidGstinChecksum(gstin: string): boolean;
export declare function validateGstin(gstinRaw: unknown, expectedStateCode?: string, label?: string): string | null;
export declare const STATE_PINCODE_PREFIXES: Record<string, string[]>;
export declare function validatePincodeForState(pincodeRaw: unknown, stateCodeRaw?: unknown, cityRaw?: unknown, label?: string): string | null;
