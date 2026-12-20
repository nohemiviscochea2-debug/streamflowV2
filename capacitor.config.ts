import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.auracine.app",
  appName: "AuraCine",
  webDir: "dist",
  server: {
    androidScheme: "https",
    allowNavigation: ["*"],
  },
  android: {
    allowMixedContent: true,
    captureInput: true,
    backgroundColor: "#080410",
    webContentsDebuggingEnabled: false,
  },
};

export default config;
