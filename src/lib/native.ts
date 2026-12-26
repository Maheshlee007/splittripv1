import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";

/** True when running inside the Capacitor Android/iOS shell (not the PWA). */
export const isNative = Capacitor.isNativePlatform();

/**
 * Origin to put in shareable invite links. Inside the native shell
 * window.location.origin is "https://localhost", which is useless to a peer,
 * so VITE_PUBLIC_ORIGIN (.env.native) must point at the deployed PWA.
 */
export function publicOrigin(): string {
  const env = import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined;
  if (env) return env.replace(/\/$/, "");
  return typeof window !== "undefined" ? window.location.origin : "";
}

export type LaunchMode = "group" | "personal";
/** Where the app opens. The Android app is mainly an expense tracker, so it starts on Personal until changed on the Me page. */
export function launchMode(): LaunchMode | null {
  return (localStorage.getItem("splittrip:default-mode") as LaunchMode | null) ?? (isNative ? "personal" : null);
}

/** Android back button: close the open dialog, else go back a screen, else leave the app running in the background. */
export function handleBackButton(): void {
  if (!isNative) return;
  void App.addListener("backButton", () => {
    if (document.querySelector('[data-state="open"]:is([role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"])')) {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); // Radix closes the top layer
    } else if ((window.history.state?.idx ?? 0) > 0) window.history.back(); // idx: react-router's position in the history
    else void App.minimizeApp();
  });
}
