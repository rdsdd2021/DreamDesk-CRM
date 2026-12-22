import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/db/database";
import { AuthService } from "@/lib/services/authService";
import { SyncService } from "@/lib/services/syncService";
import { DispositionCategory, DispositionCategoryBehavior } from "@/types/crm";

export const dynamic = "force-dynamic";

const VALID_BEHAVIORS: DispositionCategoryBehavior[] = ["positive", "neutral", "unreachable", "negative"];

function slugifyId(label: string): string {
  return (
    "stage_" +
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 32) +
    "_" +
    Math.random().toString(36).slice(2, 6)
  );
}

export async function GET(request: NextRequest) {
  const { errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const db = getDatabase();
    const categories = db
      .prepare(`
        SELECT
          dc.*,
          (SELECT COUNT(*) FROM dispositions d WHERE d.category = dc.id AND d.is_active = 1) as recipe_count,
          (SELECT COUNT(*) FROM leads l JOIN dispositions d ON l.disposition_id = d.id WHERE d.category = dc.id) as lead_count
        FROM disposition_categories dc
        ORDER BY dc.display_order ASC, dc.created_at ASC
      `)
      .all() as DispositionCategory[];

    const leadTotals = db
      .prepare(`
        SELECT
          COUNT(*) as total_leads,
          SUM(CASE WHEN disposition_id IS NULL THEN 1 ELSE 0 END) as unlogged_leads
        FROM leads
      `)
      .get() as { total_leads: number; unlogged_leads: number };

    return NextResponse.json({
      categories,
      totalLeads: leadTotals?.total_leads || 0,
      unloggedLeads: leadTotals?.unlogged_leads || 0,
    });
  } catch (error: any) {
    console.error("Failed to load disposition categories:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to load disposition categories" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request, "canManageDispositions");
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const body = await request.json();
    const label = String(body.label || "").trim();
    if (!label) {
      return NextResponse.json({ error: "Stage label is required" }, { status: 400 });
    }

    const behavior: DispositionCategoryBehavior = VALID_BEHAVIORS.includes(body.behavior)
      ? body.behavior
      : "neutral";
    const id = body.id ? String(body.id).trim() : slugifyId(label);
    const subtitle = String(body.subtitle || "").trim();
    const color = String(body.color || "emerald").trim();
    const icon = String(body.icon || "flame").trim();
    const isFunnelStage = body.is_funnel_stage === 0 || body.is_funnel_stage === false ? 0 : 1;
    const targetStatus = body.target_status ? String(body.target_status).trim() : null;
    const department = String(body.department || "general").trim() || "general";

    const db = getDatabase();
    const maxOrder = db
      .prepare("SELECT COALESCE(MAX(display_order), 0) as max_ord FROM disposition_categories")
      .get() as { max_ord: number };

    db.prepare(`
      INSERT INTO disposition_categories (id, label, subtitle, behavior, color, icon, display_order, is_funnel_stage, target_status, department)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, label, subtitle, behavior, color, icon, maxOrder.max_ord + 1, isFunnelStage, targetStatus, department);

    const created = db
      .prepare("SELECT * FROM disposition_categories WHERE id = ?")
      .get(id) as DispositionCategory;

    try {
      SyncService.publish("disposition_updated", "category_created", {
        entityId: created.id,
        userId: session.user.id,
        data: { label: created.label },
      });
    } catch {}

    return NextResponse.json(created, { status: 201 });
  } catch (error: any) {
    console.error("Failed to create disposition category:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to create disposition category" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request, "canManageDispositions");
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const body = await request.json();
    const db = getDatabase();

    // Bulk reorder: { order: string[] }
    if (Array.isArray(body.order)) {
      const updateOrder = db.prepare(
        "UPDATE disposition_categories SET display_order = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
      );
      const tx = db.transaction((ids: string[]) => {
        ids.forEach((catId, idx) => {
          updateOrder.run(idx + 1, catId);
        });
      });
      tx(body.order);
      try {
        SyncService.publish("disposition_updated", "categories_reordered", {
          userId: session.user.id,
          data: { order: body.order },
        });
      } catch {}
      return NextResponse.json({ success: true });
    }

    const id = String(body.id || "").trim();
    if (!id) {
      return NextResponse.json({ error: "Stage ID is required" }, { status: 400 });
    }

    const existing = db
      .prepare("SELECT * FROM disposition_categories WHERE id = ?")
      .get(id) as DispositionCategory | undefined;
    if (!existing) {
      return NextResponse.json({ error: "Stage not found" }, { status: 404 });
    }

    const label = body.label !== undefined ? String(body.label).trim() : existing.label;
    if (!label) {
      return NextResponse.json({ error: "Stage label cannot be empty" }, { status: 400 });
    }

    const subtitle = body.subtitle !== undefined ? String(body.subtitle).trim() : existing.subtitle;
    const behavior = VALID_BEHAVIORS.includes(body.behavior) ? body.behavior : existing.behavior;
    const color = body.color !== undefined ? String(body.color).trim() : existing.color;
    const icon = body.icon !== undefined ? String(body.icon).trim() : existing.icon;
    const isFunnelStage =
      body.is_funnel_stage !== undefined
        ? body.is_funnel_stage === 0 || body.is_funnel_stage === false
          ? 0
          : 1
        : existing.is_funnel_stage;
    const targetStatus =
      body.target_status !== undefined
        ? body.target_status
          ? String(body.target_status).trim()
          : null
        : existing.target_status ?? null;
    const department =
      body.department !== undefined
        ? String(body.department || "general").trim() || "general"
        : existing.department || "general";

    db.prepare(`
      UPDATE disposition_categories
      SET label = ?, subtitle = ?, behavior = ?, color = ?, icon = ?, is_funnel_stage = ?, target_status = ?, department = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(label, subtitle, behavior, color, icon, isFunnelStage, targetStatus, department, id);

    const updated = db
      .prepare("SELECT * FROM disposition_categories WHERE id = ?")
      .get(id) as DispositionCategory;

    try {
      SyncService.publish("disposition_updated", "category_updated", {
        entityId: updated.id,
        userId: session.user.id,
        data: { label: updated.label },
      });
    } catch {}

    return NextResponse.json(updated);
  } catch (error: any) {
    console.error("Failed to update disposition category:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update disposition category" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request, "canManageDispositions");
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const id = request.nextUrl.searchParams.get("id");
    const reassignTo = request.nextUrl.searchParams.get("reassign_to");
    if (!id) {
      return NextResponse.json({ error: "Stage ID is required" }, { status: 400 });
    }

    const db = getDatabase();
    const totalCats = (db.prepare("SELECT COUNT(*) as c FROM disposition_categories").get() as { c: number }).c;
    if (totalCats <= 1) {
      return NextResponse.json({ error: "At least one funnel stage must remain" }, { status: 400 });
    }

    const usedCount = (
      db.prepare("SELECT COUNT(*) as c FROM dispositions WHERE category = ?").get(id) as { c: number }
    ).c;

    if (usedCount > 0) {
      if (!reassignTo || reassignTo === id) {
        return NextResponse.json(
          { error: `This stage has ${usedCount} recipe(s). Move or delete them first.` },
          { status: 400 }
        );
      }
      db.prepare("UPDATE dispositions SET category = ? WHERE category = ?").run(reassignTo, id);
    }

    db.prepare("DELETE FROM disposition_categories WHERE id = ?").run(id);
    try {
      SyncService.publish("disposition_updated", "category_deleted", {
        entityId: id,
        userId: session.user.id,
        data: { reassignTo },
      });
    } catch {}
    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error("Failed to delete disposition category:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to delete disposition category" },
      { status: 500 }
    );
  }
}
