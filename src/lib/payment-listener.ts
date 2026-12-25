import { registerPlugin } from "@capacitor/core";

/** A payment the Android side caught from a notification or SMS and queued for the user. */
export interface PendingPayment {
  id: string;
  amount: number;
  payee: string;
  /** package name of the app, "sms:<sender>", or "test" */
  source: string;
  raw: string;
  at: number;
}

export type PermState = "granted" | "denied" | "prompt" | "prompt-with-rationale";
export interface CaptureStatus {
  notificationAccess: boolean;
  sms: PermState;
  notifications: PermState;
}

export interface PaymentListenerPlugin {
  status(): Promise<CaptureStatus>;
  openNotificationAccess(): Promise<void>;
  requestSms(): Promise<CaptureStatus>;
  requestNotifications(): Promise<CaptureStatus>;
  getPending(): Promise<{ items: PendingPayment[] }>;
  remove(o: { id: string }): Promise<void>;
  test(o: { text: string }): Promise<{ matched: boolean; amount?: number; payee?: string }>;
}

/** Implemented in android/app/src/main/java/com/splittrip/app/PaymentListenerPlugin.java. Only call when isNative. */
export const PaymentListener = registerPlugin<PaymentListenerPlugin>("PaymentListener");
