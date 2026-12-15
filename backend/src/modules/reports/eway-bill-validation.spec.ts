const {
  calculatePincodeDistanceKm,
  formatStateCodeLabel,
  lookupPincodeState,
  normalizeVehicleNumber,
  validateEwbDistance,
  validateEwbPincode,
  validateTransporterId,
  validateVehicleNumber,
} = require('../../../../frontend/src/lib/eway-bill-validation');

describe('E-Way Bill Validators', () => {
  describe('Pincode validation & state lookup', () => {
    it('accepts valid 6-digit pincodes (first digit 1-8) and resolves state', () => {
      const trichy = validateEwbPincode('620001', 'From Pincode');
      expect(trichy.error).toBeNull();
      expect(trichy.lookup).toEqual({
        pincode: '620001',
        stateCode: '33',
        stateName: 'Tamil Nadu',
        regionHint: '33 – Tamil Nadu',
      });

      const blr = lookupPincodeState('560001');
      expect(blr?.stateCode).toBe('29');
      expect(blr?.stateName).toBe('Karnataka');
    });

    it('rejects pincodes starting with 0, 9, non-6-digit, or invalid prefix like 558666', () => {
      expect(validateEwbPincode('012345', 'From Pincode').error).toMatch(/1 to 8/);
      expect(validateEwbPincode('912345', 'From Pincode').error).toMatch(/1 to 8/);
      expect(validateEwbPincode('62001', 'From Pincode').error).toMatch(/6 digits/);
      expect(validateEwbPincode('558666', 'To Pincode').error).toMatch(/not a valid Indian pincode/);
    });

    it('formats Place of Supply state code label as "33 – Tamil Nadu"', () => {
      expect(formatStateCodeLabel('33')).toBe('33 – Tamil Nadu');
      expect(formatStateCodeLabel('29')).toBe('29 – Karnataka');
    });
  });

  describe('Distance calculation & ±10% manual override', () => {
    it('calculates positive distance between valid pincodes and enforces ±10% override', () => {
      const dist = calculatePincodeDistanceKm('620001', '560001');
      expect(dist).not.toBeNull();
      expect(dist!).toBeGreaterThanOrEqual(1);
      expect(dist!).toBeLessThanOrEqual(4000);

      expect(validateEwbDistance(String(dist!), dist)).toBeNull();
      expect(validateEwbDistance(String(Math.round(dist! * 1.05)), dist)).toBeNull();
      expect(validateEwbDistance(String(dist! + 200), dist)).toMatch(/±10%/);
    });

    it('requires integer between 1 and 4000', () => {
      expect(validateEwbDistance('0', null)).toMatch(/1 and 4000/);
      expect(validateEwbDistance('4001', null)).toMatch(/1 and 4000/);
      expect(validateEwbDistance('12.5', null)).toMatch(/whole number/);
    });
  });

  describe('Vehicle number normalization & validation', () => {
    it('auto-uppercases and strips spaces/hyphens, accepts standard, BH, and TR formats', () => {
      expect(normalizeVehicleNumber('tn-01 ab 1234')).toBe('TN01AB1234');
      expect(validateVehicleNumber('tn-01 ab 1234')).toBeNull();
      expect(validateVehicleNumber('22 BH 1234 AA')).toBeNull();
      expect(validateVehicleNumber('TN01TR1234')).toBeNull();
      expect(validateVehicleNumber('BAD123')).toMatch(/valid Vehicle Number/);
    });
  });

  describe('Transporter ID (GSTIN / 15-digit TRANSIN)', () => {
    it('accepts valid 15-char GSTIN and 15-digit TRANSIN, rejects invalid values', () => {
      expect(validateTransporterId('33abcde1234f1z5')).toBeNull();
      expect(validateTransporterId('291234567890123')).toBeNull();
      expect(validateTransporterId('SHORT')).toMatch(/15 characters/);
    });
  });
});
