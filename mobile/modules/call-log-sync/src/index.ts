import { requireOptionalNativeModule } from "expo-modules-core";

export interface NativeDeviceBrandInfo {
  manufacturer: string;
  brand: string;
  model: string;
  androidVersion: string;
  sdkInt: number;
  defaultDialerPackage?: string;
  isGoogleDialer?: boolean;
}

export interface NativeSimInfo {
  slotIndex: number;
  subscriptionId: number;
  iccId: string;
  carrierName: string;
  displayName: string;
  number: string;
}

export interface NativeSyncHealth {
  hasCallLogPermission: boolean;
  hasPhoneStatePermission: boolean;
  hasPhoneNumbersPermission: boolean;
  hasNotificationsPermission: boolean;
  batteryExempt: boolean;
  canDrawOverlays: boolean;
  callerIdOverlayEnabled: boolean;
  enabled: boolean;
  workSimSlot: number;
  workSimSubId: number;
  workSimAccountId: string;
  workSimLabel: string;
  recordingEnabled: boolean;
  recordingTreeUri: string;
  recordingFolderName: string;
  pendingCallsCount: number;
  pendingRecordingsCount: number;
  lastSyncAtMs: number;
  lastError: string;
  deviceId: string;
}

export interface NativeLatestCall {
  number: string;
  callType: "outgoing" | "incoming" | "missed" | "rejected";
  durationSec: number;
  timestampMs: number;
  simLabel: string;
}

export interface NativeSyncConfigInput {
  serverUrl?: string;
  sessionCookie?: string;
  appVersion?: string;
  workSimSlot?: number;
  workSimSubId?: number;
  workSimIccId?: string;
  workSimAccountId?: string;
  workSimLabel?: string;
  recordingEnabled?: boolean;
  callerIdOverlayEnabled?: boolean;
  enabled?: boolean;
}

interface CallLogSyncNativeModule {
  getDeviceBrandInfo(): NativeDeviceBrandInfo;
  getAvailableSims(): { sims: NativeSimInfo[]; recentAccountIds: string[] };
  configureSync(config: NativeSyncConfigInput): NativeSyncHealth;
  clearAuthAndStop(): void;
  pickRecordingFolder(): Promise<{ uri: string; displayName: string } | null>;
  checkPermissionsAndHealth(): NativeSyncHealth;
  requestBatteryOptimizationExemption(): boolean;
  requestOverlayPermission(): boolean;
  syncNow(): Promise<NativeSyncHealth>;
  getLatestWorkSimCall(sinceMs: number): NativeLatestCall | null;
}

const nativeModule = requireOptionalNativeModule<CallLogSyncNativeModule>("CallLogSync");

export function isNativeCallSyncAvailable(): boolean {
  return nativeModule !== null && nativeModule !== undefined;
}

export const CallLogSyncNative = nativeModule;
