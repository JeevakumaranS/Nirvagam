import { INDIAN_STATES } from '../../../lib/indian-states';

export interface ValidationResult {
  valid: boolean;
  error?: string;
}

export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const CIN_REGEX = /^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/;
export const GSTIN_REGEX = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export const PHONE_REGEX = /^[6-9]\d{9}$/;
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const BRANCH_CODE_REGEX = /^[A-Z]{2,5}$/;

export const ENTITY_TYPE_OPTIONS = [
  { value: 'PUBLIC_LIMITED', label: 'Public limited' },
  { value: 'PRIVATE_LIMITED', label: 'Private limited' },
  { value: 'PARTNERSHIP', label: 'Partnership' },
  { value: 'PROPRIETORSHIP', label: 'Proprietorship' },
  { value: 'LLP', label: 'LLP' },
] as const;

export function getEntityTypeLabel(value?: string | null): string {
  const found = ENTITY_TYPE_OPTIONS.find((opt) => opt.value === value);
  if (found) return found.label;
  if (value === 'INDIVIDUAL') return 'Individual';
  if (value === 'OTHER') return 'Other';
  return 'Not set';
}

export function getStateNameByCode(code?: string | null): string | undefined {
  const padded = String(code || '').trim().padStart(2, '0');
  return INDIAN_STATES.find((s) => s.code === padded)?.name;
}

export function normalizePhoneDigits(raw: string): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 10);
}

