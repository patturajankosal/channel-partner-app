import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View, type ViewProps } from "react-native";
import { WebView as RNWebView } from "react-native-webview";
import { MapPinOff } from "lucide-react-native";
import { ENV } from "../../config/env";
import { useTheme } from "../../theme/ThemeProvider";
import { isUsablePin, type LatLng } from "../../utils/geo";
import { AppText } from "../ui/AppText";

type WebViewMessageEvent = { nativeEvent: { data: string } };
type WebViewHandle = { injectJavaScript: (js: string) => void };
/**
 * react-native-webview 14's class typings resolve to `never` props against RN 0.88's types,
 * so the props this screen uses are declared here (runtime component unchanged).
 */
const WebView = RNWebView as unknown as React.ComponentType<
  {
    ref?: React.Ref<WebViewHandle>;
    source: { html: string; baseUrl?: string };
    originWhitelist?: string[];
    onMessage?: (e: WebViewMessageEvent) => void;
    onError?: () => void;
    javaScriptEnabled?: boolean;
    domStorageEnabled?: boolean;
    geolocationEnabled?: boolean;
    allowFileAccess?: boolean;
    setSupportMultipleWindows?: boolean;
    nestedScrollEnabled?: boolean;
    overScrollMode?: "always" | "content" | "never";
  } & ViewProps
>;

/** Default view when no pin is set: all of India (same as the web portal's map). */
const INDIA = { lat: 22.5937, lng: 79.9629, zoom: 4 };
const LOAD_TIMEOUT_MS = 15000;

/**
 * Leaflet + OpenStreetMap tiles in a WebView: no maps API key is needed or bundled.
 * Leaflet is loaded from unpkg with Subresource Integrity, so a tampered file is refused.
 * The marker is a draggable div icon; tapping the map also moves it.
 */
function buildHtml() {
  return `<!DOCTYPE html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
  integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=" crossorigin=""/>
<style>
html,body,#map{height:100%;margin:0;padding:0;background:#E5E7EB;}
.cp-pin{width:26px;height:26px;border-radius:13px 13px 13px 0;background:#0B61CA;border:3px solid #fff;
  transform:rotate(-45deg);box-shadow:0 2px 6px rgba(0,0,0,.35);}
.leaflet-control-attribution{font-size:9px;}
</style></head><body><div id="map"></div>
<script>
function post(m){ if(window.ReactNativeWebView){ window.ReactNativeWebView.postMessage(JSON.stringify(m)); } }
</script>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
  integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" crossorigin=""
  onerror="post({type:'error',reason:'leaflet'})"></script>
<script>
(function(){
  if(!window.L){ post({type:'error',reason:'leaflet'}); return; }
  var map = L.map('map',{zoomControl:true,attributionControl:true}).setView([${INDIA.lat},${INDIA.lng}],${INDIA.zoom});
  var tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:19, attribution:'&copy; OpenStreetMap contributors'}).addTo(map);
  var tileErrors = 0, tileLoaded = false;
  tiles.on('tileload', function(){ tileLoaded = true; });
  tiles.on('tileerror', function(){ tileErrors++; if(!tileLoaded && tileErrors === 4){ post({type:'error',reason:'tiles'}); } });
  var icon = L.divIcon({className:'', html:'<div class="cp-pin"></div>', iconSize:[26,26], iconAnchor:[13,30]});
  var marker = null;
  function emit(p){ post({type:'move', lat:p.lat, lng:p.lng}); }
  function setPin(lat, lng, zoom){
    if(marker){ marker.setLatLng([lat,lng]); }
    else {
      marker = L.marker([lat,lng],{draggable:true, icon:icon, keyboard:false}).addTo(map);
      marker.on('dragend', function(){ emit(marker.getLatLng()); });
    }
    map.setView([lat,lng], zoom || Math.max(map.getZoom(), 16));
  }
  function clearPin(){ if(marker){ map.removeLayer(marker); marker = null; } map.setView([${INDIA.lat},${INDIA.lng}],${INDIA.zoom}); }
  map.on('click', function(e){
    setPin(e.latlng.lat, e.latlng.lng, map.getZoom() < 15 ? 16 : map.getZoom());
    emit(e.latlng);
  });
  window.__cp = { setPin: setPin, clearPin: clearPin };
  post({type:'ready'});
})();
</script></body></html>`;
}

