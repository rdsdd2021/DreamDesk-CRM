import { NextRequest, NextResponse } from "next/server";
import { TasksService } from "@/lib/services/tasksService";
import { AuthService } from "@/lib/services/authService";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const { session, errorResponse } = AuthService.requireAuth(request);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    const requestedUserId = request.nextUrl.searchParams.get("user_id") || undefined;
    const userId =
      requestedUserId && session.permissions.canViewAllLeads
        ? requestedUserId
        : session.user.id;

    const limit = parseInt(request.nextUrl.searchParams.get("limit") || "30", 10);
    const data = TasksService.getNotifications(userId, limit);

    return NextResponse.json(data);
  } catch (error: any) {
    console.error("Failed to fetch notifications:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to fetch notifications" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { session, errorResponse } = AuthService.requireAuth(request);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    const body = await request.json().catch(() => ({}));
    const targetUserId =
      body.user_id && session.permissions.canViewAllLeads
        ? String(body.user_id)
        : session.user.id;

    if (body.mark_all) {
      TasksService.markAllNotificationsRead(targetUserId);
      return NextResponse.json({ success: true, message: "All notifications marked as read" });
    }

    if (body.id) {
      TasksService.markNotificationRead(Number(body.id), targetUserId);
      return NextResponse.json({ success: true, message: "Notification marked as read" });
    }

    return NextResponse.json({ error: "Invalid request payload" }, { status: 400 });
  } catch (error: any) {
    console.error("Failed to update notifications:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to update notifications" },
      { status: 500 }
    );
  }
}
