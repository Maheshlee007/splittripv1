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
