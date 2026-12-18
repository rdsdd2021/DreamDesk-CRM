import type Database from "better-sqlite3";

export interface RetryAndGuardrailPolicy {
  maxAttempts: number;
  cooldownHours: number;
  exhausted_status: string;
  protectConnectedLeads: boolean;
  enforceCooldownLock: boolean;
  autoRollbackUnverified: boolean;
  otherPhoneWindowMinutes: number;
  requireCallLogStrict: boolean;
}

const DEFAULT_POLICY: RetryAndGuardrailPolicy = {
  maxAttempts: 3,
  cooldownHours: 3,
  exhausted_status: "Unreachable",
  protectConnectedLeads: true,
  enforceCooldownLock: true,
  autoRollbackUnverified: true,
  otherPhoneWindowMinutes: 30,
  requireCallLogStrict: false,
};

/**
 * Reads `dialer_retry_policy` and `call_verification_guardrail` from `crm_policies`
 * with safe defaults.
 */
export function getRetryAndGuardrailPolicy(db: Database.Database): RetryAndGuardrailPolicy {
  const policy: RetryAndGuardrailPolicy = { ...DEFAULT_POLICY };

  try {
    const retryPolicyRow = db
      .prepare("SELECT config FROM crm_policies WHERE id = 'dialer_retry_policy' AND is_enabled = 1")
      .get() as { config?: string | null } | undefined;

    if (retryPolicyRow?.config) {
      const parsed = JSON.parse(retryPolicyRow.config);
      if (parsed.max_attempts !== undefined && parsed.max_attempts !== null) {
        const n = Number(parsed.max_attempts);
        if (Number.isFinite(n) && n > 0) policy.maxAttempts = n;
      }
      if (parsed.cooldown_hours !== undefined && parsed.cooldown_hours !== null) {
        const n = Number(parsed.cooldown_hours);
        if (Number.isFinite(n) && n >= 0) policy.cooldownHours = n;
      }
      if (typeof parsed.exhausted_status === "string" && parsed.exhausted_status.trim()) {
        policy.exhausted_status = parsed.exhausted_status.trim();
      }
    }
  } catch {
    // Fall back to defaults on malformed config or missing table
  }

  try {
    const guardrailRow = db
      .prepare("SELECT is_enabled, config FROM crm_policies WHERE id = 'call_verification_guardrail'")
      .get() as { is_enabled: number; config?: string | null } | undefined;

    if (guardrailRow) {
      if (!guardrailRow.is_enabled) {
        policy.protectConnectedLeads = false;
        policy.enforceCooldownLock = false;
        policy.autoRollbackUnverified = false;
        policy.requireCallLogStrict = false;
      } else if (guardrailRow.config) {
        const gCfg = JSON.parse(guardrailRow.config);
        if (typeof gCfg.protect_connected_leads === "boolean") {
          policy.protectConnectedLeads = gCfg.protect_connected_leads;
        }
        if (typeof gCfg.enforce_cooldown_lock === "boolean") {
          policy.enforceCooldownLock = gCfg.enforce_cooldown_lock;
        }
        if (typeof gCfg.auto_rollback_unverified === "boolean") {
          policy.autoRollbackUnverified = gCfg.auto_rollback_unverified;
        }
        if (typeof gCfg.other_phone_window_minutes === "number" && Number.isFinite(gCfg.other_phone_window_minutes)) {
          policy.otherPhoneWindowMinutes = gCfg.other_phone_window_minutes;
        }
        if (typeof gCfg.require_call_log_strict === "boolean") {
          policy.requireCallLogStrict = gCfg.require_call_log_strict;
        }
      }
    }
  } catch {
    // Fall back to defaults on malformed config or missing table
  }

  return policy;
}

/**
 * Returns true if the lead has prior connected call history:
 * either `leadCallOutcome === 'answered'` or a CallSync log with `duration_sec >= 5`.
 */
export function hasLeadConnectedHistory(
  db: Database.Database,
  leadId: number,
  leadCallOutcome?: string | null
): boolean {
  if (leadCallOutcome === "answered") {
    return true;
  }
  const connRow = db
    .prepare("SELECT id FROM callsync_logs WHERE lead_id = ? AND duration_sec >= 5 LIMIT 1")
    .get(leadId);
  return Boolean(connRow);
}