export function normalizeTitleCase(value: string): string {
  const trimmed = String(value || '').trim().replace(/\s+/g, ' ');
  if (!trimmed) return '';
  return trimmed
    .split(' ')
    .map((word) => {
      if (word.length <= 1) return word.toUpperCase();
      // Preserve intentional acronyms (2-4 uppercase letters like HQ, CBE, GST)
      if (/^[A-Z0-9]{2,4}$/.test(word)) return word;
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

export function extractPanFromGstin(gstinValue?: string | null): string | null {
  const clean = String(gstinValue || '').trim().toUpperCase();
  if (!GSTIN_REGEX.test(clean)) return null;
  const candidate = clean.slice(2, 12);
  return PAN_REGEX.test(candidate) ? candidate : null;
}

export function extractStateCodeFromGstin(gstinValue?: string | null): string | null {
  const clean = String(gstinValue || '').trim().toUpperCase();
  if (clean.length < 2 || !/^\d{2}/.test(clean)) return null;
  return clean.slice(0, 2);
}

export function pan(value: string, required = false): ValidationResult {
  const clean = String(value || '').trim().toUpperCase();
  if (!clean) {
    return required
      ? { valid: false, error: 'PAN is required when GST registration is enabled.' }
      : { valid: true };
  }
  if (!PAN_REGEX.test(clean)) {
    return {
      valid: false,
      error: 'Enter a valid 10-character PAN (5 letters, 4 digits, 1 letter, e.g. ABCDE1234F).',
    };
  }
  return { valid: true };
}

export function cin(value: string, required = false): ValidationResult {
  const clean = String(value || '').trim().toUpperCase();
  if (!clean) {
    return required
      ? { valid: false, error: 'CIN is required.' }
      : { valid: true };
  }
  if (!CIN_REGEX.test(clean)) {
    return {
      valid: false,
      error: 'Enter a valid 21-character CIN (e.g. U62090TZ2026PTC038755).',
    };
  }
  return { valid: true };
}

export function gstin(value: string, required = false): ValidationResult {
  const clean = String(value || '').trim().toUpperCase();
  if (!clean) {
    return required
      ? { valid: false, error: 'GSTIN is required.' }
      : { valid: true };
  }
  if (!GSTIN_REGEX.test(clean)) {
    return {
      valid: false,
      error: 'Enter a valid 15-character GSTIN (e.g. 33ABCDE1234F1Z5).',
    };
  }
  return { valid: true };
}

export function phone(value: string, required = false): ValidationResult {
  const digits = normalizePhoneDigits(value);
  if (!digits) {
    return required
      ? { valid: false, error: 'Business phone number is required.' }
      : { valid: true };
  }
  if (!PHONE_REGEX.test(digits)) {
    return {
      valid: false,
      error: 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
    };
  }
  return { valid: true };
}

export function email(value: string, required = true): ValidationResult {
  const clean = String(value || '').trim();
  if (!clean) {
    return required
      ? { valid: false, error: 'Business email is required.' }
      : { valid: true };
  }
  if (!EMAIL_REGEX.test(clean)) {
    return {
      valid: false,
      error: 'Enter a valid email address (e.g. accounts@company.in).',
    };
  }
  return { valid: true };
}

export function branchCode(
  value: string,
  existingCodes: string[] = [],
): ValidationResult {
  const clean = String(value || '').trim().toUpperCase();
  if (!clean) {
    return { valid: false, error: 'Branch code is required.' };
  }
  if (!BRANCH_CODE_REGEX.test(clean)) {
    return {
      valid: false,
      error: 'Branch code must be 2 to 5 uppercase letters (e.g. TRY, CBE).',
    };
  }
  const normalizedExisting = existingCodes.map((c) => String(c || '').trim().toUpperCase());
  if (normalizedExisting.includes(clean)) {
    return {
      valid: false,
      error: `Branch code "${clean}" is already in use. Choose a unique code.`,
    };
  }
  return { valid: true };
}

export function panMatchesGstin(panValue: string, gstinValue: string): ValidationResult {
  const cleanPan = String(panValue || '').trim().toUpperCase();
  const cleanGstin = String(gstinValue || '').trim().toUpperCase();
  if (!cleanPan || !cleanGstin) return { valid: true };
  if (!PAN_REGEX.test(cleanPan) || !GSTIN_REGEX.test(cleanGstin)) return { valid: true };

  const gstinPan = cleanGstin.slice(2, 12);
  if (cleanPan !== gstinPan) {
    return {
      valid: false,
      error: `PAN (${cleanPan}) does not match characters 3–12 of the GSTIN (${gstinPan}).`,
    };
  }
  return { valid: true };
}

export function gstinMatchesState(gstinValue: string, stateCode: string): ValidationResult {
  const cleanGstin = String(gstinValue || '').trim().toUpperCase();
  const rawStateCode = String(stateCode || '').trim();
  if (!cleanGstin || !rawStateCode || !/^\d{2}/.test(cleanGstin)) {
    return { valid: true };
  }
  const cleanStateCode = rawStateCode.padStart(2, '0');
  const gstinState = cleanGstin.slice(0, 2);
  if (gstinState !== cleanStateCode) {
    const stateName = getStateNameByCode(cleanStateCode);
    const gstinStateName = getStateNameByCode(gstinState);
    const actualDesc = gstinStateName ? `${gstinState} (${gstinStateName})` : gstinState;
    const expectedDesc = stateName ? `${cleanStateCode} (${stateName})` : cleanStateCode;
    return {
      valid: false,
      error: `GSTIN starts with state ${actualDesc}, which does not match operating state ${expectedDesc}.`,
    };
  }
  return { valid: true };
}

export function cinMatchesEntityType(cinValue: string, entityType: string): ValidationResult {
  const cleanCin = String(cinValue || '').trim().toUpperCase();
  const cleanType = String(entityType || '').trim().toUpperCase();
  if (!cleanCin || !cleanType || !CIN_REGEX.test(cleanCin)) {
    return { valid: true };
  }
  const cinCategory = cleanCin.slice(12, 15);
  if (cinCategory === 'PTC' && cleanType !== 'PRIVATE_LIMITED') {
    return {
      valid: false,
      error:
        'CIN contains "PTC" (Private Limited), which conflicts with the selected Entity Type. Select Private limited or fix the CIN.',
    };
  }
  if (cinCategory === 'PLC' && cleanType !== 'PUBLIC_LIMITED') {
    return {
      valid: false,
      error:
        'CIN contains "PLC" (Public Limited), which conflicts with the selected Entity Type. Select Public limited or fix the CIN.',
    };
  }
  return { valid: true };
}

const KNOWN_INDIAN_CITIES: Array<{ city: string; aliases: string[] }> = [
  { city: 'tiruchirappalli', aliases: ['tiruchirappalli', 'trichy'] },
  { city: 'chennai', aliases: ['chennai', 'madras'] },
  { city: 'coimbatore', aliases: ['coimbatore'] },
  { city: 'madurai', aliases: ['madurai'] },
  { city: 'namakkal', aliases: ['namakkal'] },
  { city: 'salem', aliases: ['salem'] },
  { city: 'erode', aliases: ['erode'] },
  { city: 'tirunelveli', aliases: ['tirunelveli'] },
  { city: 'vellore', aliases: ['vellore'] },
  { city: 'thanjavur', aliases: ['thanjavur'] },
  { city: 'bengaluru', aliases: ['bengaluru', 'bangalore'] },
  { city: 'mumbai', aliases: ['mumbai', 'bombay'] },
  { city: 'pune', aliases: ['pune'] },
  { city: 'hyderabad', aliases: ['hyderabad'] },
  { city: 'kochi', aliases: ['kochi', 'cochin'] },
  { city: 'delhi', aliases: ['delhi', 'new delhi'] },
  { city: 'kolkata', aliases: ['kolkata', 'calcutta'] },
  { city: 'ahmedabad', aliases: ['ahmedabad'] },
  { city: 'jaipur', aliases: ['jaipur'] },
  { city: 'surat', aliases: ['surat'] },
];

export function detectCityMismatchWarning(branchName: string, branchCity: string): string | null {
  const nameLower = String(branchName || '').trim().toLowerCase();
  const cityLower = String(branchCity || '').trim().toLowerCase();
  if (!nameLower || !cityLower) return null;

  const mentioned = KNOWN_INDIAN_CITIES.filter((entry) =>
    entry.aliases.some((alias) => new RegExp(`\\b${alias}\\b`, 'i').test(nameLower)),
  );
  if (mentioned.length === 0) return null;

  const matchesLocation = mentioned.some((entry) =>
    entry.aliases.some((alias) => cityLower.includes(alias)),
  );
  if (matchesLocation) return null;

  const mentionedLabel =
    mentioned[0].city.charAt(0).toUpperCase() + mentioned[0].city.slice(1);
  return `Branch name mentions "${mentionedLabel}", but location is "${branchCity.trim()}".`;
}
