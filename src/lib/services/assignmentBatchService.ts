import { getDatabase, withDbRetry } from "@/lib/db/database";
import {
  FilterParams,
  BulkAssignRequest,
  User,
  AssignmentRule,
  BulkTaskConfig,
  AssignmentBatchSummary,
  AssignmentBatchCallerStat,
  AssignmentReportStageColumn,
} from "@/types/crm";
import { TasksService } from "@/lib/services/tasksService";
import { PolicyService } from "@/lib/services/policyService";
import { LeadsService } from "@/lib/services/leadsService";

export class AssignmentBatchService {
  private static safeParseJson(jsonString?: string): Record<string, any> {
    if (!jsonString) return {};
    try {
      return JSON.parse(jsonString);
    } catch {
      return {};
    }
  }

  /**
   * When a previously dispositioned/contacted lead is reassigned to a new caller,
   * snapshots the prior outcome into previous_* columns and resets stage to 'New'
   * so the new caller's uncalled queue and Smart Claim remain accurate.
   */
  public static applyReassignmentHandoff(db: any, leadId: number, newUserId: string | null) {
    const nextAssignee = newUserId || null;
    const prev = db.prepare(`
      SELECT l.assigned_to, l.status, l.disposition_id, l.attempt_count, l.notes,
             u.name as prev_user_name, d.name as prev_disp_name
      FROM leads l
      LEFT JOIN users u ON l.assigned_to = u.id
      LEFT JOIN dispositions d ON l.disposition_id = d.id
      WHERE l.id = ?
    `).get(leadId) as any;

    if (!prev) return;
    if ((prev.assigned_to || null) === nextAssignee) return;

    // Snapshot current lead state onto any open assignment_batch_members rows for the previous assignee
    db.prepare(`
      UPDATE assignment_batch_members
      SET handed_off_at = CURRENT_TIMESTAMP,
          handoff_status = ?,
          handoff_disposition_id = ?,
          handoff_attempt_count = ?
      WHERE lead_id = ?
        AND handed_off_at IS NULL
        AND assigned_to != COALESCE(?, '')
    `).run(
      prev.status ?? null,
      prev.disposition_id ?? null,
      prev.attempt_count ?? 0,
      leadId,
      nextAssignee ?? ""
    );

    if (!nextAssignee) return;

    const hadPriorWork = Boolean(
      prev.disposition_id ||
      (prev.status && prev.status !== "New") ||
      (prev.attempt_count && prev.attempt_count > 0)
    );
    if (!hadPriorWork) return;

    db.prepare(`
      UPDATE leads
      SET
        is_reassigned = 1,
        previous_counselor_name = ?,
        previous_disposition_name = ?,
        previous_notes = ?,
        reassigned_at = CURRENT_TIMESTAMP,
        status = 'New',
        disposition_id = NULL,
        sub_disposition_id = NULL,
        callback_at = NULL,
        cooldown_until = NULL,
        attempt_count = 0
      WHERE id = ?
    `).run(
      prev.prev_user_name || (prev.assigned_to ? "Previous Caller" : "Unassigned"),
      prev.prev_disp_name || prev.status || "Contacted",
      prev.notes || null,
      leadId
    );
  }

