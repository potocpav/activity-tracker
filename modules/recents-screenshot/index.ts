import { requireNativeModule } from "expo-modules-core";

/**
 * The app's picture in the app switcher (Android 13+). See
 * `android/.../RecentsScreenshotModule.kt`.
 */
type RecentsScreenshotModule = {
  // Whether this Android version lets the picture be turned off
  isSupported: boolean;
  setEnabled: (enabled: boolean) => Promise<void>;
};

export default requireNativeModule<RecentsScreenshotModule>("RecentsScreenshot");
