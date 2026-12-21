import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { CallSyncService } from "@/lib/services/callSyncService";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const cfg = CallSyncService.getRawSettings();
    if (!cfg.company_key) {
      // Inbuilt Mobile CallSync mode: reconcile pending dispositions & relink unmatched calls
      CallSyncService.relinkUnmatchedCalls();
      CallSyncService.reconcileAllPendingDispositions();
      return NextResponse.json({
        success: true,
        mode: "inbuilt_mobile",
        synced: 0,
        matched: 0,
        unmatched: 0,
        reconciled: true,
      });
    }

    const onlyUserId =
      session.user.role === "telecaller"
        ? session.user.id
        : body?.onlyUserId
        ? String(body.onlyUserId)
        : undefined;

    const result = await CallSyncService.syncNow({
      from: body?.from ? String(body.from) : undefined,
      to: body?.to ? String(body.to) : undefined,
      onlyUserId,
    });
    return NextResponse.json({ success: true, ...result });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || "CallSync failed" }, { status: 400 });
  }
}
