import Constants from "expo-constants";
import {
  CallLogSyncNative,
  isNativeCallSyncAvailable,
  NativeBackfillProgress,
  NativeDeviceBrandInfo,
  NativeLatestCall,
  NativeSimInfo,
  NativeSyncConfigInput,
  NativeSyncHealth,
} from "../../modules/call-log-sync/src";

export type {
  NativeBackfillProgress,
  NativeDeviceBrandInfo,
  NativeLatestCall,
  NativeSimInfo,
  NativeSyncConfigInput,
  NativeSyncHealth,
};

export interface BrandRecordingGuide {
  brandLabel: string;
  tier: 1 | 2;
  folderHint: string;
  steps: string;
  note?: string;
  playStoreLabel?: string;
  playStoreUrl?: string;
}

const ODIALER_URL = "https://play.google.com/store/apps/details?id=com.oplus.dialer";
const CUBE_ACR_URL = "https://play.google.com/store/apps/details?id=com.catalinagroup.callrecorder";

const DEFAULT_GUIDE: BrandRecordingGuide = {
  brandLabel: "Android Device",
  tier: 1,
  folderHint: "Recordings/Call",
  steps: "Enable Auto Call Recording in your Phone app settings, then select that recording folder below.",
};

const TIER_2_GOOGLE_DIALER_NOTE =
  "Workaround: Install a 3rd-party recorder (e.g. Cube ACR or ACR Phone) that saves to shared storage, then tap Select Custom Recording Folder below.";

const TIER_2_GOOGLE_DIALER_STEPS =
  "Call logs, exact talk duration, and Dual-SIM exclusion work 100%. Stock Google Phone stores recordings privately where no third-party app can read them.";

export const OEM_RECORDING_GUIDE: Record<string, BrandRecordingGuide> = {
  samsung: {
    brandLabel: "Samsung",
    tier: 1,
    folderHint: "Recordings/Call",
    steps: "Phone → ⋮ → Settings → Record calls → Auto record calls (All numbers). Then select Recordings/Call.",
  },
  xiaomi: {
    brandLabel: "Xiaomi / Redmi / POCO",
    tier: 1,
    folderHint: "MIUI/sound_recorder/call_rec",
    steps: "Phone (MIUI/HyperOS Dialer) → Settings → Call recording → Record calls automatically. Then select MIUI/sound_recorder/call_rec.",
    note: "If your phone uses Google Phone instead of the Xiaomi dialer, recordings are private to Google Phone.",
  },
  redmi: {
    brandLabel: "Redmi",
    tier: 1,
    folderHint: "MIUI/sound_recorder/call_rec",
    steps: "Phone → Settings → Call recording → Record calls automatically. Then select MIUI/sound_recorder/call_rec.",
  },
  poco: {
    brandLabel: "POCO",
    tier: 1,
    folderHint: "MIUI/sound_recorder/call_rec",
    steps: "Phone → Settings → Call recording → Record calls automatically. Then select MIUI/sound_recorder/call_rec.",
  },
  vivo: {
    brandLabel: "Vivo",
    tier: 1,
    folderHint: "Record/Call  (or Recordings/Record/Call)",
    steps: "Phone → ⋮ → Call Settings → Call Recording → Record all calls automatically. Then pick Record/Call.",
  },
  iqoo: {
    brandLabel: "iQOO",
    tier: 1,
    folderHint: "Record/Call  (or Recordings/Record/Call)",
    steps: "Phone → ⋮ → Call Settings → Call Recording → Record all calls automatically. Then pick Record/Call.",
  },
  oppo: {
    brandLabel: "OPPO",
    tier: 1,
    folderHint: "Music/Recordings/Call Recordings",
    steps: "Use official ODialer from Play Store → Settings → Call recording → Record all calls. Select Music/Recordings/Call Recordings.",
    note: "Stock Google Phone hides recordings; installing OPPO's official ODialer enables full recording sync.",
  },
  realme: {
    brandLabel: "Realme",
    tier: 1,
    folderHint: "Music/Recordings/Call Recordings",
    steps: "Use official ODialer from Play Store → Settings → Call recording → Record all calls. Select Music/Recordings/Call Recordings.",
    note: "Installing official ODialer from Play Store unlocks full recording folder access.",
  },
  oneplus: {
    brandLabel: "OnePlus",
    tier: 1,
    folderHint: "Music/Recordings/Call Recordings",
    steps: "Use official ODialer from Play Store → Settings → Call recording → Record all calls. Select Music/Recordings/Call Recordings.",
    note: "Installing official ODialer from Play Store unlocks full recording folder access.",
  },
  honor: {
    brandLabel: "HONOR",
    tier: 1,
    folderHint: "Sounds/CallRecord",
    steps: "Phone → ⋮ → Settings → Auto-record calls → On. Then pick Sounds/CallRecord.",
  },
  infinix: {
    brandLabel: "Infinix",
    tier: 1,
    folderHint: "PhoneRecord",
    steps: "Phone → Settings → Auto record calls → On. Then select PhoneRecord.",
  },
  tecno: {
    brandLabel: "Tecno",
    tier: 1,
    folderHint: "PhoneRecord",
    steps: "Phone → Settings → Auto record calls → On. Then select PhoneRecord.",
  },
  lava: {
    brandLabel: "Lava",
    tier: 1,
    folderHint: "Recordings/Call",
    steps: "Phone → Settings → Call Recording → Auto record calls. Then select Recordings/Call.",
  },
  asus: {
    brandLabel: "ASUS",
    tier: 1,
    folderHint: "Recordings/Call  (or CallRecordings)",
    steps: "Phone → Settings → Call recording → Auto-record calls. Then select the Call Recordings folder.",
  },
  google: {
    brandLabel: "Google Pixel",
    tier: 2,
    folderHint: "Not accessible on stock Google Dialer",
    steps: TIER_2_GOOGLE_DIALER_STEPS,
    note: TIER_2_GOOGLE_DIALER_NOTE,
    playStoreLabel: "Get Cube ACR (Play Store)",
    playStoreUrl: CUBE_ACR_URL,
  },
  motorola: {
    brandLabel: "Motorola",
    tier: 2,
    folderHint: "Not accessible on stock Google Dialer",
    steps: TIER_2_GOOGLE_DIALER_STEPS,
    note: TIER_2_GOOGLE_DIALER_NOTE,
    playStoreLabel: "Get Cube ACR (Play Store)",
    playStoreUrl: CUBE_ACR_URL,
  },
  nothing: {
    brandLabel: "Nothing",
    tier: 2,
    folderHint: "Not accessible on stock Google Dialer",
    steps: TIER_2_GOOGLE_DIALER_STEPS,
    note: TIER_2_GOOGLE_DIALER_NOTE,
    playStoreLabel: "Get Cube ACR (Play Store)",
    playStoreUrl: CUBE_ACR_URL,
  },
};

