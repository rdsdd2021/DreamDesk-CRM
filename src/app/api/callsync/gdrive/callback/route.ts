import { NextRequest, NextResponse } from "next/server";
import { AuthService } from "@/lib/services/authService";
import { GoogleDriveService } from "@/lib/services/googleDriveService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "dd_gdrive_oauth_state";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse || !session || session.user.role !== "admin") {
    return NextResponse.redirect(`${origin}/?callsync_gdrive=error&msg=Admin+login+required`);
  }

  const searchParams = request.nextUrl.searchParams;
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const oauthError = searchParams.get("error");
  const expectedState = request.cookies.get(STATE_COOKIE)?.value;

  const clearCookie = (res: NextResponse) => {
    res.cookies.set(STATE_COOKIE, "", { path: "/", maxAge: 0 });
    return res;
  };

  if (oauthError) {
    return clearCookie(
      NextResponse.redirect(
        `${origin}/?callsync_gdrive=error&msg=${encodeURIComponent(oauthError)}`
      )
    );
  }

  if (!code || !state || !expectedState || state !== expectedState) {
    return clearCookie(
      NextResponse.redirect(
        `${origin}/?callsync_gdrive=error&msg=${encodeURIComponent("Invalid OAuth state. Please try connecting again.")}`
      )
    );
  }

  try {
    const redirectUri = GoogleDriveService.getRedirectUri(origin);
    await GoogleDriveService.exchangeCodeForTokens(code, redirectUri);
    return clearCookie(NextResponse.redirect(`${origin}/?callsync_gdrive=connected`));
  } catch (err: any) {
    return clearCookie(
      NextResponse.redirect(
        `${origin}/?callsync_gdrive=error&msg=${encodeURIComponent(err?.message || "Connection failed")}`
      )
    );
  }
}
