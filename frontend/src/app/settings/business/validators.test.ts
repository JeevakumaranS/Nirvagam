import {
  pan,
  cin,
  gstin,
  phone,
  email,
  branchCode,
  panMatchesGstin,
  gstinMatchesState,
  cinMatchesEntityType,
  detectCityMismatchWarning,
  normalizeTitleCase,
  normalizePhoneDigits,
  extractPanFromGstin,
} from './validators';

describe('Business Settings Validators', () => {
  describe('pan', () => {
    it('accepts a valid uppercase or lowercase PAN', () => {
      expect(pan('ABCDE1234F', true)).toEqual({ valid: true });
      expect(pan('  abcde1234f  ', true)).toEqual({ valid: true });
    });

    it('allows empty when optional, rejects empty when required', () => {
      expect(pan('', false)).toEqual({ valid: true });
      const res = pan('', true);
      expect(res.valid).toBe(false);
      expect(res.error).toMatch(/required/i);
    });

    it('rejects malformed PAN values', () => {
      expect(pan('12345ABCDE', true).valid).toBe(false);
      expect(pan('ABCDE1234', true).valid).toBe(false);
      expect(pan('ABCDE12345', true).valid).toBe(false);
      expect(pan('ABCD12345F', true).valid).toBe(false);
    });
  });

  describe('cin', () => {
    it('accepts valid U and L 21-char CINs', () => {
      expect(cin('U62090TZ2026PTC038755')).toEqual({ valid: true });
      expect(cin('L17110MH1973PLC019786')).toEqual({ valid: true });
      expect(cin('  u62090tz2026ptc038755  ')).toEqual({ valid: true });
    });

    it('allows empty when optional, rejects empty when required', () => {
      expect(cin('', false)).toEqual({ valid: true });
      expect(cin('', true).valid).toBe(false);
    });

    it('rejects invalid CIN formats', () => {
      expect(cin('X62090TZ2026PTC038755').valid).toBe(false);
      expect(cin('U62090TZ2026PTC03875').valid).toBe(false);
      expect(cin('INVALIDCIN').valid).toBe(false);
    });
  });

  describe('gstin', () => {
    it('accepts valid 15-char GSTINs', () => {
      expect(gstin('27ABCDE1234F1Z5')).toEqual({ valid: true });
      expect(gstin('33AABCU9603R1ZM')).toEqual({ valid: true });
      expect(gstin(' 33aabcu9603r1zm ')).toEqual({ valid: true });
    });

    it('allows empty when optional, rejects empty when required', () => {
      expect(gstin('', false)).toEqual({ valid: true });
      expect(gstin('', true).valid).toBe(false);
    });

    it('rejects invalid GSTINs (bad Z position, 0 entity code, wrong length)', () => {
      expect(gstin('27ABCDE1234F0Z5').valid).toBe(false); // 0 not allowed in 13th char
      expect(gstin('27ABCDE1234F1A5').valid).toBe(false); // 14th char must be Z
      expect(gstin('27ABCDE1234F1Z').valid).toBe(false);  // too short
      expect(gstin('AAABCDE1234F1Z5').valid).toBe(false); // first 2 must be digits
    });
  });

  describe('phone', () => {
    it('accepts valid 10-digit Indian mobile numbers and +91 prefixed numbers', () => {
      expect(phone('9876543210', true)).toEqual({ valid: true });
      expect(phone('6000000000', true)).toEqual({ valid: true });
      expect(phone('+91 9876543210', true)).toEqual({ valid: true });
    });

    it('allows empty when optional, rejects empty when required', () => {
      expect(phone('', false)).toEqual({ valid: true });
      expect(phone('', true).valid).toBe(false);
    });

    it('rejects numbers not starting with 6-9 or wrong length', () => {
      expect(phone('5876543210', true).valid).toBe(false);
      expect(phone('1234567890', true).valid).toBe(false);
      expect(phone('987654321', true).valid).toBe(false);
    });

    it('normalizes digits with +91 prefix', () => {
      expect(normalizePhoneDigits('+91 98765-43210')).toBe('9876543210');
      expect(normalizePhoneDigits('919876543210')).toBe('9876543210');
      expect(normalizePhoneDigits('9876543210123')).toBe('9876543210');
    });
  });

  describe('email', () => {
    it('accepts valid emails', () => {
      expect(email('accounts@pothys.in')).toEqual({ valid: true });
      expect(email('  billing+gst@company.co.in  ')).toEqual({ valid: true });
    });

    it('rejects empty when required and allows empty when optional', () => {
      expect(email('', true).valid).toBe(false);
      expect(email('', false)).toEqual({ valid: true });
    });

    it('rejects invalid email formats', () => {
      expect(email('not-an-email').valid).toBe(false);
      expect(email('user@domain').valid).toBe(false);
      expect(email('@domain.com').valid).toBe(false);
    });
  });

  describe('branchCode', () => {
    it('accepts 2-5 uppercase letters that are unique', () => {
      expect(branchCode('TRY', ['CBE', 'MDU'])).toEqual({ valid: true });
      expect(branchCode('hq', ['CBE'])).toEqual({ valid: true });
      expect(branchCode('ABCDE', [])).toEqual({ valid: true });
    });

    it('rejects empty, <2 chars, >5 chars, digits, or duplicates', () => {
      expect(branchCode('', []).valid).toBe(false);
      expect(branchCode('A', []).valid).toBe(false);
      expect(branchCode('ABCDEF', []).valid).toBe(false);
      expect(branchCode('TR1', []).valid).toBe(false);
      expect(branchCode('TRY', ['try', 'CBE']).valid).toBe(false);
    });
  });

  describe('panMatchesGstin', () => {
    it('passes when PAN matches GSTIN chars 3-12', () => {
      expect(panMatchesGstin('ABCDE1234F', '27ABCDE1234F1Z5')).toEqual({ valid: true });
      expect(panMatchesGstin('abcde1234f', '33abcde1234f1z5')).toEqual({ valid: true });
    });

    it('skips when either is empty or malformed', () => {
      expect(panMatchesGstin('', '27ABCDE1234F1Z5')).toEqual({ valid: true });
      expect(panMatchesGstin('ABCDE1234F', '')).toEqual({ valid: true });
      expect(panMatchesGstin('BAD', '27ABCDE1234F1Z5')).toEqual({ valid: true });
    });

    it('fails when PAN differs from GSTIN chars 3-12', () => {
      const res = panMatchesGstin('ZZZZZ9999Z', '27ABCDE1234F1Z5');
      expect(res.valid).toBe(false);
      expect(res.error).toContain('ABCDE1234F');
    });
  });

  describe('gstinMatchesState', () => {
    it('passes when GSTIN first 2 digits match stateCode', () => {
      expect(gstinMatchesState('33ABCDE1234F1Z5', '33')).toEqual({ valid: true });
      expect(gstinMatchesState('07ABCDE1234F1Z5', '7')).toEqual({ valid: true });
    });

    it('fails when GSTIN state code differs from operating state', () => {
      const res = gstinMatchesState('27ABCDE1234F1Z5', '33');
      expect(res.valid).toBe(false);
      expect(res.error).toContain('27');
      expect(res.error).toContain('33');
    });

    it('skips when GSTIN or stateCode is empty', () => {
      expect(gstinMatchesState('', '33')).toEqual({ valid: true });
      expect(gstinMatchesState('27ABCDE1234F1Z5', '')).toEqual({ valid: true });
    });
  });

  describe('cinMatchesEntityType', () => {
    it('passes when PTC matches PRIVATE_LIMITED and PLC matches PUBLIC_LIMITED', () => {
      expect(cinMatchesEntityType('U62090TZ2026PTC038755', 'PRIVATE_LIMITED')).toEqual({ valid: true });
      expect(cinMatchesEntityType('L17110MH1973PLC019786', 'PUBLIC_LIMITED')).toEqual({ valid: true });
    });

    it('fails when PTC conflicts with PUBLIC_LIMITED or PLC conflicts with PRIVATE_LIMITED', () => {
      const ptcErr = cinMatchesEntityType('U62090TZ2026PTC038755', 'PUBLIC_LIMITED');
      expect(ptcErr.valid).toBe(false);
      expect(ptcErr.error).toContain('PTC');

      const plcErr = cinMatchesEntityType('L17110MH1973PLC019786', 'PRIVATE_LIMITED');
      expect(plcErr.valid).toBe(false);
      expect(plcErr.error).toContain('PLC');
    });

    it('skips when CIN is empty or invalid', () => {
      expect(cinMatchesEntityType('', 'PUBLIC_LIMITED')).toEqual({ valid: true });
      expect(cinMatchesEntityType('INVALID', 'PUBLIC_LIMITED')).toEqual({ valid: true });
    });
  });

  describe('helpers', () => {
    it('detects branch name city mismatch against location', () => {
      expect(detectCityMismatchWarning('Pothys Namakkal', 'Chennai')).toContain('Namakkal');
      expect(detectCityMismatchWarning('Pothys Trichy', 'Tiruchirappalli')).toBeNull();
      expect(detectCityMismatchWarning('Main Flagship', 'Chennai')).toBeNull();
    });

    it('normalizes title case while preserving short acronyms', () => {
      expect(normalizeTitleCase('  pothys   namakkal  ')).toBe('Pothys Namakkal');
      expect(normalizeTitleCase('pothys HQ branch')).toBe('Pothys HQ Branch');
    });

    it('extracts PAN from valid GSTIN', () => {
      expect(extractPanFromGstin('27ABCDE1234F1Z5')).toBe('ABCDE1234F');
      expect(extractPanFromGstin('invalid')).toBeNull();
    });
  });
});
