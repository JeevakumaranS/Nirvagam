"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ALLOWED_GST_RATES = exports.INDIAN_STATES = void 0;
exports.validateCustomerGstin = validateCustomerGstin;
exports.amountInWordsINR = amountInWordsINR;
exports.INDIAN_STATES = [
    { code: '01', name: 'Jammu & Kashmir' },
    { code: '02', name: 'Himachal Pradesh' },
    { code: '03', name: 'Punjab' },
    { code: '04', name: 'Chandigarh' },
    { code: '05', name: 'Uttarakhand' },
    { code: '06', name: 'Haryana' },
    { code: '07', name: 'Delhi' },
    { code: '08', name: 'Rajasthan' },
    { code: '09', name: 'Uttar Pradesh' },
    { code: '10', name: 'Bihar' },
    { code: '11', name: 'Sikkim' },
    { code: '12', name: 'Arunachal Pradesh' },
    { code: '13', name: 'Nagaland' },
    { code: '14', name: 'Manipur' },
    { code: '15', name: 'Mizoram' },
    { code: '16', name: 'Tripura' },
    { code: '17', name: 'Meghalaya' },
    { code: '18', name: 'Assam' },
    { code: '19', name: 'West Bengal' },
    { code: '20', name: 'Jharkhand' },
    { code: '21', name: 'Odisha' },
    { code: '22', name: 'Chhattisgarh' },
    { code: '23', name: 'Madhya Pradesh' },
    { code: '24', name: 'Gujarat' },
    { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
    { code: '27', name: 'Maharashtra' },
    { code: '29', name: 'Karnataka' },
    { code: '30', name: 'Goa' },
    { code: '31', name: 'Lakshadweep' },
    { code: '32', name: 'Kerala' },
    { code: '33', name: 'Tamil Nadu' },
    { code: '34', name: 'Puducherry' },
    { code: '35', name: 'Andaman & Nicobar Islands' },
    { code: '36', name: 'Telangana' },
    { code: '37', name: 'Andhra Pradesh' },
    { code: '38', name: 'Ladakh' },
];
exports.ALLOWED_GST_RATES = [0, 0.1, 0.25, 3, 5, 12, 18, 28];
function validateCustomerGstin(gstin, expectedStateCode) {
    const clean = gstin.trim().toUpperCase();
    if (!clean)
        return { valid: true };
    if (!/^[0-9]{2}[A-Z0-9]{13}$/.test(clean)) {
        return {
            valid: false,
            error: 'GSTIN must be 15 alphanumeric characters starting with a 2-digit state code (e.g. 33AABCU9603R1ZM).',
        };
    }
    if (expectedStateCode && clean.slice(0, 2) !== expectedStateCode.padStart(2, '0')) {
        return {
            valid: false,
            error: `GSTIN state code (${clean.slice(0, 2)}) must match selected state (${expectedStateCode}).`,
        };
    }
    return { valid: true };
}
const ONES = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
function twoDigits(n) {
    if (n < 20)
        return ONES[n];
    return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`.trim();
}
function threeDigits(n) {
    if (n < 100)
        return twoDigits(n);
    return `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${twoDigits(n % 100)}` : ''}`.trim();
}
function amountInWordsINR(amount) {
    const clean = Math.max(0, Math.round((amount + Number.EPSILON) * 100) / 100);
    const rupees = Math.floor(clean);
    const paise = Math.round((clean - rupees) * 100);
    if (rupees === 0 && paise === 0)
        return 'Rupees Zero Only';
    const parts = [];
    let rem = rupees;
    const crore = Math.floor(rem / 10000000);
    rem %= 10000000;
    if (crore > 0)
        parts.push(`${twoDigits(crore)} Crore`);
    const lakh = Math.floor(rem / 100000);
    rem %= 100000;
    if (lakh > 0)
        parts.push(`${twoDigits(lakh)} Lakh`);
    const thousand = Math.floor(rem / 1000);
    rem %= 1000;
    if (thousand > 0)
        parts.push(`${twoDigits(thousand)} Thousand`);
    if (rem > 0)
        parts.push(threeDigits(rem));
    const rupeeStr = parts.length > 0 ? `Rupees ${parts.join(' ')}` : 'Rupees Zero';
    const paiseStr = paise > 0 ? ` and ${twoDigits(paise)} Paise` : '';
    return `${rupeeStr}${paiseStr} Only`;
}
//# sourceMappingURL=indian-states.js.map