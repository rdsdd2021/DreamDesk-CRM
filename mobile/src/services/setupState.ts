import AsyncStorage from "@react-native-async-storage/async-storage";

const SETUP_STATE_KEY = "dreamdesk_mobile_setup_state_v1";
const MS_PER_HOUR = 60 * 60 * 1000;

export interface MobileSetupState {
  completedAt?: number;
  dismissedAt?: number;
  snoozeUntil?: number;
  lastUserId?: string;
}

export async function getSetupState(): Promise<MobileSetupState> {
  try {
    const raw = await AsyncStorage.getItem(SETUP_STATE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const record = parsed as Record<string, unknown>;
    const state: MobileSetupState = {};
    if (typeof record.completedAt === "number" && Number.isFinite(record.completedAt)) {
      state.completedAt = record.completedAt;
    }
    if (typeof record.dismissedAt === "number" && Number.isFinite(record.dismissedAt)) {
      state.dismissedAt = record.dismissedAt;
    }
    if (typeof record.snoozeUntil === "number" && Number.isFinite(record.snoozeUntil)) {
      state.snoozeUntil = record.snoozeUntil;
    }
    if (typeof record.lastUserId === "string" && record.lastUserId.trim() !== "") {
      state.lastUserId = record.lastUserId;
    }
    return state;
  } catch {
    return {};
  }
}

async function saveSetupState(state: MobileSetupState): Promise<void> {
  try {
    await AsyncStorage.setItem(SETUP_STATE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write errors so setup UX never crashes
  }
}

export async function markSetupCompleted(userId?: string): Promise<void> {
  const prev = await getSetupState();
  const next: MobileSetupState = {
    completedAt: Date.now(),
  };
  const resolvedUserId =
    typeof userId === "string" && userId.trim() !== "" ? userId.trim() : prev.lastUserId;
  if (resolvedUserId) {
    next.lastUserId = resolvedUserId;
  }
  await saveSetupState(next);
}

export async function markSetupDismissed(snoozeHours = 24): Promise<void> {
  const prev = await getSetupState();
  const now = Date.now();
  const validHours = Number.isFinite(snoozeHours) ? Math.max(0, snoozeHours) : 24;
  const next: MobileSetupState = {
    ...prev,
    dismissedAt: now,
    snoozeUntil: now + validHours * MS_PER_HOUR,
  };
  await saveSetupState(next);
}

export async function clearSetupDismissal(): Promise<void> {
  const prev = await getSetupState();
  const next: MobileSetupState = {};
  if (prev.completedAt !== undefined) next.completedAt = prev.completedAt;
  if (prev.lastUserId !== undefined) next.lastUserId = prev.lastUserId;
  await saveSetupState(next);
}
