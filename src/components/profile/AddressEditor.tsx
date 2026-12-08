import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { Check, CheckCircle2, MapPin, MapPinned, RotateCcw, Search, X } from "lucide-react-native";
import { airixClient, type PostOfficeEntry } from "../../api/airixClient";
import { mapClient, MapLookupError, type AddressCandidate } from "../../api/mapClient";
import { useTheme } from "../../theme/ThemeProvider";
import {
  buildAddressQuery,
  canLookupAddress,
  cleanPincode,
  formatCoord,
  PINCODE_RE,
  savedPin,
  validateAddress,
  type AddressFields,
  type AddressValidation,
  type LatLng,
} from "../../utils/geo";
import { AppButton } from "../ui/AppButton";
import { AppInput } from "../ui/AppInput";
import { AppText } from "../ui/AppText";
import { LocationMap } from "./LocationMap";

const LOOKUP_DEBOUNCE_MS = 800;

type PinState =
  | { kind: "none" }
  /** Shown on the map but not yet accepted; never saved. */
  | { kind: "candidate"; pin: LatLng; label?: string }
  /** Accepted by the user (or the untouched saved pin); only this is sent to the server. */
  | { kind: "confirmed"; pin: LatLng; label?: string };

type LookupStatus = "idle" | "loading" | "done" | "error";

export interface AddressSaveValues extends AddressFields {
  pin: LatLng | null;
}

/**
 * Office address editor: manual address entry first, then an optional, confirmed map pin.
 *
 * 1. Street address, PIN code, city/district, state. A full PIN code looks up city and state
 *    through the existing AIRIX PIN endpoint; typed values are only replaced by a new PIN.
 * 2. Once enough is typed, address suggestions come from the portal's server-side map
 *    proxy. Picking one (or tapping the map) shows a candidate pin the user can drag.
 * 3. Only "Use this location" fills latitude/longitude. Editing any address field drops
 *    the pin, so stale coordinates can never be saved for a new address.
 */
