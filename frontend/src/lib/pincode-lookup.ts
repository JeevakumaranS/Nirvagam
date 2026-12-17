export interface PincodeLookupResult {
  pincode: string;
  city: string;
  state: string;
}

export async function lookupIndianPincode(
  rawPincode: string,
  signal?: AbortSignal,
): Promise<PincodeLookupResult> {
  const pincode = String(rawPincode || '').replace(/\D/g, '').slice(0, 6);
  if (!/^\d{6}$/.test(pincode)) {
    throw new Error('Enter a valid 6-digit PIN.');
  }

  const response = await fetch(`https://api.zippopotam.us/in/${pincode}`, {
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new Error('PIN lookup failed.');

  const payload = await response.json();
  const place = payload?.places?.[0];
  if (!place) throw new Error('PIN location was not found.');

  return {
    pincode,
    city: String(place['place name'] || '').trim(),
    state: String(place.state || '').trim(),
  };
}
