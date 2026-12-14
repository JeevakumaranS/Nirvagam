import { INDIAN_STATES } from './indian-states';
import { STATE_PINCODE_PREFIXES } from './indian-validation';

export interface PincodeLookupResult {
  pincode: string;
  stateCode: string;
  stateName: string;
  regionHint: string;
}

const PREFIX_TO_STATE_CODE: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const [stateCode, prefixes] of Object.entries(STATE_PINCODE_PREFIXES)) {
    for (const prefix of prefixes) {
      if (!map[prefix]) map[prefix] = stateCode;
    }
  }
  return map;
})();

const STATE_NAME_MAP: Record<string, string> = Object.fromEntries(
  INDIAN_STATES.map((s) => [s.code, s.name]),
);

/** Approximate postal zone coordinates (lat, lon) by 1st pincode digit (1–8) for distance estimation. */
const ZONE_CENTERS: Record<string, [number, number]> = {
  '1': [28.61, 77.21], // Delhi / North
  '2': [26.85, 80.95], // UP / Uttarakhand
  '3': [23.02, 72.57], // Rajasthan / Gujarat
  '4': [19.08, 72.88], // Maharashtra / MP / CG / Goa
  '5': [15.36, 76.47], // AP / Telangana / Karnataka
  '6': [11.94, 78.69], // Tamil Nadu / Kerala / Puducherry
  '7': [22.57, 88.36], // WB / Odisha / NE
  '8': [25.6, 85.14], // Bihar / Jharkhand
};

export function formatStateCodeLabel(stateCode?: string | null): string {
  const padded = String(stateCode || '').trim().padStart(2, '0');
  const name = STATE_NAME_MAP[padded];
  return name ? `${padded} – ${name}` : padded || '—';
}

export function lookupPincodeState(pincodeRaw: string): PincodeLookupResult | null {
  const pin = pincodeRaw.trim();
  if (!/^[1-8]\d{5}$/.test(pin)) return null;
  const prefix = pin.slice(0, 2);
  const stateCode = PREFIX_TO_STATE_CODE[prefix];
  if (!stateCode) return null;
  const stateName = STATE_NAME_MAP[stateCode] || `State ${stateCode}`;
  return {
    pincode: pin,
    stateCode,
    stateName,
    regionHint: `${stateCode} – ${stateName}`,
  };
}

export function validateEwbPincode(
  pincodeRaw: string,
  label = 'Pincode',
): { error: string | null; lookup: PincodeLookupResult | null } {
  const pin = pincodeRaw.trim();
  if (!pin) {
    return { error: `${label} is required.`, lookup: null };
  }
  if (!/^\d{6}$/.test(pin)) {
    return { error: `${label} must be exactly 6 digits.`, lookup: null };
  }
  if (pin.startsWith('0') || !/^[1-8]/.test(pin)) {
    return { error: `${label} must start with a digit from 1 to 8.`, lookup: null };
  }
  const lookup = lookupPincodeState(pin);
  if (!lookup) {
    return { error: `${label} "${pin}" is not a valid Indian pincode.`, lookup: null };
  }
  return { error: null, lookup };
}

/**
 * Deterministic pincode-to-pincode road distance estimator (1–4000 km)
 * used as the NIC pincode-distance lookup.
 */
export function calculatePincodeDistanceKm(fromPinRaw: string, toPinRaw: string): number | null {
  const from = lookupPincodeState(fromPinRaw);
  const to = lookupPincodeState(toPinRaw);
  if (!from || !to) return null;

  if (from.pincode === to.pincode) return 10;
  if (from.pincode.slice(0, 3) === to.pincode.slice(0, 3)) {
    const diff = Math.abs(Number(from.pincode.slice(3)) - Number(to.pincode.slice(3)));
    return Math.max(15, Math.min(80, 15 + Math.round(diff * 0.06)));
  }
  if (from.pincode.slice(0, 2) === to.pincode.slice(0, 2)) {
    const diff = Math.abs(Number(from.pincode.slice(2)) - Number(to.pincode.slice(2)));
    return Math.max(60, Math.min(350, 60 + Math.round(diff * 0.03)));
  }

  const [lat1, lon1] = ZONE_CENTERS[from.pincode[0]] || [20.59, 78.96];
  const [lat2, lon2] = ZONE_CENTERS[to.pincode[0]] || [20.59, 78.96];
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const straightKm = 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const subOffset = (Math.abs(Number(from.pincode.slice(1, 3)) - Number(to.pincode.slice(1, 3))) % 15) * 12;
  const roadKm = Math.round(Math.max(120, straightKm * 1.22 + subOffset));
  return Math.min(4000, Math.max(1, roadKm));
}

export function validateEwbDistance(
  raw: string,
  calculatedKm: number | null,
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Distance is required.';
  if (!/^\d+$/.test(trimmed)) return 'Distance must be a whole number (integer).';
  const val = Number(trimmed);
  if (!Number.isInteger(val) || val < 1 || val > 4000) {
    return 'Distance must be between 1 and 4000 km.';
  }
  if (calculatedKm !== null && calculatedKm > 0) {
    const tolerance = Math.max(1, Math.round(calculatedKm * 0.1));
    const minAllowed = Math.max(1, calculatedKm - tolerance);
    const maxAllowed = Math.min(4000, calculatedKm + tolerance);
    if (val < minAllowed || val > maxAllowed) {
      return `Manual override must be within ±10% of calculated distance (${minAllowed}–${maxAllowed} km).`;
    }
  }
  return null;
}

export function normalizeVehicleNumber(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toUpperCase();
}

const VEHICLE_NUMBER_REGEX =
  /^([A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2}|[A-Z]{2}[0-9]{2}TR[0-9]{4})$/;

export function validateVehicleNumber(raw: string): string | null {
  const clean = normalizeVehicleNumber(raw);
  if (!clean) return null;
  if (!VEHICLE_NUMBER_REGEX.test(clean)) {
    return 'Enter a valid Vehicle Number (e.g. TN01AB1234, 22BH1234AA, or TN01TR1234).';
  }
  return null;
}

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const TRANSIN_NUMERIC_REGEX = /^[0-9]{15}$/;
const TRANSIN_ALPHA_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{2}[A-Z0-9]$/;

export function validateTransporterId(raw: string): string | null {
  const clean = raw.trim().toUpperCase();
  if (!clean) return null;
  if (clean.length !== 15) {
    return 'Transporter ID must be 15 characters (GSTIN or 15-digit TRANSIN).';
  }
  if (
    !GSTIN_REGEX.test(clean) &&
    !TRANSIN_NUMERIC_REGEX.test(clean) &&
    !TRANSIN_ALPHA_REGEX.test(clean)
  ) {
    return 'Enter a valid 15-character GSTIN or 15-digit TRANSIN.';
  }
  return null;
}