export function AddressEditor({
  initial,
  token,
  saving,
  onCancel,
  onSave,
  onMapTouch,
}: {
  initial: AddressFields & { lat?: number; lng?: number };
  token?: string;
  saving: boolean;
  onCancel: () => void;
  onSave: (values: AddressSaveValues) => void;
  onMapTouch?: (active: boolean) => void;
}) {
  const { colors } = useTheme();

  const [fields, setFields] = useState<AddressFields>({
    address: initial.address,
    city: initial.city,
    state: initial.state,
    pincode: cleanPincode(initial.pincode),
  });
  const [errors, setErrors] = useState<AddressValidation>({});
  const [pinError, setPinError] = useState<string | null>(null);

  const initialPin = savedPin(initial.lat, initial.lng);
  const [pinState, setPinState] = useState<PinState>(
    initialPin ? { kind: "confirmed", pin: initialPin, label: "Saved office location" } : { kind: "none" },
  );
  const [showMap, setShowMap] = useState(false);
  const [nearLabel, setNearLabel] = useState<string | null>(null);

  // PIN code → city/state (existing AIRIX lookup).
  const [offices, setOffices] = useState<PostOfficeEntry[]>([]);
  const [pinLookup, setPinLookup] = useState<"idle" | "loading" | "none" | "error">("idle");
  const lastLookedUpPin = useRef(cleanPincode(initial.pincode));

  // Address suggestions.
  const [suggestions, setSuggestions] = useState<AddressCandidate[]>([]);
  const [lookup, setLookup] = useState<LookupStatus>("idle");
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const lookupRun = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [edited, setEdited] = useState(false);

  /** Any address change (typed or filled from the PIN) invalidates the pin and any lookup. */
  const changeFields = useCallback((patch: Partial<AddressFields>) => {
    setFields((f) => ({ ...f, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      (Object.keys(patch) as (keyof AddressFields)[]).forEach((k) => delete next[k]);
      return next;
    });
    setEdited(true);
    setPinState({ kind: "none" });
    setNearLabel(null);
    setPinError(null);
    setSuggestions([]);
    setLookup("idle");
    setLookupMessage(null);
    lookupRun.current += 1;
    abortRef.current?.abort();
  }, []);

  // ---- PIN code lookup ---------------------------------------------------------------
  useEffect(() => {
    const pin = fields.pincode;
    if (!PINCODE_RE.test(pin) || pin === lastLookedUpPin.current) {
      if (!PINCODE_RE.test(pin)) {
        setOffices([]);
        setPinLookup("idle");
      }
      return;
    }
    const firstLookup = lastLookedUpPin.current === "" || lastLookedUpPin.current === cleanPincode(initial.pincode);
    let cancelled = false;
    setPinLookup("loading");
    airixClient
      .lookupPincode(pin, token)
      .then((res) => {
        if (cancelled) return;
        lastLookedUpPin.current = pin;
        setOffices(res.offices.slice(0, 6));
        const withDistrict = res.offices.find((o) => o.District && o.District !== "NA");
        const withState = res.offices.find((o) => o.State && o.State !== "NA");
        if (!withDistrict && !withState) {
          setPinLookup("none");
          return;
        }
        setPinLookup("idle");
        setFields((f) => {
          if (f.pincode !== pin) return f; // the user typed on meanwhile
          // First lookup only fills blanks; a different PIN later replaces both.
          const city = withDistrict && (!f.city.trim() || !firstLookup) ? withDistrict.District : f.city;
          const state = withState && (!f.state.trim() || !firstLookup) ? withState.State : f.state;
          if (city === f.city && state === f.state) return f;
          setPinState({ kind: "none" });
          setNearLabel(null);
          return { ...f, city, state };
        });
      })
      .catch(() => {
        if (!cancelled) setPinLookup("error");
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields.pincode, token]);

  // ---- Address suggestions (debounced, stale-safe) -------------------------------------
  useEffect(() => {
    if (!edited && pinState.kind === "confirmed") return; // untouched saved pin
    if (pinState.kind !== "none") return;
    if (!canLookupAddress(fields)) {
      setLookup("idle");
      return;
    }
    const run = ++lookupRun.current;
    const timer = setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setLookup("loading");
      setLookupMessage(null);
      mapClient
        .searchAddress(buildAddressQuery(fields), { signal: controller.signal, limit: 5 })
        .then((results) => {
          if (run !== lookupRun.current) return;
          setSuggestions(results);
          setLookup("done");
          setLookupMessage(
            results.length === 0
              ? "No matching places found. Check the address, or place the pin on the map yourself."
              : null,
          );
        })
        .catch((err: unknown) => {
          if (run !== lookupRun.current || controller.signal.aborted) return;
          setLookup("error");
          setLookupMessage(
            err instanceof MapLookupError && err.kind === "timeout"
              ? "The location service is slow right now."
              : "Couldn't load suggestions. Check your connection.",
          );
        });
    }, LOOKUP_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields.address, fields.city, fields.state, fields.pincode, pinState.kind, retryTick, edited]);

  useEffect(() => () => abortRef.current?.abort(), []);

  // ---- Reverse geocode a moved pin (for a "near" label only; fields are never overwritten) --
  const reverseRun = useRef(0);
  const describePin = (p: LatLng) => {
    const run = ++reverseRun.current;
    setNearLabel(null);
    mapClient
      .reverseGeocode(p.lat, p.lng)
      .then((r) => {
        if (run === reverseRun.current && r) setNearLabel(r.displayName);
      })
      .catch(() => {
        /* the label is optional */
      });
  };

  const pickSuggestion = (c: AddressCandidate) => {
    setPinState({ kind: "candidate", pin: { lat: c.lat, lng: c.lng }, label: c.address });
    setNearLabel(null);
    setPinError(null);
    setShowMap(true);
  };

  const onPinMove = (p: LatLng) => {
    setPinState({ kind: "candidate", pin: p });
    setPinError(null);
    describePin(p);
  };

  const confirmPin = () => {
    if (pinState.kind !== "candidate") return;
    setPinState({ kind: "confirmed", pin: pinState.pin, label: pinState.label ?? nearLabel ?? undefined });
    setPinError(null);
  };

  const removePin = () => {
    setPinState({ kind: "none" });
    setNearLabel(null);
    setPinError(null);
    setShowMap(false);
    setEdited(true);
  };

  const handleSave = () => {
    const found = validateAddress(fields);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (pinState.kind === "candidate") {
      setPinError("Tap “Use this location” to confirm the pin, or remove it.");
      return;
    }
    onSave({
      address: fields.address.trim(),
      city: fields.city.trim(),
      state: fields.state.trim(),
      pincode: cleanPincode(fields.pincode),
      pin: pinState.kind === "confirmed" ? pinState.pin : null,
    });
  };

  const mapVisible = showMap || pinState.kind !== "none";
  const mapPin = pinState.kind === "none" ? null : pinState.pin;

  return (
    <View style={styles.col} testID="address-editor">
      {/* Step 1: the address, typed by hand. */}
      <AppInput
        label="Office address"
        required
        value={fields.address}
        onChangeText={(v) => changeFields({ address: v })}
        multiline
        maxLength={500}
        placeholder="Door no, building, street, area"
        error={errors.address}
        testID="address-street"
      />
      <AppInput
        label="PIN code"
        required
        value={fields.pincode}
        onChangeText={(v) => changeFields({ pincode: cleanPincode(v) })}
        keyboardType="number-pad"
        maxLength={6}
        monospace
        error={errors.pincode}
        hint={
          pinLookup === "loading"
            ? "Looking up city and state…"
            : pinLookup === "none"
              ? "No post office found for this PIN. Enter city and state yourself."
              : pinLookup === "error"
                ? "Couldn't look up this PIN. Enter city and state yourself."
                : "City and state fill in from the PIN code. You can correct them."
        }
        rightAccessory={pinLookup === "loading" ? <ActivityIndicator size="small" color={colors.buttonPrimary} /> : null}
        testID="address-pincode"
      />
      {offices.length > 1 ? (
        <View style={styles.officeWrap}>
          <AppText variant="caption" tone="secondary">
            Post offices for this PIN
          </AppText>
          <View style={styles.officeChips}>
            {offices.map((o) => (
              <Pressable
                key={`${o.Name}-${o.District}`}
                onPress={() => changeFields({ city: o.District, state: o.State })}
                accessibilityRole="button"
                accessibilityLabel={`Use ${o.Name}, ${o.District}`}
                style={({ pressed }) => [
                  styles.officeChip,
                  { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceSecondary : colors.surfacePrimary },
                ]}
              >
                <AppText variant="caption">
                  {o.Name} · {o.District}
                </AppText>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      <AppInput
        label="City / district"
        required
        value={fields.city}
        onChangeText={(v) => changeFields({ city: v })}
        maxLength={150}
        error={errors.city}
        testID="address-city"
      />
      <AppInput
        label="State"
        required
        value={fields.state}
        onChangeText={(v) => changeFields({ state: v })}
        maxLength={150}
        error={errors.state}
        testID="address-state"
      />

      {/* Step 2: optional pin, suggested from the typed address and confirmed by the user. */}
      <View style={[styles.locationBox, { borderColor: colors.border, backgroundColor: colors.surfaceSecondary }]}>
        <View style={styles.locationHead}>
          <MapPinned size={18} color={colors.buttonPrimary} />
          <View style={styles.flex}>
            <AppText variant="subheading">Map location</AppText>
            <AppText variant="caption" tone="secondary">
              Optional. Helps your CPM find your office.
            </AppText>
          </View>
        </View>

        {pinState.kind === "confirmed" ? (
          <View style={[styles.confirmed, { backgroundColor: colors.successLight }]} testID="address-pin-confirmed">
            <CheckCircle2 size={18} color={colors.success} />
            <View style={styles.flex}>
              <AppText variant="label">Location pinned</AppText>
              {pinState.label ? (
                <AppText variant="caption" tone="secondary" numberOfLines={2}>
                  {pinState.label}
                </AppText>
              ) : null}
              <AppText variant="mono" tone="secondary" selectable testID="address-coordinates">
                {formatCoord(pinState.pin.lat)}, {formatCoord(pinState.pin.lng)}
              </AppText>
            </View>
            <Pressable onPress={removePin} accessibilityRole="button" accessibilityLabel="Remove pin" hitSlop={8}>
              <X size={18} color={colors.foregroundSecondary} />
            </Pressable>
          </View>
        ) : null}

        {pinState.kind === "none" ? (
          lookup === "loading" ? (
            <View style={styles.statusRow}>
              <ActivityIndicator size="small" color={colors.buttonPrimary} />
              <AppText variant="caption" tone="secondary">
                Looking up this address…
              </AppText>
            </View>
          ) : suggestions.length > 0 ? (
            <View style={styles.suggestions} testID="address-suggestions">
              <AppText variant="caption" tone="secondary">
                Pick the closest match, then adjust the pin
              </AppText>
              {suggestions.map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => pickSuggestion(s)}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${s.address}`}
                  style={({ pressed }) => [
                    styles.suggestion,
                    { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceTertiary : colors.surfacePrimary },
                  ]}
                >
                  <MapPin size={16} color={colors.foregroundSecondary} />
                  <View style={styles.flex}>
                    <AppText variant="label" numberOfLines={1}>
                      {s.title}
                    </AppText>
                    <AppText variant="caption" tone="secondary" numberOfLines={2}>
                      {s.address}
                    </AppText>
                  </View>
                </Pressable>
              ))}
            </View>
          ) : lookupMessage ? (
            <View style={styles.statusRow}>
              <AppText variant="caption" tone={lookup === "error" ? "error" : "secondary"} style={styles.flex}>
                {lookupMessage}
              </AppText>
              {lookup === "error" ? (
                <AppButton
                  title="Retry"
                  variant="secondary"
                  compact
                  icon={<RotateCcw size={14} color={colors.foregroundPrimary} />}
                  onPress={() => setRetryTick((t) => t + 1)}
                />
              ) : null}
            </View>
          ) : !canLookupAddress(fields) ? (
            <AppText variant="caption" tone="secondary">
              Type the address and a city or PIN code to see suggestions.
            </AppText>
          ) : null
        ) : null}

        {mapVisible ? (
          <>
            <LocationMap pin={mapPin} onPinMove={onPinMove} onTouchActive={onMapTouch} testID="address-map" />
            {pinState.kind === "candidate" ? (
              <View style={styles.candidate}>
                <AppText variant="caption" tone="secondary" numberOfLines={3}>
                  {nearLabel
                    ? `Pin is near: ${nearLabel}`
                    : pinState.label
                      ? `Suggested: ${pinState.label}`
                      : "Drag the pin or tap the map to mark your office exactly."}
                </AppText>
                <View style={styles.candidateActions}>
                  <AppButton
                    title="Use this location"
                    compact
                    icon={<Check size={16} color={colors.onAccent} />}
                    onPress={confirmPin}
                    style={styles.flex}
                    testID="address-confirm-pin"
                  />
                  <AppButton title="Remove" variant="secondary" compact onPress={removePin} />
                </View>
              </View>
            ) : pinState.kind === "none" ? (
              <AppText variant="caption" tone="secondary">
                Tap the map where your office is.
              </AppText>
            ) : (
              <AppText variant="caption" tone="secondary">
                To move the pin, drag it or tap the map, then confirm again.
              </AppText>
            )}
          </>
        ) : pinState.kind === "none" ? (
          <AppButton
            title="Place the pin myself"
            variant="secondary"
            compact
            icon={<Search size={16} color={colors.foregroundPrimary} />}
            onPress={() => setShowMap(true)}
            testID="address-show-map"
          />
        ) : null}
        {pinError ? (
          <AppText variant="caption" tone="error">
            {pinError}
          </AppText>
        ) : null}
      </View>

      <View style={styles.actions}>
        <AppButton title="Cancel" variant="secondary" onPress={onCancel} disabled={saving} style={styles.flex} />
        <AppButton title="Save" loading={saving} onPress={handleSave} style={styles.flex} testID="address-save" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  col: { gap: 14 },
  flex: { flex: 1, minWidth: 0 },
  officeWrap: { gap: 6, marginTop: -4 },
  officeChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  officeChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minHeight: 32,
    justifyContent: "center",
  },
  locationBox: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 12,
  },
  locationHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  suggestions: { gap: 8 },
  suggestion: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 52,
  },
  confirmed: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderRadius: 12,
    padding: 12,
  },
  candidate: { gap: 10 },
  candidateActions: { flexDirection: "row", gap: 10 },
  actions: { flexDirection: "row", gap: 10, marginTop: 4 },
});