export function LocationMap({
  pin,
  onPinMove,
  onTouchActive,
  height = 240,
  testID,
}: {
  /** Pin to show; null shows India with no marker. */
  pin: LatLng | null;
  /** The user dragged the marker or tapped the map. */
  onPinMove: (p: LatLng) => void;
  /** True while a finger is on the map, so the parent can pause its own scrolling. */
  onTouchActive?: (active: boolean) => void;
  height?: number;
  testID?: string;
}) {
  const { colors } = useTheme();
  const webRef = useRef<WebViewHandle>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const html = useMemo(buildHtml, []);
  const lastSent = useRef<string>("");

  // Give up if Leaflet never reports ready (offline, CDN blocked).
  useEffect(() => {
    if (state !== "loading") return;
    const t = setTimeout(() => setState((s) => (s === "loading" ? "error" : s)), LOAD_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [state]);

  // Push the pin into the page whenever it changes from outside (suggestion picked, cleared).
  useEffect(() => {
    if (state !== "ready") return;
    const key = pin ? `${pin.lat.toFixed(6)},${pin.lng.toFixed(6)}` : "none";
    if (key === lastSent.current) return;
    lastSent.current = key;
    const js = pin
      ? `window.__cp && window.__cp.setPin(${pin.lat}, ${pin.lng}); true;`
      : `window.__cp && window.__cp.clearPin(); true;`;
    webRef.current?.injectJavaScript(js);
  }, [pin, state]);

  const onMessage = (e: WebViewMessageEvent) => {
    let msg: { type?: string; lat?: number; lng?: number };
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    if (msg.type === "ready") setState("ready");
    else if (msg.type === "error") setState("error");
    else if (msg.type === "move" && isUsablePin(msg.lat, msg.lng)) {
      const p = { lat: msg.lat as number, lng: msg.lng as number };
      lastSent.current = `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
      onPinMove(p);
    }
  };

  if (state === "error") {
    return (
      <View
        testID={testID}
        style={[styles.fallback, { height: 120, backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}
      >
        <MapPinOff size={20} color={colors.foregroundMuted} />
        <AppText variant="bodySmall" tone="secondary" style={styles.center}>
          The map couldn't load. Check your connection — you can still save the address without a pin.
        </AppText>
      </View>
    );
  }

  return (
    <View
      testID={testID}
      style={[styles.frame, { height, borderColor: colors.border }]}
      onTouchStart={() => onTouchActive?.(true)}
      onTouchEnd={() => onTouchActive?.(false)}
      onTouchCancel={() => onTouchActive?.(false)}
    >
      <WebView
        ref={webRef}
        source={{ html, baseUrl: ENV.portalWebUrl }}
        originWhitelist={["*"]}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled={false}
        geolocationEnabled={false}
        allowFileAccess={false}
        setSupportMultipleWindows={false}
        nestedScrollEnabled
        overScrollMode="never"
        onError={() => setState("error")}
        style={styles.web}
        accessibilityLabel="Office location map. Tap the map or drag the pin to adjust."
      />
      {state === "loading" ? (
        <View style={[styles.loading, { backgroundColor: colors.surfaceSecondary }]} pointerEvents="none">
          <ActivityIndicator color={colors.buttonPrimary} />
          <AppText variant="caption" tone="secondary">
            Loading map…
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  web: { flex: 1, backgroundColor: "transparent" },
  loading: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  fallback: {
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 16,
  },
  center: { textAlign: "center" },
});
