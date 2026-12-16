import crypto from "crypto";
import { normalizeAndValidatePhone } from "@/lib/utils/phoneNormalizer";
import { getVbCampaign, syncVbCampaignCounters } from "./schema";
import type {
  EnrollManualEntry,
  EnrollOptions,
  EnrollResult,
  VoiceBroadcastAdapter,
  VoiceBroadcastDb,
} from "./types";

/**
 * Parses pasted text or CSV rows into phone/name pairs.
 * Supports:
 * - Single column of numbers (newline, comma, semicolon, or tab separated)
 * - Two-column CSV/TSV with optional header ("name,phone" or "phone,name")
 */
export function parsePhoneInput(rawText: string): EnrollManualEntry[] {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const entries: EnrollManualEntry[] = [];
  let phoneIdx = 0;
  let nameIdx = -1;

  const firstParts = lines[0].split(/[,\t;|]/).map((s) => s.trim().replace(/^["']|["']$/g, ""));
  const hasHeader = firstParts.some((p) =>
    /^(phone|mobile|number|contact|name|student|lead)$/i.test(p)
  );

  let startRow = 0;
  if (hasHeader) {
    startRow = 1;
    const foundPhone = firstParts.findIndex((p) => /phone|mobile|number|contact/i.test(p));
    const foundName = firstParts.findIndex((p) => /name|student|lead/i.test(p));
    if (foundPhone >= 0) phoneIdx = foundPhone;
    if (foundName >= 0) nameIdx = foundName;
  }

  for (let i = startRow; i < lines.length; i++) {
    const line = lines[i];
    // If single-line comma-separated numbers without header (e.g. "9876543210, 9876543211")
    const parts = line.split(/[,\t;|]/).map((s) => s.trim().replace(/^["']|["']$/g, ""));

    if (!hasHeader && parts.length > 2) {
      for (const p of parts) {
        if (p) entries.push({ phone_number: p, name: "" });
      }
      continue;
    }

    if (!hasHeader && parts.length === 2) {
      const p0Digits = parts[0].replace(/[^0-9]/g, "");
      const p1Digits = parts[1].replace(/[^0-9]/g, "");
      if (p0Digits.length >= 10 && p1Digits.length >= 10) {
        entries.push({ phone_number: parts[0], name: "" });
        entries.push({ phone_number: parts[1], name: "" });
      } else if (p1Digits.length >= 10 && p0Digits.length < 10) {
        entries.push({ phone_number: parts[1], name: parts[0] });
      } else {
        entries.push({ phone_number: parts[0], name: parts[1] });
      }
      continue;
    }

    const phone = parts[phoneIdx] ?? "";
    const name = nameIdx >= 0 ? parts[nameIdx] ?? "" : "";
    if (phone) {
      entries.push({ phone_number: phone, name });
    }
  }

  return entries;
}

function getExistingCampaignPhones(db: VoiceBroadcastDb, campaignId: string): Set<string> {
  const rows = db
    .prepare("SELECT DISTINCT phone_number FROM vb_campaign_leads WHERE campaign_id = ?")
    .all(campaignId) as { phone_number: string }[];
  return new Set(rows.map((r) => r.phone_number));
}

function getCrossActivePhones(db: VoiceBroadcastDb, excludeCampaignId: string): Set<string> {
  const rows = db
    .prepare(
      `SELECT DISTINCT l.phone_number
       FROM vb_campaign_leads l
       JOIN vb_campaigns c ON l.campaign_id = c.id
       WHERE c.status IN ('running', 'paused')
         AND l.status IN ('pending', 'dialing', 'ringing', 'connected')
         AND c.id != ?`
    )
    .all(excludeCampaignId) as { phone_number: string }[];
  return new Set(rows.map((r) => r.phone_number));
}

function getRecentCallHistory(
  db: VoiceBroadcastDb,
  phones: string[]
): Map<string, { status: string; completedAtMs: number }> {
  const map = new Map<string, { status: string; completedAtMs: number }>();
  if (phones.length === 0) return map;

  for (let i = 0; i < phones.length; i += 400) {
    const chunk = phones.slice(i, i + 400);
    const placeholders = chunk.map(() => "?").join(",");
    const rows = db
      .prepare(
        `SELECT phone_number, status, completed_at
         FROM vb_campaign_leads
         WHERE phone_number IN (${placeholders})
           AND status NOT IN ('pending', 'dialing', 'ringing', 'connected')
           AND completed_at IS NOT NULL AND completed_at != ''
         ORDER BY completed_at DESC`
      )
      .all(...chunk) as { phone_number: string; status: string; completed_at: string }[];

    for (const r of rows) {
      if (!map.has(r.phone_number)) {
        const ms = Date.parse(r.completed_at);
        if (Number.isFinite(ms)) {
          map.set(r.phone_number, { status: r.status, completedAtMs: ms });
        }
      }
    }
  }
  return map;
}

export async function enrollLeads(
  db: VoiceBroadcastDb,
  adapter: VoiceBroadcastAdapter,
  campaignId: string,
  options: EnrollOptions
): Promise<EnrollResult> {
  const campaign = getVbCampaign(db, campaignId);
  if (!campaign) {
    throw new Error(`Campaign ${campaignId} not found`);
  }

  let rawCandidates: Array<{ phone_number: string; name: string; crm_lead_id: number | null }> = [];

  if (options.source === "crm") {
    const crmLeads = await adapter.resolveCrmLeads(options.filtersOrIds || {});
    rawCandidates = crmLeads.map((l) => ({
      phone_number: l.phone,
      name: l.name,
      crm_lead_id: l.crmLeadId,
    }));
  } else {
    const manualList = [
      ...(options.entries || []),
      ...(options.rawText ? parsePhoneInput(options.rawText) : []),
    ];
    rawCandidates = manualList.map((m) => ({
      phone_number: m.phone_number,
      name: m.name || "",
      crm_lead_id: m.crm_lead_id ?? null,
    }));
  }

  const skippedReasons = {
    invalid: 0,
    intra_dedup: 0,
    cross_active: 0,
    cooldown: 0,
  };

  // Normalize & validate all candidates, preserving batch-level dedup
  const normalizedCandidates: Array<{
    e164: string;
    name: string;
    crm_lead_id: number | null;
  }> = [];
  const batchSeen = new Set<string>();

  for (const cand of rawCandidates) {
    const res = normalizeAndValidatePhone(cand.phone_number);
    if (!res.valid) {
      skippedReasons.invalid += 1;
      continue;
    }

    if (campaign.dedup_intra_campaign && !options.forceOverride) {
      if (batchSeen.has(res.e164)) {
        skippedReasons.intra_dedup += 1;
        continue;
      }
      batchSeen.add(res.e164);
    }

    let crmLeadId = cand.crm_lead_id;
    let resolvedName = cand.name;
    if (crmLeadId === null) {
      const matched = await adapter.resolveLeadByPhone(res.e164);
      if (matched) {
        crmLeadId = matched.crmLeadId;
        if (!resolvedName && matched.name) {
          resolvedName = matched.name;
        }
      }
    }

    normalizedCandidates.push({
      e164: res.e164,
      name: resolvedName,
      crm_lead_id: crmLeadId,
    });
  }

  const force = Boolean(options.forceOverride);
  const existingPhones =
    !force && campaign.dedup_intra_campaign ? getExistingCampaignPhones(db, campaignId) : new Set<string>();
  const crossActivePhones =
    !force && campaign.dedup_cross_active ? getCrossActivePhones(db, campaignId) : new Set<string>();
  const recentHistory =
    !force && campaign.enable_cooldown
      ? getRecentCallHistory(
          db,
          normalizedCandidates.map((c) => c.e164)
        )
      : new Map<string, { status: string; completedAtMs: number }>();

  const nowMs = Date.now();
  const answeredCooldownMs = campaign.cooldown_answered_hours * 3600_000;
  const missedCooldownMs = campaign.cooldown_missed_hours * 3600_000;

  const eligible: typeof normalizedCandidates = [];

  for (const cand of normalizedCandidates) {
    if (!force && campaign.dedup_intra_campaign && existingPhones.has(cand.e164)) {
      skippedReasons.intra_dedup += 1;
      continue;
    }

    if (!force && campaign.dedup_cross_active && crossActivePhones.has(cand.e164)) {
      skippedReasons.cross_active += 1;
      continue;
    }

    if (!force && campaign.enable_cooldown) {
      const hist = recentHistory.get(cand.e164);
      if (hist) {
        const isAnswered = hist.status === "completed" || hist.status === "answered";
        const requiredGapMs = isAnswered ? answeredCooldownMs : missedCooldownMs;
        if (requiredGapMs > 0 && nowMs - hist.completedAtMs < requiredGapMs) {
          skippedReasons.cooldown += 1;
          continue;
        }
      }
    }

    eligible.push(cand);
  }

  let linkedCrmCount = 0;
  if (eligible.length > 0) {
    const createdAt = new Date().toISOString();
    const insertStmt = db.prepare(
      `INSERT INTO vb_campaign_leads (
        id, campaign_id, crm_lead_id, phone_number, name, status, created_at
      ) VALUES (?, ?, ?, ?, ?, 'pending', ?)`
    );

    const insertTx = db.transaction(() => {
      for (const item of eligible) {
        if (item.crm_lead_id !== null) linkedCrmCount += 1;
        insertStmt.run(
          `vbl_${crypto.randomUUID().slice(0, 12)}`,
          campaignId,
          item.crm_lead_id,
          item.e164,
          item.name,
          createdAt
        );
      }
    });
    insertTx();
    syncVbCampaignCounters(db, campaignId);
  }

  const skipped =
    skippedReasons.invalid +
    skippedReasons.intra_dedup +
    skippedReasons.cross_active +
    skippedReasons.cooldown;

  return {
    total_received: rawCandidates.length,
    enrolled: eligible.length,
    skipped,
    linked_crm_count: linkedCrmCount,
    skipped_reasons: skippedReasons,
  };
}
