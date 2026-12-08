/**
 * Address / map-pin rules shared by the profile address editor.
 *
 * Mirrors the Channel Partner web portal (features/profile/address-section.tsx and
 * components/address-location-map.tsx) and the server check in
 * channelPartners:updateAddressDetails (`isUsableCoordinate`), so the app never sends a
 * coordinate the server would reject.
 */

export interface LatLng {
  lat: number;
  lng: number;
}

export interface AddressFields {
  address: string;
  city: string;
  state: string;
  pincode: string;
}

/** Finite, in range, and not the 0,0 "null island" placeholder. */
export function isUsablePin(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (Math.abs(lat) < 1e-6 && Math.abs(lng) < 1e-6) return false;
  return true;
}

/** A saved partner pin, or null when it is missing or unusable (a saved 0,0 counts as no pin). */
export function savedPin(lat: unknown, lng: unknown): LatLng | null {
  return isUsablePin(lat, lng) ? { lat: lat as number, lng: lng as number } : null;
}

export const PINCODE_RE = /^\d{6}$/;

export function cleanPincode(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 6);
}

/** "street, city, state, pincode" with blanks dropped — the geocoding query. */
export function buildAddressQuery(f: AddressFields): string {
  return [f.address, f.city, f.state, cleanPincode(f.pincode)]
    .map((p) => p.trim())
    .filter(Boolean)
    .join(", ");
}

/**
 * Enough typed information to look the address up: a street line of 5+ characters, plus a
 * city or a full PIN code, and a combined query of 12+ characters (same floor as the web).
 */
export function canLookupAddress(f: AddressFields): boolean {
  if (f.address.trim().length < 5) return false;
  if (!f.city.trim() && !PINCODE_RE.test(cleanPincode(f.pincode))) return false;
  return buildAddressQuery(f).length >= 12;
}

/** Field-by-field equality after trimming (used to detect an edited address). */
export function sameAddress(a: AddressFields, b: AddressFields): boolean {
  return (
    a.address.trim() === b.address.trim() &&
    a.city.trim() === b.city.trim() &&
    a.state.trim() === b.state.trim() &&
    cleanPincode(a.pincode) === cleanPincode(b.pincode)
  );
}

export function formatCoord(n: number): string {
  return n.toFixed(6);
}

export type AddressValidation = Partial<Record<keyof AddressFields, string>>;

/** Same limits as the server (address 1-500, city/state 1-150, exactly 6 PIN digits). */
export function validateAddress(f: AddressFields): AddressValidation {
  const errors: AddressValidation = {};
  const address = f.address.trim();
  if (!address) errors.address = "Enter your office address.";
  else if (address.length > 500) errors.address = "Keep the address under 500 characters.";
  if (!PINCODE_RE.test(cleanPincode(f.pincode))) errors.pincode = "Enter a 6-digit PIN code.";
  const city = f.city.trim();
  if (!city) errors.city = "Enter the city or district.";
  else if (city.length > 150) errors.city = "Keep this under 150 characters.";
  const state = f.state.trim();
  if (!state) errors.state = "Enter the state.";
  else if (state.length > 150) errors.state = "Keep this under 150 characters.";
  return errors;
}
