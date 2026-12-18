import { getDatabase } from "@/lib/db/database";
import {
  Disposition,
  Campaign,
  SubDisposition,
} from "@/types/crm";
import { LeadsService } from "@/lib/services/leadsService";

export class CampaignDispositionService {
  /**
   * Retrieves dispositions, optionally filtered by campaign.
   */
  static getDispositions(campaignId?: string): Disposition[] {
    const db = getDatabase();
    let rows: any[] = [];
    const baseSelect = `
      SELECT d.*,
             dc.label AS category_label,
             dc.behavior AS category_behavior,
             dc.color AS category_color,
             dc.display_order AS category_order
      FROM dispositions d
      LEFT JOIN disposition_categories dc ON d.category = dc.id
    `;
    const orderSql = `ORDER BY COALESCE(dc.display_order, 999) ASC, d.display_order ASC, d.score DESC`;

    if (campaignId) {
      rows = db
        .prepare(
          `${baseSelect}
           INNER JOIN campaign_dispositions cd ON d.id = cd.disposition_id
           WHERE cd.campaign_id = ? AND d.is_active = 1
           ${orderSql}`
        )
        .all(campaignId) as any[];

      // If no campaign-specific dispositions found, fallback to all active
      if (rows.length === 0) {
        rows = db
          .prepare(`${baseSelect} WHERE d.is_active = 1 ${orderSql}`)
          .all() as any[];
      }
    } else {
      rows = db
        .prepare(`${baseSelect} ${orderSql}`)
        .all() as any[];
    }

    // Fetch linked campaign IDs
    const links = db
      .prepare(`SELECT campaign_id, disposition_id FROM campaign_dispositions`)
      .all() as { campaign_id: string; disposition_id: string }[];

    const linkMap: Record<string, string[]> = {};
    for (const l of links) {
      if (!linkMap[l.disposition_id]) linkMap[l.disposition_id] = [];
      linkMap[l.disposition_id].push(l.campaign_id);
    }

    // Fetch active sub-dispositions
    const subDisps = db
      .prepare(`SELECT * FROM sub_dispositions WHERE is_active = 1 ORDER BY display_order ASC`)
      .all() as any[];

    const subDispMap: Record<string, SubDisposition[]> = {};
    for (const s of subDisps) {
      if (!subDispMap[s.disposition_id]) subDispMap[s.disposition_id] = [];
      subDispMap[s.disposition_id].push(s);
    }

    return rows.map((r) => ({
      ...r,
      linked_campaign_ids: linkMap[r.id] || [],
      sub_dispositions: subDispMap[r.id] || [],
    }));
  }

  /**
   * Creates a sub-disposition under a parent disposition.
   */
  static createSubDisposition(data: {
    disposition_id: string;
    name: string;
    code?: string;
    score?: number;
  }): SubDisposition {
    const db = getDatabase();
    const cleanCode = (data.code || data.name).trim().toUpperCase().replace(/[^A-Z0-9]/g, "_");
    const id = `sub_${cleanCode.toLowerCase()}_${Date.now()}`;
    const score = Number(data.score ?? 0);
    const maxOrderRow = db.prepare("SELECT MAX(display_order) as m FROM sub_dispositions WHERE disposition_id = ?").get(data.disposition_id) as any;
    const display_order = (maxOrderRow?.m || 0) + 1;

    db.prepare(`
      INSERT INTO sub_dispositions (id, disposition_id, name, code, score, display_order)
      VALUES (@id, @disposition_id, @name, @code, @score, @display_order)
    `).run({
      id,
      disposition_id: data.disposition_id,
      name: data.name.trim(),
      code: cleanCode,
      score,
      display_order,
    });

    return {
      id,
      disposition_id: data.disposition_id,
      name: data.name.trim(),
      code: cleanCode,
      score,
      display_order,
      is_active: 1,
    };
  }

  /**
   * Deletes a sub-disposition.
   */
  static deleteSubDisposition(id: string): void {
    const db = getDatabase();
    db.prepare("DELETE FROM sub_dispositions WHERE id = ?").run(id);
    db.prepare("UPDATE leads SET sub_disposition_id = NULL WHERE sub_disposition_id = ?").run(id);
  }

