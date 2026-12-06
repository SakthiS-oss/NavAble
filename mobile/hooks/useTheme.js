import AsyncStorage from "@react-native-async-storage/async-storage";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";

import { STORAGE_KEYS } from "../constants";
import { DARK, DARK_STYLES, LIGHT, LIGHT_STYLES } from "../theme";

// "system" follows the phone's appearance setting; "light" and "dark" override it.
export const APPEARANCES = ["light", "dark", "system"];

const ThemeContext = createContext({
  colors: LIGHT,
  styles: LIGHT_STYLES,
  dark: false,
  appearance: "system",
  setAppearance: () => {},
});

export function ThemeProvider({ children }) {
  const system = useColorScheme();
  const [appearance, setAppearanceState] = useState("system");

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEYS.appearance)
      .then((saved) => {
        if (APPEARANCES.includes(saved)) setAppearanceState(saved);
      })
      .catch(() => {});
  }, []);

  const value = useMemo(() => {
    const dark = appearance === "dark" || (appearance === "system" && system === "dark");
    return {
      colors: dark ? DARK : LIGHT,
      styles: dark ? DARK_STYLES : LIGHT_STYLES,
      dark,
      appearance,
      setAppearance(next) {
        setAppearanceState(next);
        AsyncStorage.setItem(STORAGE_KEYS.appearance, next).catch(() => {});
      },
    };
  }, [appearance, system]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

// The active colours and styles, plus the appearance setting.
export default function useTheme() {
  return useContext(ThemeContext);
}