  static bulkAssign(
    request: BulkAssignRequest,
    currentUser?: User | null
  ): { affectedCount: number; skippedLockedCount?: number; counselorTally?: Record<string, number>; message: string } {
    const db = getDatabase();

    // Determine target lead IDs
    let targetLeadIds: number[] = [];

    if (request.lead_ids && request.lead_ids.length > 0 && !request.apply_to_all_filtered) {
      targetLeadIds = request.lead_ids;
    } else {
      // Query target IDs based on current filters
      const filterParams = request.filter_params || {};
      const { whereClause, queryParams } = LeadsService.buildWhereClause(filterParams);
      const limit = request.total_to_assign ? `LIMIT ${Math.max(1, request.total_to_assign)}` : "";

      const sql = `
        SELECT leads.id 
        FROM leads 
        LEFT JOIN users ON leads.assigned_to = users.id 
        LEFT JOIN campaigns ON leads.campaign_id = campaigns.id 
        LEFT JOIN dispositions ON leads.disposition_id = dispositions.id 
        ${whereClause} 
        ORDER BY leads.id ASC 
        ${limit}
      `;
      const rows = db.prepare(sql).all(queryParams) as { id: number }[];
      targetLeadIds = rows.map((r) => r.id);
    }

    const campaignId = request.campaign_id || request.filter_params?.campaign_id?.[0] || null;

    if (request.skip_other_campaigns && campaignId && targetLeadIds.length > 0) {
      const allowedSet = new Set<number>();
      const chunkSize = 500;
      const checkStmtCache = new Map<number, any>();
      for (let i = 0; i < targetLeadIds.length; i += chunkSize) {
        const chunk = targetLeadIds.slice(i, i + chunkSize);
        let stmt = checkStmtCache.get(chunk.length);
        if (!stmt) {
          const placeholders = chunk.map(() => "?").join(",");
          stmt = db.prepare(`
            SELECT id FROM leads
            WHERE id IN (${placeholders})
              AND (campaign_id IS NULL OR TRIM(campaign_id) = '' OR campaign_id = ?)
          `);
          checkStmtCache.set(chunk.length, stmt);
        }
        const rows = stmt.all(...chunk, campaignId) as { id: number }[];
        for (const r of rows) allowedSet.add(r.id);
      }
      targetLeadIds = targetLeadIds.filter((id) => allowedSet.has(id));
    }

    if (targetLeadIds.length === 0) {
      return { affectedCount: 0, counselorTally: {}, message: "No matching leads found for assignment." };
    }

    // Validate target leads against Counselor Ownership Lock Policy
    const policyResult = PolicyService.validateBulkReassignment({
      leadIds: targetLeadIds,
      newUserId: request.single_user_id,
      currentUser,
      overridePolicy: request.override_policy,
    });

    const isPrivileged = Boolean(currentUser && (currentUser.role === "admin" || currentUser.role === "team_lead"));
    const lockedSet = new Set(policyResult.lockedIds);

    let finalLeadIds = targetLeadIds;
    let skippedLockedCount = 0;

    // Non-privileged users or requests without override cannot touch locked leads
    if (!isPrivileged || request.override_policy === false) {
      finalLeadIds = policyResult.allowedIds;
      skippedLockedCount = policyResult.lockedIds.length;
    }

    if (finalLeadIds.length === 0) {
      const firstMsg = policyResult.violations[0]?.message;
      return {
        affectedCount: 0,
        skippedLockedCount,
        counselorTally: {},
        message: firstMsg || `All ${targetLeadIds.length} selected leads are protected under the 7-day call lock policy.`,
      };
    }

    const updateLead = db.prepare(`
      UPDATE leads 
      SET assigned_to = @userId,
          assignment_batch_id = @batchId,
          campaign_id = COALESCE(@campaignId, campaign_id),
          assigned_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP 
      WHERE id = @id
    `);

    const batchId =
      (request.assignment_batch_id && request.assignment_batch_id.trim()) ||
      `batch_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const filterObj = request.filter_params || {};
    const filterSummary = this.buildFilterSummary(filterObj);
    const batchName =
      (request.assignment_name && request.assignment_name.trim()) ||
      `Assignment — ${new Date().toLocaleString("en-IN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}`;

    let affectedCount = 0;
    const counselorTally: Record<string, number> = {};
    const counselorList = db.prepare("SELECT id, name FROM users").all() as { id: string; name: string }[];
    const counselorMap = new Map<string, string>(counselorList.map((c) => [c.id, c.name]));

    const insertAssignActivity = db.prepare(`
      INSERT INTO lead_activities (lead_id, activity_type, title, description, old_value, new_value, metadata, performed_by_name)
      VALUES (@lead_id, 'assigned', @title, @description, 'Unassigned', @new_value, @metadata, @performed_by)
    `);

    const insertBatchMember = db.prepare(`
      INSERT INTO assignment_batch_members (batch_id, lead_id, assigned_to, source)
      VALUES (@batchId, @leadId, @userId, 'initial')
    `);

    const performerName = currentUser?.name || "Admin";

    withDbRetry(() => {
      const assignTransaction = db.transaction(() => {
        db.prepare(`
          INSERT OR IGNORE INTO assignment_batches (id, name, filter_params, filter_summary, mode, campaign_id, created_by, created_by_name)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          batchId,
          batchName,
          JSON.stringify(filterObj),
          filterSummary,
          request.mode,
          campaignId,
          currentUser?.id || null,
          performerName
        );

        if (request.mode === "single") {
          const userId = request.single_user_id || null;
          const cName = userId ? counselorMap.get(userId) || "Counselor" : "Unassigned";
          for (const id of finalLeadIds) {
            const isOverride = lockedSet.has(id);
            this.applyReassignmentHandoff(db, id, userId);
            updateLead.run({ id, userId, batchId: userId ? batchId : null, campaignId });
            if (userId) {
              insertBatchMember.run({ batchId, leadId: id, userId });
            }
            insertAssignActivity.run({
              lead_id: id,
              title: isOverride ? `Assigned to Counselor: ${cName} (Lock Overridden)` : `Assigned to Counselor: ${cName}`,
              description: isOverride
                ? `Allocated via "${batchName}" (Admin/Team Leader override of 7-day lock)`
                : `Allocated via "${batchName}" (${request.mode})`,
              new_value: cName,
              metadata: JSON.stringify({ assigned_to: userId, batchId, batchName, mode: request.mode, is_override: isOverride }),
              performed_by: performerName,
            });
            affectedCount++;
            if (userId) {
              counselorTally[userId] = (counselorTally[userId] || 0) + 1;
            }
          }
        } else if (request.mode === "auto") {
          const userIds = request.selected_user_ids || [];
          if (userIds.length === 0) throw new Error("No counselors selected for auto-assignment.");

          // Round-robin equal distribution
          finalLeadIds.forEach((id, index) => {
            const userId = userIds[index % userIds.length];
            const cName = counselorMap.get(userId) || "Counselor";
            const isOverride = lockedSet.has(id);
            this.applyReassignmentHandoff(db, id, userId);
            updateLead.run({ id, userId, batchId, campaignId });
            insertBatchMember.run({ batchId, leadId: id, userId });
            insertAssignActivity.run({
              lead_id: id,
              title: isOverride ? `Assigned to Counselor: ${cName} (Lock Overridden)` : `Assigned to Counselor: ${cName}`,
              description: isOverride
                ? `Allocated via "${batchName}" (Admin/Team Leader override of 7-day lock)`
                : `Allocated via "${batchName}" (round-robin)`,
              new_value: cName,
              metadata: JSON.stringify({ assigned_to: userId, batchId, batchName, mode: request.mode, is_override: isOverride }),
              performed_by: performerName,
            });
            affectedCount++;
            counselorTally[userId] = (counselorTally[userId] || 0) + 1;
          });
        } else if (request.mode === "quota") {
          const quotas = request.user_quotas || {};
          let currentIndex = 0;

          for (const [userId, quota] of Object.entries(quotas)) {
            const countToGive = Math.min(quota, finalLeadIds.length - currentIndex);
            const cName = counselorMap.get(userId) || "Counselor";
            for (let i = 0; i < countToGive; i++) {
              const id = finalLeadIds[currentIndex++];
              const isOverride = lockedSet.has(id);
              this.applyReassignmentHandoff(db, id, userId);
              updateLead.run({ id, userId, batchId, campaignId });
              insertBatchMember.run({ batchId, leadId: id, userId });
              insertAssignActivity.run({
                lead_id: id,
                title: isOverride ? `Assigned to Counselor: ${cName} (Lock Overridden)` : `Assigned to Counselor: ${cName}`,
                description: isOverride
                  ? `Allocated via "${batchName}" (Admin/Team Leader override of 7-day lock)`
                  : `Allocated via "${batchName}" (${countToGive} quota target)`,
                new_value: cName,
                metadata: JSON.stringify({ assigned_to: userId, batchId, batchName, mode: request.mode, quota, is_override: isOverride }),
                performed_by: performerName,
              });
              affectedCount++;
              counselorTally[userId] = (counselorTally[userId] || 0) + 1;
            }
            if (currentIndex >= finalLeadIds.length) break;
          }
        }

        // Log bulk action
        db.prepare(`
          INSERT INTO activity_logs (action_type, description, affected_count, metadata, performed_by)
          VALUES ('bulk_assign', @description, @affectedCount, @metadata, @performed_by)
        `).run({
          description: `Bulk assigned ${affectedCount} leads in "${batchName}" (${request.mode})`,
          affectedCount,
          metadata: JSON.stringify({
            batchId,
            batchName,
            mode: request.mode,
            finalLeadIdsCount: finalLeadIds.length,
            skippedLockedCount,
          }),
          performed_by: performerName,
        });
      });

      assignTransaction();
    });

    LeadsService.invalidateCache();

    let resultMessage = `Successfully assigned ${affectedCount} student leads.`;
    if (skippedLockedCount > 0) {
      resultMessage += ` (${skippedLockedCount} protected leads contacted in the last 7 days were preserved).`;
    } else if (isPrivileged && policyResult.lockedIds.length > 0) {
      resultMessage += ` (Included ${policyResult.lockedIds.length} protected leads via Admin/Team Leader override).`;
    }

    // Optional: Create Follow-up Tasks and notify Callers
    if (request.task_config?.create_task && finalLeadIds.length > 0) {
      const taskRes = TasksService.createBulkTasksForLeads({
        leadIds: finalLeadIds,
        taskConfig: request.task_config,
        createdBy: performerName,
        sourceAction: "bulk_assign",
      });
      if (taskRes.tasksCreated > 0) {
        resultMessage += ` Scheduled ${taskRes.tasksCreated} [${request.task_config.priority.toUpperCase()}] priority task(s) for ${taskRes.counselorCount} caller(s).`;
      }
    }

    return {
      affectedCount,
      skippedLockedCount,
      counselorTally,
      message: resultMessage,
    };
  }

  static buildFilterSummary(filterParams?: FilterParams): string {
    if (!filterParams) return "All Unfiltered Leads";
    const parts: string[] = [];
    if (filterParams.search?.trim()) parts.push(`Search: "${filterParams.search.trim()}"`);
    if (filterParams.status && filterParams.status.length > 0) parts.push(`Stage: ${filterParams.status.join(", ")}`);
    if (filterParams.campaign_id && filterParams.campaign_id.length > 0) parts.push(`Campaign: ${filterParams.campaign_id.join(", ")}`);
    if (filterParams.disposition_id && filterParams.disposition_id.length > 0) parts.push(`Disposition: ${filterParams.disposition_id.join(", ")}`);
    if (filterParams.tags && filterParams.tags.length > 0) parts.push(`Tags: ${filterParams.tags.join(", ")}`);
    const rawRecency =
      filterParams.calling_recency && filterParams.calling_recency !== "all"
        ? filterParams.calling_recency
        : filterParams.facets?.calling_recency;
    if (rawRecency) {
      const recencyVals = (Array.isArray(rawRecency) ? rawRecency : [rawRecency])
        .flatMap((v) => String(v).split(","))
        .map((v) => v.trim())
        .filter((v) => v && v !== "all");
      if (recencyVals.length > 0) {
        parts.push(`Calling Recency: ${recencyVals.join(", ")}`);
      }
    }
    const rawCallVolume =
      filterParams.call_volume && filterParams.call_volume.length > 0
        ? filterParams.call_volume
        : filterParams.facets?.call_volume;
    if (rawCallVolume) {
      const volVals = (Array.isArray(rawCallVolume) ? rawCallVolume : [rawCallVolume])
        .flatMap((v) => String(v).split(","))
        .map((v) => v.trim())
        .filter(Boolean);
      if (volVals.length > 0) {
        parts.push(`Call Volume: ${volVals.join(", ")}`);
      }
    }
    if (filterParams.facets) {
      for (const [k, vals] of Object.entries(filterParams.facets)) {
        if (k === "calling_recency" || k === "call_volume") continue;
        if (vals && Array.isArray(vals) && vals.length > 0) {
          const formatted = vals.map((v) => (v === "__empty__" ? "Empty / No Value" : v));
          parts.push(`${k}: ${formatted.join(", ")}`);
        }
      }
    }
    if (filterParams.date_from || filterParams.date_to) {
      parts.push(`Date: ${filterParams.date_from || "..."} → ${filterParams.date_to || "..."}`);
    }
    return parts.length > 0 ? parts.join(" · ") : "All Matching Leads";
  }

  /**
   * Smart Filter Claim:
   * - Requires 0 pending 'New' (uncalled) leads AND 0 'Follow-up' leads for the caller.
   * - Pulls unassigned leads strictly from the caller's most recent named assignment batch filter.
   * - Respects 7-day counselor ownership lock, retry cooldowns, and active claim cap.
   */
  static claimUnassignedLeads(
    userId: string,
    count: number = 25,
    currentUser?: User | null
  ): { claimedCount: number; leadIds?: number[]; batchName?: string; remainingInFilter?: number; message: string } {
    const db = getDatabase();
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId) as User | undefined;
    if (!user) throw new Error("Counselor not found");

    // 1. Check caller eligibility: 0 New (uncalled) AND 0 Follow-up leads
    const pendingCounts = db.prepare(`
      SELECT
        SUM(CASE WHEN status = 'New' THEN 1 ELSE 0 END) as new_cnt,
        SUM(CASE WHEN status = 'Follow-up' THEN 1 ELSE 0 END) as followup_cnt
      FROM leads
      WHERE assigned_to = ?
    `).get(userId) as { new_cnt: number | null; followup_cnt: number | null };

    const newCnt = Number(pendingCounts?.new_cnt || 0);
    const followupCnt = Number(pendingCounts?.followup_cnt || 0);

    if (newCnt > 0) {
      return {
        claimedCount: 0,
        message: `Cannot claim yet: you still have ${newCnt} uncalled (New) lead${newCnt === 1 ? "" : "s"}. Dial all assigned leads first.`,
      };
    }

    if (followupCnt > 0) {
      return {
        claimedCount: 0,
        message: `Cannot claim yet: you have ${followupCnt} pending Follow-up lead${followupCnt === 1 ? "" : "s"}. Clear follow-ups before claiming more.`,
      };
    }

    // 2. Find the caller's named assignment batches ordered newest first
    const batches = db.prepare(`
      SELECT DISTINCT ab.*
      FROM assignment_batch_members abm
      JOIN assignment_batches ab ON abm.batch_id = ab.id
      WHERE abm.assigned_to = ?
      ORDER BY ab.created_at DESC
    `).all(userId) as any[];

    if (batches.length === 0) {
      return {
        claimedCount: 0,
        message: "No named assignment batch found for your account yet. Ask your Team Lead to assign a batch first.",
      };
    }

    const hasFilteredBatch = batches.some(
      (b) => Object.keys(this.safeParseJson(b.filter_params)).length > 0
    );
    const candidateBatches = hasFilteredBatch
      ? batches.filter((b) => Object.keys(this.safeParseJson(b.filter_params)).length > 0)
      : batches;

    const cap = Math.min(25, Math.max(1, count));
    let latestBatch: any = null;
    let whereClause = "";
    let queryParams: Record<string, any> = {};
    let allowedIds: number[] = [];
    let anyLockedInChecked = false;

    // 3. Pick the latest batch with eligible unassigned leads
    for (const batch of candidateBatches) {
      const batchFilter: FilterParams = this.safeParseJson(batch.filter_params) as FilterParams;
      const poolFilter: FilterParams = {
        ...batchFilter,
        assigned_to: ["unassigned"],
      };

      const built = LeadsService.buildWhereClause(poolFilter);
      const candidateSql = `
        SELECT leads.id
        FROM leads
        LEFT JOIN users ON leads.assigned_to = users.id
        LEFT JOIN campaigns ON leads.campaign_id = campaigns.id
        LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
        ${built.whereClause}
        AND (leads.cooldown_until IS NULL OR datetime(leads.cooldown_until) <= datetime('now'))
        ORDER BY leads.id ASC
        LIMIT @limit
      `;

      const unassignedRows = db.prepare(candidateSql).all({
        ...built.queryParams,
        limit: cap * 3,
      }) as { id: number }[];

      if (unassignedRows.length === 0) {
        continue;
      }

      const candidateIds = unassignedRows.map((r) => r.id);

      // 4. Validate candidates against 7-day counselor ownership lock policy
      const policyResult = PolicyService.validateBulkReassignment({
        leadIds: candidateIds,
        newUserId: userId,
        currentUser,
        overridePolicy: false,
      });

      const batchAllowedIds = policyResult.allowedIds.slice(0, cap);
      if (batchAllowedIds.length === 0) {
        anyLockedInChecked = true;
        continue;
      }

      latestBatch = batch;
      whereClause = built.whereClause;
      queryParams = built.queryParams;
      allowedIds = batchAllowedIds;
      break;
    }

    if (!latestBatch) {
      const fallbackBatch = candidateBatches[0];
      if (anyLockedInChecked) {
        return {
          claimedCount: 0,
          batchName: fallbackBatch.name,
          message: `All candidate leads in "${fallbackBatch.name}" are currently protected under counselor ownership locks.`,
        };
      }
      return {
        claimedCount: 0,
        batchName: fallbackBatch.name,
        remainingInFilter: 0,
        message: `No unassigned leads remaining in "${fallbackBatch.name}" (or matching leads are in retry cooldown).`,
      };
    }

    const placeholders = allowedIds.map(() => "?").join(",");

    const claimTx = db.transaction(() => {
      db.prepare(`
        UPDATE leads 
        SET assigned_to = ?, assignment_batch_id = ?, assigned_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP 
        WHERE id IN (${placeholders}) AND assigned_to IS NULL
      `).run(userId, latestBatch.id, ...allowedIds);

      const insertMember = db.prepare(`
        INSERT INTO assignment_batch_members (batch_id, lead_id, assigned_to, source)
        VALUES (?, ?, ?, 'claimed')
      `);

      const insertClaimActivity = db.prepare(`
        INSERT INTO lead_activities (lead_id, activity_type, title, description, old_value, new_value, metadata, performed_by_id, performed_by_name)
        VALUES (?, 'assigned', ?, ?, 'Unassigned', ?, ?, ?, ?)
      `);

      for (const id of allowedIds) {
        insertMember.run(latestBatch.id, id, userId);
        insertClaimActivity.run(
          id,
          `Claimed by Counselor: ${user.name}`,
          `Self-claimed from batch "${latestBatch.name}"`,
          user.name,
          JSON.stringify({ userId: user.id, batchId: latestBatch.id, batchName: latestBatch.name }),
          user.id,
          user.name
        );
      }

      db.prepare(`
        INSERT INTO activity_logs (action_type, description, affected_count, metadata, performed_by)
        VALUES ('lead_claim', ?, ?, ?, ?)
      `).run(
        `Counselor ${user.name} claimed ${allowedIds.length} leads from "${latestBatch.name}"`,
        allowedIds.length,
        JSON.stringify({ userId: user.id, batchId: latestBatch.id, batchName: latestBatch.name, claimedIds: allowedIds }),
        user.name
      );
    });

    withDbRetry(() => {
      claimTx();
    });
    LeadsService.invalidateCache();

    // Compute remaining unassigned leads in this filter
    const remRow = db.prepare(`
      SELECT COUNT(*) as cnt
      FROM leads
      LEFT JOIN users ON leads.assigned_to = users.id
      LEFT JOIN campaigns ON leads.campaign_id = campaigns.id
      LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
      ${whereClause}
      AND (leads.cooldown_until IS NULL OR datetime(leads.cooldown_until) <= datetime('now'))
    `).get(queryParams) as { cnt: number };

    const remainingInFilter = Number(remRow?.cnt || 0);

    return {
      claimedCount: allowedIds.length,
      leadIds: allowedIds,
      batchName: latestBatch.name,
      remainingInFilter,
      message: `Claimed ${allowedIds.length} leads from "${latestBatch.name}" (${remainingInFilter} remaining in filter).`,
    };
  }

  /**
   * Generates Team Lead Assignment Reports with batch filter snapshots, remaining unassigned pool counts, and caller-wise breakdown.
   */
  static getAssignmentReports(): AssignmentBatchSummary[] {
    const db = getDatabase();
    const batches = db
      .prepare("SELECT * FROM assignment_batches ORDER BY created_at DESC LIMIT 100")
      .all() as any[];

    const campaignRows = db.prepare("SELECT id, name FROM campaigns").all() as { id: string; name: string }[];
    const campaignMap = new Map<string, string>(campaignRows.map((c) => [c.id, c.name]));

    const defaultStagesStmt = db.prepare(
      "SELECT * FROM disposition_categories WHERE is_funnel_stage = 1 ORDER BY display_order ASC"
    );
    const campaignStagesStmt = db.prepare(`
      SELECT dc.*
      FROM campaign_funnel_stages cfs
      JOIN disposition_categories dc ON cfs.stage_id = dc.id
      WHERE cfs.campaign_id = ?
      ORDER BY cfs.display_order ASC, dc.display_order ASC
    `);
    const stagesCache = new Map<string, any[]>();
    const getFunnelStagesForCampaign = (campaignId: string | null): any[] => {
      const cacheKey = campaignId || "__default__";
      const cached = stagesCache.get(cacheKey);
      if (cached) return cached;

      let stages: any[] = [];
      if (campaignId) {
        stages = campaignStagesStmt.all(campaignId) as any[];
      }
      if (stages.length === 0) {
        stages = defaultStagesStmt.all() as any[];
      }
      stagesCache.set(cacheKey, stages);
      return stages;
    };

    const memberStmt = db.prepare(`
      SELECT
        abm.assigned_to as user_id,
        COALESCE(u.name, 'Unknown') as user_name,
        u.avatar_color as avatar_color,
        abm.lead_id,
        abm.source,
        abm.handed_off_at,
        abm.handoff_status,
        abm.handoff_disposition_id,
        abm.handoff_attempt_count,
        l.assigned_to as current_assigned_to,
        l.status as lead_status,
        l.attempt_count as lead_attempt_count,
        d.category as disp_category
      FROM assignment_batch_members abm
      JOIN leads l ON abm.lead_id = l.id
      LEFT JOIN users u ON abm.assigned_to = u.id
      LEFT JOIN dispositions d ON COALESCE(abm.handoff_disposition_id, l.disposition_id) = d.id
      WHERE abm.batch_id = ?
    `);

    return batches.map((b) => {
      const filterObj: FilterParams = this.safeParseJson(b.filter_params) as FilterParams;
      const effectiveCampaignId: string | null = b.campaign_id || filterObj.campaign_id?.[0] || null;
      const campaignName = effectiveCampaignId ? campaignMap.get(effectiveCampaignId) || null : null;
      const funnelStages = getFunnelStagesForCampaign(effectiveCampaignId);

      const poolFilter: FilterParams = { ...filterObj, assigned_to: ["unassigned"] };
      const { whereClause, queryParams } = LeadsService.buildWhereClause(poolFilter);
      const remRow = db.prepare(`
        SELECT COUNT(*) as cnt
        FROM leads
        LEFT JOIN users ON leads.assigned_to = users.id
        LEFT JOIN campaigns ON leads.campaign_id = campaigns.id
        LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
        ${whereClause}
        AND (leads.cooldown_until IS NULL OR datetime(leads.cooldown_until) <= datetime('now'))
      `).get(queryParams) as { cnt: number };

      const memberRows = memberStmt.all(b.id) as any[];
      let hasOther = false;

      type CallerAccumulator = {
        user_id: string;
        user_name: string;
        avatar_color?: string;
        seenLeads: Set<number>;
        initial_count: number;
        claimed_count: number;
        reassigned_out_count: number;
        dialled_count: number;
        pending_new_count: number;
        followup_count: number;
        positive_count: number;
        admitted_count: number;
        stage_counts: Record<string, number>;
      };

      const callerAccMap = new Map<string, CallerAccumulator>();

      for (const row of memberRows) {
        const userId = String(row.user_id);
        let acc = callerAccMap.get(userId);
        if (!acc) {
          acc = {
            user_id: userId,
            user_name: String(row.user_name || "Unknown"),
            avatar_color: row.avatar_color || undefined,
            seenLeads: new Set<number>(),
            initial_count: 0,
            claimed_count: 0,
            reassigned_out_count: 0,
            dialled_count: 0,
            pending_new_count: 0,
            followup_count: 0,
            positive_count: 0,
            admitted_count: 0,
            stage_counts: {},
          };
          callerAccMap.set(userId, acc);
        }

        const leadId = Number(row.lead_id);
        if (acc.seenLeads.has(leadId)) continue;
        acc.seenLeads.add(leadId);

        if (row.source === "initial") acc.initial_count++;
        else if (row.source === "claimed") acc.claimed_count++;

        if (row.handed_off_at !== null || (row.current_assigned_to || "") !== userId) {
          acc.reassigned_out_count++;
        }

        const effStatus = String(row.handoff_status ?? row.lead_status ?? "New");
        const effDispCat = row.disp_category ? String(row.disp_category) : null;
        const effAttempts = Number(row.handoff_attempt_count ?? row.lead_attempt_count ?? 0);

        if (effStatus !== "New" || effAttempts > 0) {
          acc.dialled_count++;
        }

        if (effStatus === "New") {
          acc.pending_new_count++;
          continue;
        }

        const matchedStage = funnelStages.find(
          (st) =>
            (effDispCat && st.id === effDispCat) ||
            (st.target_status && st.target_status === effStatus) ||
            (st.label && st.label === effStatus)
        );

        if (matchedStage) {
          const stageKey = String(matchedStage.id);
          acc.stage_counts[stageKey] = (acc.stage_counts[stageKey] || 0) + 1;
          if (matchedStage.is_won === 1 || matchedStage.behavior === "positive") {
            acc.positive_count++;
          }
          if (
            matchedStage.is_won === 1 ||
            effStatus === "Admitted" ||
            matchedStage.target_status === "Admitted" ||
            matchedStage.label === "Admitted"
          ) {
            acc.admitted_count++;
          }
          if (
            effStatus === "Follow-up" ||
            matchedStage.target_status === "Follow-up" ||
            matchedStage.label === "Follow-up"
          ) {
            acc.followup_count++;
          }
        } else {
          acc.stage_counts["__other__"] = (acc.stage_counts["__other__"] || 0) + 1;
          hasOther = true;
          if (effStatus === "Follow-up") acc.followup_count++;
          if (effStatus === "Interested" || effStatus === "Admitted") acc.positive_count++;
          if (effStatus === "Admitted") acc.admitted_count++;
        }
      }

      const stage_columns: AssignmentReportStageColumn[] = funnelStages.map((st) => ({
        key: String(st.id),
        label: String(st.label),
        color: st.color || undefined,
        is_positive: st.is_won === 1 || st.behavior === "positive",
      }));
      if (hasOther) {
        stage_columns.push({
          key: "__other__",
          label: "Other / Legacy",
          color: "slate",
          is_positive: false,
        });
      }

      const callers: AssignmentBatchCallerStat[] = Array.from(callerAccMap.values())
        .map((acc) => {
          const assigned = acc.seenLeads.size;
          const positive = acc.positive_count;
          return {
            user_id: acc.user_id,
            user_name: acc.user_name,
            avatar_color: acc.avatar_color,
            assigned_count: assigned,
            initial_count: acc.initial_count,
            claimed_count: acc.claimed_count,
            reassigned_out_count: acc.reassigned_out_count,
            dialled_count: acc.dialled_count,
            pending_new_count: acc.pending_new_count,
            followup_count: acc.followup_count,
            positive_count: positive,
            admitted_count: acc.admitted_count,
            conversion_rate: assigned > 0 ? Math.round((positive / assigned) * 1000) / 10 : 0,
            stage_counts: acc.stage_counts,
          };
        })
        .sort((a, b) => b.assigned_count - a.assigned_count);

      const totalAssigned = callers.reduce((acc, c) => acc + c.assigned_count, 0);
      const initialAssigned = callers.reduce((acc, c) => acc + c.initial_count, 0);
      const claimedAssigned = callers.reduce((acc, c) => acc + c.claimed_count, 0);

      return {
        id: b.id,
        name: b.name,
        filter_params: filterObj,
        filter_summary: b.filter_summary || this.buildFilterSummary(filterObj),
        mode: b.mode || "auto",
        campaign_id: effectiveCampaignId,
        campaign_name: campaignName,
        created_by: b.created_by,
        created_by_name: b.created_by_name,
        created_at: b.created_at,
        total_assigned: totalAssigned,
        initial_assigned: initialAssigned,
        claimed_assigned: claimedAssigned,
        remaining_unassigned_in_filter: Number(remRow?.cnt || 0),
        stage_columns,
        callers,
      };
    });
  }

  /**
   * Retrieves all assignment routing rules.
   */
  static getAssignmentRules(): AssignmentRule[] {
    const db = getDatabase();
    return db.prepare(`
      SELECT assignment_rules.*, users.name as assigned_user_name
      FROM assignment_rules
      LEFT JOIN users ON assignment_rules.assigned_to = users.id
      ORDER BY priority ASC, created_at ASC
    `).all() as AssignmentRule[];
  }

  /**
   * Executes automated lead distribution:
   * First applies active rules (e.g. stream/city matching), then round-robins remaining unassigned leads.
   */
  static autoDistributeLeads(maxCount: number = 250): {
    totalAssigned: number;
    ruleAssigned: number;
    roundRobinAssigned: number;
    counselorBreakdown: Record<string, number>;
  } {
    const db = getDatabase();
    const rules = db.prepare("SELECT * FROM assignment_rules WHERE is_active = 1 ORDER BY priority ASC").all() as any[];
    const counselors = db.prepare("SELECT id, name FROM users WHERE status = 'active'").all() as { id: string; name: string }[];
    if (counselors.length === 0) throw new Error("No counselors available for auto-distribution");

    const unassignedRows = db.prepare(`
      SELECT id, lead_code, raw_attributes 
      FROM leads 
      WHERE assigned_to IS NULL 
      ORDER BY id ASC 
      LIMIT ?
    `).all(maxCount) as { id: number; lead_code: string; raw_attributes: string }[];

    if (unassignedRows.length === 0) {
      return { totalAssigned: 0, ruleAssigned: 0, roundRobinAssigned: 0, counselorBreakdown: {} };
    }

    const counselorBreakdown: Record<string, number> = {};
    const counselorMap = new Map<string, string>(counselors.map((c) => [c.id, c.name]));
    let ruleAssigned = 0;
    let roundRobinAssigned = 0;

    const assignStmt = db.prepare(`
      UPDATE leads 
      SET assigned_to = @userId, assigned_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP 
      WHERE id = @id
    `);

    const insertDistAct = db.prepare(`
      INSERT INTO lead_activities (lead_id, activity_type, title, description, old_value, new_value, metadata, performed_by_name)
      VALUES (@lead_id, 'assigned', @title, @description, 'Unassigned', @new_value, @metadata, 'System')
    `);

    const autoTx = db.transaction(() => {
      let rrIndex = 0;
      for (const lead of unassignedRows) {
        const attrs = this.safeParseJson(lead.raw_attributes);
        let assignedToUserId: string | null = null;

        // Try rule matching
        for (const rule of rules) {
          const attrVal = attrs[rule.criteria_field];
          if (attrVal && String(attrVal).toLowerCase() === String(rule.criteria_value).toLowerCase()) {
            assignedToUserId = rule.assigned_to;
            ruleAssigned++;
            break;
          }
        }

        // Fallback to round-robin
        if (!assignedToUserId) {
          assignedToUserId = counselors[rrIndex % counselors.length].id;
          rrIndex++;
          roundRobinAssigned++;
        }

        const counselorName = counselorMap.get(assignedToUserId) || "Counselor";
        assignStmt.run({ userId: assignedToUserId, id: lead.id });
        insertDistAct.run({
          lead_id: lead.id,
          title: `Auto-Assigned to: ${counselorName}`,
          description: `Allocated via automated distribution engine`,
          new_value: counselorName,
          metadata: JSON.stringify({ assigned_to: assignedToUserId }),
        });
        counselorBreakdown[assignedToUserId] = (counselorBreakdown[assignedToUserId] || 0) + 1;
      }

      LeadsService.logActivity(
        "AUTO_DISTRIBUTE",
        `Auto-distributed ${unassignedRows.length} leads (${ruleAssigned} via rules, ${roundRobinAssigned} via round-robin)`,
        unassignedRows.length,
        JSON.stringify(counselorBreakdown),
        "system"
      );
    });

    autoTx();
    LeadsService.invalidateCache();

    return {
      totalAssigned: unassignedRows.length,
      ruleAssigned,
      roundRobinAssigned,
      counselorBreakdown,
    };
  }
}