  /**
   * Creates a new customizable disposition and optionally links it to campaigns.
   */
  static createDisposition(data: {
    name: string;
    code?: string;
    category: 'positive' | 'neutral' | 'negative' | 'unreachable';
    color: string;
    score?: number;
    requires_callback?: number | boolean;
    is_active?: number | boolean;
    linked_campaign_ids?: string[];
  }): Disposition {
    const db = getDatabase();
    const cleanCode = (data.code || data.name).trim().toUpperCase().replace(/[^A-Z0-9]/g, "_");
    const id = `disp_${cleanCode.toLowerCase()}_${Date.now()}`;
    const score = Number(data.score ?? 0);
    const requires_callback = data.requires_callback ? 1 : 0;
    const is_active = data.is_active !== undefined ? (data.is_active ? 1 : 0) : 1;

    const maxOrderRow = db.prepare("SELECT MAX(display_order) as m FROM dispositions").get() as any;
    const display_order = (maxOrderRow?.m || 0) + 1;

    const insertDisp = db.prepare(`
      INSERT INTO dispositions (id, name, code, category, color, score, requires_callback, is_active, display_order)
      VALUES (@id, @name, @code, @category, @color, @score, @requires_callback, @is_active, @display_order)
    `);

    const insertLink = db.prepare(`
      INSERT OR IGNORE INTO campaign_dispositions (campaign_id, disposition_id)
      VALUES (?, ?)
    `);

    const tx = db.transaction(() => {
      insertDisp.run({
        id,
        name: data.name.trim(),
        code: cleanCode,
        category: data.category,
        color: data.color || "#3b82f6",
        score,
        requires_callback,
        is_active,
        display_order,
      });

      if (data.linked_campaign_ids && data.linked_campaign_ids.length > 0) {
        for (const campId of data.linked_campaign_ids) {
          insertLink.run(campId, id);
        }
      }
    });

    tx();

    return {
      id,
      name: data.name.trim(),
      code: cleanCode,
      category: data.category,
      color: data.color || "#3b82f6",
      score,
      requires_callback,
      is_active,
      display_order,
      linked_campaign_ids: data.linked_campaign_ids || [],
    };
  }

  /**
   * Updates an existing disposition and updates its campaign links.
   */
  static updateDisposition(
    id: string,
    updates: Partial<Disposition> & { linked_campaign_ids?: string[] }
  ): void {
    const db = getDatabase();
    const setClauses: string[] = [];
    const params: Record<string, any> = { id };

    if (updates.name !== undefined) {
      setClauses.push("name = @name");
      params.name = updates.name.trim();
    }
    if (updates.code !== undefined) {
      setClauses.push("code = @code");
      params.code = updates.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "_");
    }
    if (updates.category !== undefined) {
      setClauses.push("category = @category");
      params.category = updates.category;
    }
    if (updates.color !== undefined) {
      setClauses.push("color = @color");
      params.color = updates.color;
    }
    if (updates.score !== undefined) {
      setClauses.push("score = @score");
      params.score = Number(updates.score);
    }
    if (updates.requires_callback !== undefined) {
      setClauses.push("requires_callback = @requires_callback");
      params.requires_callback = updates.requires_callback ? 1 : 0;
    }
    if (updates.is_active !== undefined) {
      setClauses.push("is_active = @is_active");
      params.is_active = updates.is_active ? 1 : 0;
    }
    if (updates.display_order !== undefined) {
      setClauses.push("display_order = @display_order");
      params.display_order = Number(updates.display_order);
    }

    const tx = db.transaction(() => {
      if (setClauses.length > 0) {
        db.prepare(`UPDATE dispositions SET ${setClauses.join(", ")} WHERE id = @id`).run(params);
      }

      if (updates.linked_campaign_ids !== undefined) {
        db.prepare("DELETE FROM campaign_dispositions WHERE disposition_id = ?").run(id);
        const insertLink = db.prepare(
          "INSERT OR IGNORE INTO campaign_dispositions (campaign_id, disposition_id) VALUES (?, ?)"
        );
        for (const campId of updates.linked_campaign_ids) {
          insertLink.run(campId, id);
        }
      }
    });

