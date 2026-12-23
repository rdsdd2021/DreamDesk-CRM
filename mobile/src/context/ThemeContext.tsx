import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

export type ThemeMode = "light" | "dark";

export interface ThemePalette {
  mode: ThemeMode;
  brand: string;
  brandMuted: string;
  primary: string;
  primaryLight: string;
  primaryMuted: string;
  background: string;
  card: string;
  cardMuted: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  success: string;
  successMuted: string;
  warning: string;
  warningMuted: string;
  danger: string;
  dangerMuted: string;
  info: string;
  infoMuted: string;
  accentPurple: string;
  accentPurpleMuted: string;
  white: string;
}

export type ThemeColors = ThemePalette;

export const DARK_PALETTE: ThemePalette = {
  mode: "dark",
  brand: "#fb7d39",
  brandMuted: "rgba(251, 125, 57, 0.16)",
  primary: "#2563eb",
  primaryLight: "#60a5fa",
  primaryMuted: "rgba(37, 99, 235, 0.16)",
  background: "#09090b",
  card: "#141418",
  cardMuted: "#1c1c22",
  border: "#27272a",
  borderStrong: "#3f3f46",
  textPrimary: "#f8fafc",
  textSecondary: "#cbd5e1",
  textMuted: "#94a3b8",
  success: "#10b981",
  successMuted: "rgba(16, 185, 129, 0.16)",
  warning: "#f59e0b",
  warningMuted: "rgba(245, 158, 11, 0.16)",
  danger: "#ef4444",
  dangerMuted: "rgba(239, 68, 68, 0.16)",
  info: "#06b6d4",
  infoMuted: "rgba(6, 182, 212, 0.16)",
  accentPurple: "#8b5cf6",
  accentPurpleMuted: "rgba(139, 92, 246, 0.16)",
  white: "#ffffff",
};

export const LIGHT_PALETTE: ThemePalette = {
  mode: "light",
  brand: "#f26b21",
  brandMuted: "rgba(242, 107, 33, 0.12)",
  primary: "#2563eb",
  primaryLight: "#1d4ed8",
  primaryMuted: "rgba(37, 99, 235, 0.10)",
  background: "#f4f6f9",
  card: "#ffffff",
  cardMuted: "#eef2f6",
  border: "#e2e8f0",
  borderStrong: "#cbd5e1",
  textPrimary: "#0f172a",
  textSecondary: "#334155",
  textMuted: "#64748b",
  success: "#059669",
  successMuted: "rgba(5, 150, 105, 0.12)",
  warning: "#d97706",
  warningMuted: "rgba(217, 119, 6, 0.12)",
  danger: "#dc2626",
  dangerMuted: "rgba(220, 38, 38, 0.12)",
  info: "#0284c7",
  infoMuted: "rgba(2, 132, 199, 0.12)",
  accentPurple: "#7c3aed",
  accentPurpleMuted: "rgba(124, 58, 237, 0.12)",
  white: "#ffffff",
};

const THEME_STORAGE_KEY = "dreamdesk_mobile_theme_mode";

interface ThemeContextType {
  mode: ThemeMode;
  colors: ThemePalette;
  isDark: boolean;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  mode: "light",
  colors: LIGHT_PALETTE,
  isDark: false,
  setMode: () => {},
  toggleMode: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>("light");

  useEffect(() => {
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (saved === "dark" || saved === "light") {
          setModeState(saved);
        }
      })
      .catch(() => {});
  }, []);

  const setMode = (next: ThemeMode) => {
    setModeState(next);
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {});
  };

  const toggleMode = () => {
    setMode(mode === "dark" ? "light" : "dark");
  };

  const colors = mode === "dark" ? DARK_PALETTE : LIGHT_PALETTE;

  return (
    <ThemeContext.Provider
      value={{
        mode,
        colors,
        isDark: mode === "dark",
        setMode,
        toggleMode,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
