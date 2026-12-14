"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STATE_PINCODE_PREFIXES = void 0;
exports.isValidGstinChecksum = isValidGstinChecksum;
exports.validateGstin = validateGstin;
exports.validatePincodeForState = validatePincodeForState;
const GSTIN_FORMAT_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function isValidGstinChecksum(gstin) {
    const clean = String(gstin || '').trim().toUpperCase();
    if (!GSTIN_FORMAT_REGEX.test(clean))
        return false;
    let factor = 2;
    let sum = 0;
    const mod = GSTIN_CHARSET.length;
    factor = 1;
    for (let i = 0; i < 14; i++) {
        const codePoint = GSTIN_CHARSET.indexOf(clean[i]);
        if (codePoint < 0)
            return false;
        const product = codePoint * factor;
        const quotient = Math.floor(product / mod);
        const remainder = product % mod;
        sum += quotient + remainder;
        factor = factor === 1 ? 2 : 1;
    }
    const checkCodePoint = (mod - (sum % mod)) % mod;
    return clean[14] === GSTIN_CHARSET[checkCodePoint];
}
function validateGstin(gstinRaw, expectedStateCode, label = 'GSTIN') {
    const g = String(gstinRaw || '').trim().toUpperCase();
    if (!g)
        return null;
    if (g.includes('CONFIGURED IN')) {
        return `${label} uses placeholder text instead of a valid GSTIN.`;
    }
    if (!GSTIN_FORMAT_REGEX.test(g)) {
        return `${label} "${g}" is invalid (expected 15-character format like 33AABCU9603R1ZM).`;
    }
    if (!isValidGstinChecksum(g)) {
        return `${label} "${g}" failed checksum verification — please check for typos.`;
    }
    if (expectedStateCode) {
        const padded = String(expectedStateCode).trim().padStart(2, '0');
        if (/^\d{2}$/.test(padded) && g.slice(0, 2) !== padded) {
            return `${label} "${g}" starts with state code ${g.slice(0, 2)}, which does not match state code ${padded}.`;
        }
    }
    return null;
}
exports.STATE_PINCODE_PREFIXES = {
    '01': ['18', '19'],
    '02': ['17'],
    '03': ['14', '15', '16'],
    '04': ['16'],
    '05': ['24', '26'],
    '06': ['12', '13'],
    '07': ['11'],
    '08': ['30', '31', '32', '33', '34'],
    '09': ['20', '21', '22', '23', '24', '25', '26', '27', '28'],
    '10': ['80', '81', '82', '83', '84', '85'],
    '11': ['73'],
    '12': ['79'],
    '13': ['79'],
    '14': ['79'],
    '15': ['79'],
    '16': ['79'],
    '17': ['79'],
    '18': ['78'],
    '19': ['70', '71', '72', '73', '74'],
    '20': ['81', '82', '83'],
    '21': ['75', '76', '77'],
    '22': ['49'],
    '23': ['45', '46', '47', '48'],
    '24': ['36', '37', '38', '39'],
    '26': ['39'],
    '27': ['40', '41', '42', '43', '44'],
    '29': ['56', '57', '58', '59'],
    '30': ['40'],
    '31': ['68'],
    '32': ['67', '68', '69'],
    '33': ['60', '61', '62', '63', '64'],
    '34': ['60', '53'],
    '35': ['74'],
    '36': ['50'],
    '37': ['51', '52', '53'],
    '38': ['19'],
};
function validatePincodeForState(pincodeRaw, stateCodeRaw, cityRaw, label = 'Pincode') {
    const pin = String(pincodeRaw || '').trim();
    if (!pin)
        return null;
    if (!/^\d{6}$/.test(pin)) {
        return `${label} "${pin}" must be a 6-digit number.`;
    }
    const city = String(cityRaw || '').toLowerCase();
    if ((city.includes('trichy') || city.includes('tiruchirappalli')) && !/^62[01]/.test(pin)) {
        return `${label} "${pin}" is invalid for Trichy (expected 620xxx or 621xxx).`;
    }
    const stateCode = String(stateCodeRaw || '').trim().padStart(2, '0');
    const allowedPrefixes = exports.STATE_PINCODE_PREFIXES[stateCode];
    if (allowedPrefixes && !allowedPrefixes.includes(pin.slice(0, 2))) {
        return `${label} "${pin}" is invalid for state code ${stateCode} (expected prefix ${allowedPrefixes.join(', ')}).`;
    }
    return null;
}
//# sourceMappingURL=indian-validation.js.map