    tx();
  }

  /**
   * Returns live usage counts and linked CallSync auto-disposition rule names for a disposition.
   */
  static getDispositionUsage(id: string): { leadCount: number; linkedRuleNames: string[] } {
    const db = getDatabase();
    const leadRow = db
      .prepare("SELECT COUNT(*) as cnt FROM leads WHERE disposition_id = ?")
      .get(id) as { cnt: number } | undefined;
    const leadCount = Number(leadRow?.cnt || 0);

    const linkedRuleNames: string[] = [];
    try {
      const policyRow = db
        .prepare("SELECT config FROM crm_policies WHERE id = 'callsync_auto_disposition'")
        .get() as { config: string } | undefined;
      if (policyRow?.config) {
        const parsed = JSON.parse(policyRow.config);
        const rules = Array.isArray(parsed?.rules) ? parsed.rules : [];
        for (const r of rules) {
          if (r && r.disposition_id === id) {
            linkedRuleNames.push(String(r.name || r.id || "Unnamed Rule"));
          }
        }
      }
    } catch {}

    return { leadCount, linkedRuleNames };
  }

  /**
   * Deletes a disposition and clears references.
   */
  static deleteDisposition(id: string): void {
    const db = getDatabase();
    const tx = db.transaction(() => {
      db.prepare("DELETE FROM campaign_dispositions WHERE disposition_id = ?").run(id);
      db.prepare("UPDATE leads SET disposition_id = NULL, sub_disposition_id = NULL WHERE disposition_id = ?").run(id);
      db.prepare("DELETE FROM dispositions WHERE id = ?").run(id);

      const policyRow = db
        .prepare("SELECT config FROM crm_policies WHERE id = 'callsync_auto_disposition'")
        .get() as { config: string } | undefined;
      if (policyRow?.config) {
        try {
          const parsed = JSON.parse(policyRow.config);
          if (Array.isArray(parsed?.rules)) {
            let changed = false;
            const nextRules = parsed.rules.map((r: any) => {
              if (r && r.disposition_id === id) {
                changed = true;
                return { ...r, enabled: false, disposition_id: "", sub_disposition_id: null };
              }
              return r;
            });
            if (changed) {
              db.prepare(
                "UPDATE crm_policies SET config = ?, updated_at = CURRENT_TIMESTAMP WHERE id = 'callsync_auto_disposition'"
              ).run(JSON.stringify({ ...parsed, rules: nextRules }));
            }
          }
        } catch {}
      }
    });
    tx();
    LeadsService.invalidateCache(true);
  }

  /**
   * Retrieves all campaigns with live lead counts, conversion counts, and linked disposition IDs.
   */
  static getCampaigns(): Campaign[] {
    const db = getDatabase();
    const campaigns = db.prepare(`SELECT * FROM campaigns ORDER BY created_at DESC`).all() as any[];

    // Compute live stats per campaign from leads table
    const stats = db
      .prepare(
        `SELECT 
          campaign_id,
          COUNT(*) as total_leads,
          SUM(CASE WHEN leads.status = 'Admitted' OR dispositions.category = 'positive' THEN 1 ELSE 0 END) as converted_leads
         FROM leads
         LEFT JOIN dispositions ON leads.disposition_id = dispositions.id
         WHERE campaign_id IS NOT NULL
         GROUP BY campaign_id`
      )
      .all() as { campaign_id: string; total_leads: number; converted_leads: number }[];

    const statsMap = new Map(stats.map((s) => [s.campaign_id, s]));

    // Fetch linked dispositions per campaign
    const links = db
      .prepare(`SELECT campaign_id, disposition_id FROM campaign_dispositions`)
      .all() as { campaign_id: string; disposition_id: string }[];

    const linksMap: Record<string, string[]> = {};
    for (const l of links) {
      if (!linksMap[l.campaign_id]) linksMap[l.campaign_id] = [];
      linksMap[l.campaign_id].push(l.disposition_id);
    }

    return campaigns.map((c) => {
      const st = statsMap.get(c.id);
      return {
        id: c.id,
        name: c.name,
        description: c.description || "",
        channel: c.channel,
        target_audience: c.target_audience || "",
        status: c.status,
        total_leads: st?.total_leads || 0,
        converted_leads: st?.converted_leads || 0,
        linked_disposition_ids: linksMap[c.id] || [],
        created_at: c.created_at,
      };
    });
  }

  /**
   * Creates a new Campaign and associates its initial dispositions.
   */
  static createCampaign(data: {
    name: string;
    channel: string;
    description?: string;
    target_audience?: string;
    status?: 'active' | 'completed' | 'paused';
    linked_disposition_ids?: string[];
  }): Campaign {
    const db = getDatabase();
    const cleanId = `camp_${data.name.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 20)}_${Date.now()}`;
    const status = data.status || "active";

    const insertCamp = db.prepare(`
      INSERT INTO campaigns (id, name, description, channel, target_audience, status)
      VALUES (@id, @name, @description, @channel, @target_audience, @status)
    `);

    const insertLink = db.prepare(`
      INSERT OR IGNORE INTO campaign_dispositions (campaign_id, disposition_id)
      VALUES (?, ?)
    `);

    const tx = db.transaction(() => {
      insertCamp.run({
        id: cleanId,
        name: data.name.trim(),
        description: data.description || "",
        channel: data.channel || "General",
        target_audience: data.target_audience || "",
        status,
      });

      if (data.linked_disposition_ids && data.linked_disposition_ids.length > 0) {
        for (const dispId of data.linked_disposition_ids) {
          insertLink.run(cleanId, dispId);
        }
      } else {
        // Link all standard active dispositions by default
        const allDisps = db.prepare("SELECT id FROM dispositions WHERE is_active = 1").all() as { id: string }[];
        for (const d of allDisps) {
          insertLink.run(cleanId, d.id);
        }
      }
    });

    tx();

    return {
      id: cleanId,
      name: data.name.trim(),
      description: data.description,
      channel: data.channel || "General",
      target_audience: data.target_audience,
      status,
      total_leads: 0,
      converted_leads: 0,
      linked_disposition_ids: data.linked_disposition_ids || [],
      created_at: new Date().toISOString(),
    };
  }

  /**
   * Updates an existing campaign and its linked dispositions.
   */
  static updateCampaign(
    id: string,
    updates: Partial<Campaign> & { linked_disposition_ids?: string[] }
  ): void {
    const db = getDatabase();
    const setClauses: string[] = [];
    const params: Record<string, any> = { id };

    if (updates.name !== undefined) {
      setClauses.push("name = @name");
      params.name = updates.name.trim();
    }
    if (updates.description !== undefined) {
      setClauses.push("description = @description");
      params.description = updates.description;
    }
    if (updates.channel !== undefined) {
      setClauses.push("channel = @channel");
      params.channel = updates.channel;
    }
    if (updates.target_audience !== undefined) {
      setClauses.push("target_audience = @target_audience");
      params.target_audience = updates.target_audience;
    }
    if (updates.status !== undefined) {
      setClauses.push("status = @status");
      params.status = updates.status;
    }

    const tx = db.transaction(() => {
      if (setClauses.length > 0) {
        db.prepare(`UPDATE campaigns SET ${setClauses.join(", ")} WHERE id = @id`).run(params);
      }

      if (updates.linked_disposition_ids !== undefined) {
        db.prepare("DELETE FROM campaign_dispositions WHERE campaign_id = ?").run(id);
        const insertLink = db.prepare(
          "INSERT OR IGNORE INTO campaign_dispositions (campaign_id, disposition_id) VALUES (?, ?)"
        );
        for (const dispId of updates.linked_disposition_ids) {
          insertLink.run(id, dispId);
        }
      }
    });

    tx();
  }

  /**
   * Deletes a campaign.
   */
  static deleteCampaign(id: string): void {
    const db = getDatabase();
    const tx = db.transaction(() => {
      db.prepare("DELETE FROM campaign_dispositions WHERE campaign_id = ?").run(id);
      db.prepare("UPDATE leads SET campaign_id = NULL WHERE campaign_id = ?").run(id);
      db.prepare("DELETE FROM campaigns WHERE id = ?").run(id);
    });
    tx();
  }
}
