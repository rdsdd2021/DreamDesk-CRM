import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { SyncService } from "@/lib/services/syncService";
import { getDatabase, withDbRetry } from "@/lib/db/database";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const { id } = await params;
    const db = getDatabase();
    const rows = db
      .prepare(
        "SELECT stage_id FROM campaign_funnel_stages WHERE campaign_id = ? ORDER BY display_order ASC"
      )
      .all(id) as { stage_id: string }[];

    return NextResponse.json({
      stage_ids: rows.map((r) => r.stage_id),
    });
  } catch (error: any) {
    console.error("Failed to fetch campaign funnel stages:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to fetch campaign funnel stages" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  if (session.user.role !== "admin" && session.user.role !== "team_lead") {
    return NextResponse.json(
      { error: "Access denied. Team Lead or Admin role required." },
      { status: 403 }
    );
  }

  try {
    const { id } = await params;
    const body = (await request.json()) as { stage_ids?: unknown };

    if (!Array.isArray(body.stage_ids)) {
      return NextResponse.json(
        { error: "stage_ids must be an array of strings." },
        { status: 400 }
      );
    }

    const seen = new Set<string>();
    const cleanedStageIds: string[] = [];
    for (const raw of body.stage_ids) {
      if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (trimmed && !seen.has(trimmed)) {
          seen.add(trimmed);
          cleanedStageIds.push(trimmed);
        }
      }
    }

    const db = getDatabase();
    withDbRetry(() => {
      const tx = db.transaction(() => {
        db.prepare("DELETE FROM campaign_funnel_stages WHERE campaign_id = ?").run(id);
        const insert = db.prepare(
          "INSERT INTO campaign_funnel_stages (campaign_id, stage_id, display_order) VALUES (?, ?, ?)"
        );
        cleanedStageIds.forEach((stageId, index) => {
          insert.run(id, stageId, index);
        });
      });
      tx();
    });

    try {
      SyncService.publish("campaign_updated", "funnel_stages_updated", {
        entityId: id,
        userId: session.user.id,
        data: { stage_ids: cleanedStageIds },
      });
    } catch {}

    return NextResponse.json({
      success: true,
      stage_ids: cleanedStageIds,
    });
  } catch (error: any) {
    console.error("Failed to update campaign funnel stages:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update campaign funnel stages" },
      { status: 500 }
    );
  }
}
