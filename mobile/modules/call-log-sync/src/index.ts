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

export interface NativeRecentAccount {
  accountId: string;
  component: string;
  sampleNumber: string;
  lastCallMs: number;
  callCount: number;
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
  lastCallAtMs?: number;
  lastError: string;
  deviceId: string;
  skippedSimCount?: number;
  lastSkippedAccountId?: string;
  lastSkippedAtMs?: number;
  backfillCompleted?: boolean;
  backfillStatus?: "idle" | "scanning" | "syncing" | "done" | "error";
  backfillTotal?: number;
  backfillDone?: number;
  backfillInserted?: number;
  backfillMatched?: number;
  backfillOldestMs?: number;
  backfillNewestMs?: number;
  backfillCompletedAtMs?: number;
}

export interface NativeBackfillProgress {
  backfillStatus: "idle" | "scanning" | "syncing" | "done" | "error";
  backfillTotal: number;
  backfillDone: number;
  backfillInserted: number;
  backfillMatched: number;
  backfillOldestMs: number;
  backfillNewestMs: number;
  backfillCompleted: boolean;
  backfillCompletedAtMs: number;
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
  workSimRawLabel?: string;
  recordingEnabled?: boolean;
  callerIdOverlayEnabled?: boolean;
  enabled?: boolean;
}

interface CallLogSyncNativeModule {
  getDeviceBrandInfo(): NativeDeviceBrandInfo;
  getAvailableSims(): {
    sims: NativeSimInfo[];
    recentAccountIds: string[];
    recentAccounts?: NativeRecentAccount[];
  };
  configureSync(config: NativeSyncConfigInput): NativeSyncHealth;
  clearAuthAndStop(): void;
  pickRecordingFolder(): Promise<{ uri: string; displayName: string } | null>;
  checkPermissionsAndHealth(): NativeSyncHealth;
  requestBatteryOptimizationExemption(): boolean;
  requestOverlayPermission(): boolean;
  syncNow(): Promise<NativeSyncHealth>;
  startFullBackfill(): Promise<NativeSyncHealth>;
  addListener?(eventName: "onBackfillProgress", listener: (ev: NativeBackfillProgress) => void): { remove(): void };
  getLatestWorkSimCall(sinceMs: number): NativeLatestCall | null;
}

const nativeModule = requireOptionalNativeModule<CallLogSyncNativeModule>("CallLogSync");

export function isNativeCallSyncAvailable(): boolean {
  return nativeModule !== null && nativeModule !== undefined;
}

export const CallLogSyncNative = nativeModule;
