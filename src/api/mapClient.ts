/**
 * Address search and reverse geocoding for the office-location pin.
 *
 * Uses the Channel Partner portal's existing server-side map proxies (the same routes the web
 * portal's address map falls back to), so no maps API key is shipped in the app:
 * - GET {portal}/api/map/address-search?query=&limit=  → map service search, with coordinates
 * - GET {portal}/api/map/reverse-geocode?lat=&lng=     → Google (server key) / OSM Nominatim
 *
 * The authenticated AIRIX route /api/v1/airix/location/autocomplete returns suggestion text
 * only (no coordinates), so it cannot place a pin; see docs/qa/REPORT.md.
 */
import { ENV } from "../config/env";
import { isUsablePin } from "../utils/geo";

const TIMEOUT_MS = 8000;

export interface AddressCandidate {
  id: string;
  title: string;
  address: string;
  lat: number;
  lng: number;
}

export interface ReverseGeocodeResult {
  displayName: string;
  city?: string;
  state?: string;
  pincode?: string;
}

export class MapLookupError extends Error {
  constructor(
    message: string,
    readonly kind: "network" | "timeout" | "server",
  ) {
    super(message);
  }
}

/** Parses the map service's `{ results: [{ placeId, name, address, location: {lat,lng} }] }`. */
export function parseSearchResults(json: unknown): AddressCandidate[] {
  const results = json && typeof json === "object" ? (json as { results?: unknown }).results : undefined;
  if (!Array.isArray(results)) return [];
  const out: AddressCandidate[] = [];
  const seen = new Set<string>();
  results.forEach((r, i) => {
    if (!r || typeof r !== "object") return;
    const rec = r as Record<string, unknown>;
    const loc = rec.location as { lat?: unknown; lng?: unknown } | undefined;
    const lat = typeof loc?.lat === "number" ? loc.lat : Number(loc?.lat);
    const lng = typeof loc?.lng === "number" ? loc.lng : Number(loc?.lng);
    if (!isUsablePin(lat, lng)) return;
    const title = typeof rec.name === "string" ? rec.name.trim() : "";
    const address = typeof rec.address === "string" ? rec.address.trim() : "";
    if (!title && !address) return;
    const id = typeof rec.placeId === "string" && rec.placeId ? rec.placeId : `${lat},${lng},${i}`;
    if (seen.has(id)) return;
    seen.add(id);
    out.push({ id, title: title || address, address: address || title, lat, lng });
  });
  return out;
}

/** Parses the Nominatim-shaped reverse-geocode payload. */
export function parseReverseGeocode(json: unknown): ReverseGeocodeResult | null {
  if (!json || typeof json !== "object") return null;
  const rec = json as { display_name?: unknown; address?: Record<string, unknown> };
  const displayName = typeof rec.display_name === "string" ? rec.display_name.trim() : "";
  if (!displayName) return null;
  const a = rec.address ?? {};
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  return {
    displayName,
    city: str(a.city) ?? str(a.town) ?? str(a.village) ?? str(a.state_district),
    state: str(a.state),
    pincode: str(a.postcode),
  };
}

async function getJson(path: string, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const res = await fetch(`${ENV.portalWebUrl}${path}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) throw new MapLookupError(`Location service returned ${res.status}`, "server");
    return await res.json();
  } catch (err) {
    if (err instanceof MapLookupError) throw err;
    if (controller.signal.aborted && !signal?.aborted) {
      throw new MapLookupError("The location service is taking too long.", "timeout");
    }
    if (signal?.aborted) throw err;
    throw new MapLookupError("Couldn't reach the location service.", "network");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

export const mapClient = {
  async searchAddress(query: string, opts: { signal?: AbortSignal; limit?: number } = {}) {
    const q = query.trim();
    if (q.length < 2) return [];
    const limit = Math.min(Math.max(opts.limit ?? 5, 1), 10);
    const json = await getJson(
      `/api/map/address-search?query=${encodeURIComponent(`${q}, India`)}&limit=${limit}`,
      opts.signal,
    );
    return parseSearchResults(json);
  },

  async reverseGeocode(lat: number, lng: number, signal?: AbortSignal) {
    if (!isUsablePin(lat, lng)) return null;
    const json = await getJson(`/api/map/reverse-geocode?lat=${lat}&lng=${lng}`, signal);
    return parseReverseGeocode(json);
  },
};