export function getBrandGuide(
  manufacturer?: string,
  brand?: string,
  isGoogleDialer?: boolean
): BrandRecordingGuide {
  const keys = [manufacturer, brand]
    .map((v) => String(v || "").trim().toLowerCase())
    .filter(Boolean);

  let matchedKey = "";
  let baseGuide = DEFAULT_GUIDE;
  for (const k of keys) {
    if (OEM_RECORDING_GUIDE[k]) {
      matchedKey = k;
      baseGuide = OEM_RECORDING_GUIDE[k];
      break;
    }
    const found = Object.entries(OEM_RECORDING_GUIDE).find(([matchKey]) => k.includes(matchKey));
    if (found) {
      matchedKey = found[0];
      baseGuide = found[1];
      break;
    }
  }

  if (isGoogleDialer && baseGuide.tier === 1) {
    if (matchedKey === "oppo" || matchedKey === "realme" || matchedKey === "oneplus") {
      return {
        ...baseGuide,
        tier: 2,
        folderHint: "Install ODialer → Music/Recordings/Call Recordings",
        steps:
          "Google Phone is currently set as your default dialer and hides recordings. Install official ODialer from Play Store, set it as your default Phone app, enable Auto Record, then select Music/Recordings/Call Recordings.",
        note: "After installing ODialer and setting it as default, tap Select Custom Recording Folder below.",
        playStoreLabel: "Install Official ODialer",
        playStoreUrl: ODIALER_URL,
      };
    }

    if (matchedKey === "vivo" || matchedKey === "iqoo") {
      return {
        ...baseGuide,
        tier: 2,
        folderHint: "Switch to Vivo Dialer → Record/Call",
        steps:
          "Google Phone is currently set as your default dialer and hides recordings. Open Phone Settings → Apps → Enable Alternate Phone & Contacts to switch to Vivo Dialer, or use a 3rd-party recorder.",
        note: "Once Vivo Dialer is active (or using Cube ACR), tap Select Custom Recording Folder below.",
        playStoreLabel: "Get Cube ACR (Play Store)",
        playStoreUrl: CUBE_ACR_URL,
      };
    }

    return {
      ...baseGuide,
      tier: 2,
      folderHint: "Not accessible on stock Google Dialer",
      steps: TIER_2_GOOGLE_DIALER_STEPS,
      note: TIER_2_GOOGLE_DIALER_NOTE,
      playStoreLabel: "Get Cube ACR (Play Store)",
      playStoreUrl: CUBE_ACR_URL,
    };
  }

  return baseGuide;
}

