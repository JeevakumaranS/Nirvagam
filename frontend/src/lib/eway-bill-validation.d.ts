export interface PincodeLookupResult {
    pincode: string;
    stateCode: string;
    stateName: string;
    regionHint: string;
}
export declare function formatStateCodeLabel(stateCode?: string | null): string;
export declare function lookupPincodeState(pincodeRaw: string): PincodeLookupResult | null;
export declare function validateEwbPincode(pincodeRaw: string, label?: string): {
    error: string | null;
    lookup: PincodeLookupResult | null;
};
export declare function calculatePincodeDistanceKm(fromPinRaw: string, toPinRaw: string): number | null;
export declare function validateEwbDistance(raw: string, calculatedKm: number | null): string | null;
export declare function normalizeVehicleNumber(raw: string): string;
export declare function validateVehicleNumber(raw: string): string | null;
export declare function validateTransporterId(raw: string): string | null;
