import React, { createContext, useContext, useEffect, useState } from "react";
import { useColorScheme } from "react-native";
import * as SecureStore from "expo-secure-store";
import { DARK_PALETTE, LIGHT_PALETTE, type SemanticPalette } from "./tokens";

export type ThemePreference = "system" | "light" | "dark";

interface ThemeContextValue {
  colors: SemanticPalette;
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
  isDark: boolean;
}

const THEME_PREF_KEY = "cp_theme_preference";

const ThemeContext = createContext<ThemeContextValue>({
  colors: LIGHT_PALETTE,
  preference: "system",
  setPreference: () => {},
  isDark: false,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>("system");

  useEffect(() => {
    SecureStore.getItemAsync(THEME_PREF_KEY)
      .then((val) => {
        if (val === "light" || val === "dark" || val === "system") {
          setPreferenceState(val);
        }
      })
      .catch(() => {});
  }, []);

  const setPreference = (pref: ThemePreference) => {
    setPreferenceState(pref);
    SecureStore.setItemAsync(THEME_PREF_KEY, pref).catch(() => {});
  };

  const resolvedMode: "light" | "dark" =
    preference === "system" ? (systemScheme === "dark" ? "dark" : "light") : preference;

  const colors = resolvedMode === "dark" ? DARK_PALETTE : LIGHT_PALETTE;

  return (
    <ThemeContext.Provider
      value={{
        colors,
        preference,
        setPreference,
        isDark: resolvedMode === "dark",
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