export const NativeCallSync = {
  isAvailable(): boolean {
    return isNativeCallSyncAvailable();
  },

  getDeviceBrandInfo(): NativeDeviceBrandInfo | null {
    if (!CallLogSyncNative) return null;
    try {
      return CallLogSyncNative.getDeviceBrandInfo();
    } catch {
      return null;
    }
  },

  getAvailableSims(): { sims: NativeSimInfo[]; recentAccountIds: string[] } {
    if (!CallLogSyncNative) return { sims: [], recentAccountIds: [] };
    try {
      return CallLogSyncNative.getAvailableSims();
    } catch {
      return { sims: [], recentAccountIds: [] };
    }
  },

  configureSync(config: NativeSyncConfigInput): NativeSyncHealth | null {
    if (!CallLogSyncNative) return null;
    try {
      return CallLogSyncNative.configureSync(config);
    } catch {
      return null;
    }
  },

  syncAuthToNative(params: { serverUrl?: string; sessionCookie?: string | null }): void {
    if (!CallLogSyncNative) return;
    try {
      const appVersion = Constants.expoConfig?.version || "2.0.0";
      const payload: NativeSyncConfigInput = { appVersion };
      if (params.serverUrl !== undefined) payload.serverUrl = params.serverUrl;
      if (params.sessionCookie !== undefined) payload.sessionCookie = params.sessionCookie || "";
      CallLogSyncNative.configureSync(payload);
    } catch {
      // non-blocking
    }
  },

  stopNativeSyncOnLogout(): void {
    if (!CallLogSyncNative) return;
    try {
      CallLogSyncNative.clearAuthAndStop();
    } catch {
      // non-blocking
    }
  },

  async pickRecordingFolder(): Promise<{ uri: string; displayName: string } | null> {
    if (!CallLogSyncNative) return null;
    return CallLogSyncNative.pickRecordingFolder();
  },

  checkPermissionsAndHealth(): NativeSyncHealth | null {
    if (!CallLogSyncNative) return null;
    try {
      return CallLogSyncNative.checkPermissionsAndHealth();
    } catch {
      return null;
    }
  },

  requestBatteryOptimizationExemption(): boolean {
    if (!CallLogSyncNative) return false;
    try {
      return CallLogSyncNative.requestBatteryOptimizationExemption();
    } catch {
      return false;
    }
  },

  requestOverlayPermission(): boolean {
    if (!CallLogSyncNative) return false;
    try {
      return CallLogSyncNative.requestOverlayPermission();
    } catch {
      return false;
    }
  },

  async syncNow(): Promise<NativeSyncHealth | null> {
    if (!CallLogSyncNative) return null;
    try {
      return await CallLogSyncNative.syncNow();
    } catch {
      return null;
    }
  },

  async startFullBackfill(): Promise<NativeSyncHealth | null> {
    if (!CallLogSyncNative || typeof CallLogSyncNative.startFullBackfill !== "function") {
      return null;
    }
    try {
      return await CallLogSyncNative.startFullBackfill();
    } catch {
      return null;
    }
  },

  addBackfillProgressListener(
    listener: (ev: NativeBackfillProgress) => void
  ): { remove: () => void } {
    if (!CallLogSyncNative || typeof CallLogSyncNative.addListener !== "function") {
      return { remove: () => {} };
    }
    try {
      return CallLogSyncNative.addListener("onBackfillProgress", listener);
    } catch {
      return { remove: () => {} };
    }
  },

  getLatestWorkSimCall(sinceMs: number): NativeLatestCall | null {
    if (!CallLogSyncNative) return null;
    try {
      return CallLogSyncNative.getLatestWorkSimCall(sinceMs);
    } catch {
      return null;
    }
  },
};
