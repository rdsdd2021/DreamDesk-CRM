import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { GoogleDriveService } from "@/lib/services/googleDriveService";
import { CallRecordingService } from "@/lib/services/callRecordingService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "dd_gdrive_oauth_state";

export async function GET(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse || !session) {
    return NextResponse.json(
      { error: errorResponse?.error || "Authentication required." },
      { status: errorResponse?.status || 401 }
    );
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  return NextResponse.json({ config: GoogleDriveService.getPublicConfig() });
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse || !session) {
    return NextResponse.json(
      { error: errorResponse?.error || "Authentication required." },
      { status: errorResponse?.status || 401 }
    );
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Only Admins can manage Google Drive storage." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const action = String(body?.action || "save");

    if (action === "retry_uploads") {
      const result = await CallRecordingService.retryPendingDriveUploads(50);
      return NextResponse.json({ ok: true, ...result });
    }

    if (action === "connect") {
      if (
        body.gdrive_client_id !== undefined ||
        body.gdrive_client_secret !== undefined ||
        body.gdrive_root_folder_name !== undefined ||
        body.recording_storage_mode !== undefined ||
        body.recording_retention_days !== undefined
      ) {
        GoogleDriveService.saveConfig(body);
      }

      const origin = request.nextUrl.origin;
      const state = crypto.randomBytes(24).toString("hex");
      const authUrl = GoogleDriveService.buildAuthUrl(origin, state);

      const res = NextResponse.json({ ok: true, authUrl });
      res.cookies.set(STATE_COOKIE, state, {
        httpOnly: true,
        sameSite: "lax",
        secure: origin.startsWith("https://"),
        path: "/",
        maxAge: 600,
      });
      return res;
    }

    const config = GoogleDriveService.saveConfig(body || {});
    return NextResponse.json({ ok: true, config });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || "Google Drive action failed." },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse || !session) {
    return NextResponse.json(
      { error: errorResponse?.error || "Authentication required." },
      { status: errorResponse?.status || 401 }
    );
  }
  if (session.user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const config = GoogleDriveService.disconnect();
  return NextResponse.json({ ok: true, config });
}
