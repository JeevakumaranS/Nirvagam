const GSTIN_FORMAT_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const GSTIN_CHARSET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * Official Mod-36 checksum validation for 15-character Indian GSTIN.
 */
export function isValidGstinChecksum(gstin: string): boolean {
  const clean = String(gstin || '').trim().toUpperCase();
  if (!GSTIN_FORMAT_REGEX.test(clean)) return false;

  let factor = 2;
  let sum = 0;
  const mod = GSTIN_CHARSET.length; // 36

  // Checksum is computed over the first 14 characters (right-to-left or left-to-right with factor 1,2)
  // Standard GSTIN algorithm: left-to-right, factor starts at 1 for index 0, 2 for index 1, alternating 1 and 2
  factor = 1;
  for (let i = 0; i < 14; i++) {
    const codePoint = GSTIN_CHARSET.indexOf(clean[i]);
    if (codePoint < 0) return false;
    const product = codePoint * factor;
    const quotient = Math.floor(product / mod);
    const remainder = product % mod;
    sum += quotient + remainder;
    factor = factor === 1 ? 2 : 1;
  }

  const checkCodePoint = (mod - (sum % mod)) % mod;
  return clean[14] === GSTIN_CHARSET[checkCodePoint];
}

export function validateGstin(
  gstinRaw: unknown,
  expectedStateCode?: string,
  label = 'GSTIN',
): string | null {
  const g = String(gstinRaw || '').trim().toUpperCase();
  if (!g) return null;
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

/**
 * Valid 2-digit pincode prefixes per Indian State/UT GST code.
 */
export const STATE_PINCODE_PREFIXES: Record<string, string[]> = {
  '01': ['18', '19'], // Jammu & Kashmir
  '02': ['17'], // Himachal Pradesh
  '03': ['14', '15', '16'], // Punjab
  '04': ['16'], // Chandigarh
  '05': ['24', '26'], // Uttarakhand
  '06': ['12', '13'], // Haryana
  '07': ['11'], // Delhi
  '08': ['30', '31', '32', '33', '34'], // Rajasthan
  '09': ['20', '21', '22', '23', '24', '25', '26', '27', '28'], // Uttar Pradesh
  '10': ['80', '81', '82', '83', '84', '85'], // Bihar
  '11': ['73'], // Sikkim
  '12': ['79'], // Arunachal Pradesh
  '13': ['79'], // Nagaland
  '14': ['79'], // Manipur
  '15': ['79'], // Mizoram
  '16': ['79'], // Tripura
  '17': ['79'], // Meghalaya
  '18': ['78'], // Assam
  '19': ['70', '71', '72', '73', '74'], // West Bengal
  '20': ['81', '82', '83'], // Jharkhand
  '21': ['75', '76', '77'], // Odisha
  '22': ['49'], // Chhattisgarh
  '23': ['45', '46', '47', '48'], // Madhya Pradesh
  '24': ['36', '37', '38', '39'], // Gujarat
  '26': ['39'], // Dadra & Nagar Haveli and Daman & Diu
  '27': ['40', '41', '42', '43', '44'], // Maharashtra
  '29': ['56', '57', '58', '59'], // Karnataka
  '30': ['40'], // Goa
  '31': ['68'], // Lakshadweep
  '32': ['67', '68', '69'], // Kerala
  '33': ['60', '61', '62', '63', '64'], // Tamil Nadu
  '34': ['60', '53'], // Puducherry
  '35': ['74'], // Andaman & Nicobar
  '36': ['50'], // Telangana
  '37': ['51', '52', '53'], // Andhra Pradesh
  '38': ['19'], // Ladakh
};

export function validatePincodeForState(
  pincodeRaw: unknown,
  stateCodeRaw?: unknown,
  cityRaw?: unknown,
  label = 'Pincode',
): string | null {
  const pin = String(pincodeRaw || '').trim();
  if (!pin) return null;
  if (!/^\d{6}$/.test(pin)) {
    return `${label} "${pin}" must be a 6-digit number.`;
  }
  const city = String(cityRaw || '').toLowerCase();
  if ((city.includes('trichy') || city.includes('tiruchirappalli')) && !/^62[01]/.test(pin)) {
    return `${label} "${pin}" is invalid for Trichy (expected 620xxx or 621xxx).`;
  }
  const stateCode = String(stateCodeRaw || '').trim().padStart(2, '0');
  const allowedPrefixes = STATE_PINCODE_PREFIXES[stateCode];
  if (allowedPrefixes && !allowedPrefixes.includes(pin.slice(0, 2))) {
    return `${label} "${pin}" is invalid for state code ${stateCode} (expected prefix ${allowedPrefixes.join(', ')}).`;
  }
  return null;
}
