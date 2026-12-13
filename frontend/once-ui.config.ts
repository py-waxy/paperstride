import { defineConfig } from "@once-ui-system/core/config";
import type { OnceUIStyleConfig } from "@once-ui-system/core";

const style = {
  theme: "light",
  brand: "custom",
  brandSeed: "#267454",
  accent: "emerald",
  neutral: "mint",
  border: "conservative",
  solid: "color",
  surface: "filled",
  mobileSize: "16",
  pageBackground: { light: "#F2F6F1", dark: "#101113" },
  surfaceBackground: { light: "#FCFEFA", dark: "#181A1D" },
} satisfies OnceUIStyleConfig;

const darkWorkspaceStyle = {
  ...style,
  theme: "dark",
} satisfies OnceUIStyleConfig;

export const { style: workspaceTheme, darkWorkspaceStyle: darkWorkspaceTheme } = defineConfig({ style, darkWorkspaceStyle });
