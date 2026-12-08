import { describe, expect, it } from "vitest";
import { parseReverseGeocode, parseSearchResults } from "../api/mapClient";
import {
  buildAddressQuery,
  canLookupAddress,
  cleanPincode,
  isUsablePin,
  sameAddress,
  savedPin,
  validateAddress,
} from "../utils/geo";

const base = { address: "12, 2nd Avenue, Anna Nagar", city: "Chennai", state: "Tamil Nadu", pincode: "600040" };

describe("isUsablePin", () => {
  it("accepts a real coordinate", () => expect(isUsablePin(13.0849, 80.2101)).toBe(true));
  it("rejects 0,0", () => expect(isUsablePin(0, 0)).toBe(false));
  it("rejects out-of-range values", () => {
    expect(isUsablePin(91, 80)).toBe(false);
    expect(isUsablePin(13, -181)).toBe(false);
  });
  it("rejects NaN, Infinity and non-numbers", () => {
    expect(isUsablePin(Number.NaN, 80)).toBe(false);
    expect(isUsablePin(13, Number.POSITIVE_INFINITY)).toBe(false);
    expect(isUsablePin("13", "80")).toBe(false);
    expect(isUsablePin(undefined, undefined)).toBe(false);
  });
  it("treats a saved 0,0 as no pin", () => expect(savedPin(0, 0)).toBeNull());
});

describe("address lookup rules", () => {
  it("needs a street line of 5+ chars", () => {
    expect(canLookupAddress({ ...base, address: "12" })).toBe(false);
  });
  it("needs a city or a full PIN code", () => {
    expect(canLookupAddress({ ...base, city: "", pincode: "600" })).toBe(false);
    expect(canLookupAddress({ ...base, city: "", pincode: "600040" })).toBe(true);
    expect(canLookupAddress({ ...base, pincode: "" })).toBe(true);
  });
  it("builds the query in street, city, state, pin order and drops blanks", () => {
    expect(buildAddressQuery({ ...base, state: " " })).toBe("12, 2nd Avenue, Anna Nagar, Chennai, 600040");
  });
  it("cleans PIN input", () => expect(cleanPincode("600 040-9")).toBe("600040"));
  it("detects an edited address (used to drop a stale pin)", () => {
    expect(sameAddress(base, { ...base, address: ` ${base.address} ` })).toBe(true);
    expect(sameAddress(base, { ...base, city: "Madurai" })).toBe(false);
  });
});

describe("validateAddress", () => {
  it("passes a complete address", () => expect(validateAddress(base)).toEqual({}));
  it("flags each missing field", () => {
    const e = validateAddress({ address: " ", city: "", state: "", pincode: "6000" });
    expect(Object.keys(e).sort()).toEqual(["address", "city", "pincode", "state"]);
  });
  it("enforces the server's length limits", () => {
    expect(validateAddress({ ...base, address: "x".repeat(501) }).address).toBeTruthy();
    expect(validateAddress({ ...base, city: "x".repeat(151) }).city).toBeTruthy();
  });
});

describe("map service parsing", () => {
  it("keeps results with usable coordinates and drops 0,0 and duplicates", () => {
    const out = parseSearchResults({
      results: [
        { placeId: "a", name: "Anna Nagar", address: "Anna Nagar, Chennai", location: { lat: 13.08, lng: 80.21 } },
        { placeId: "a", name: "Dup", address: "Dup", location: { lat: 13.08, lng: 80.21 } },
        { placeId: "b", name: "Null island", address: "x", location: { lat: 0, lng: 0 } },
        { placeId: "c", name: "No location", address: "y" },
      ],
    });
    expect(out.map((c) => c.id)).toEqual(["a"]);
  });
  it("returns [] for malformed payloads", () => {
    expect(parseSearchResults(null)).toEqual([]);
    expect(parseSearchResults({ results: "nope" })).toEqual([]);
  });
  it("reads a Nominatim-shaped reverse result", () => {
    const r = parseReverseGeocode({
      display_name: "2nd Avenue, Anna Nagar, Chennai, Tamil Nadu, 600040, India",
      address: { city: "Chennai", state: "Tamil Nadu", postcode: "600040" },
    });
    expect(r).toEqual({
      displayName: "2nd Avenue, Anna Nagar, Chennai, Tamil Nadu, 600040, India",
      city: "Chennai",
      state: "Tamil Nadu",
      pincode: "600040",
    });
    expect(parseReverseGeocode({})).toBeNull();
  });
});
