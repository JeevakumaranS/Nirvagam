export declare const INDIAN_STATES: Array<{
    code: string;
    name: string;
}>;
export declare const ALLOWED_GST_RATES: number[];
export declare function validateCustomerGstin(gstin: string, expectedStateCode?: string): {
    valid: boolean;
    error?: string;
};
export declare function amountInWordsINR(amount: number): string;
