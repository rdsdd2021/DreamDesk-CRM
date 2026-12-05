import { NextRequest, NextResponse } from "next/server";
import { buildOpenApiSpec } from "@/lib/openapi/spec";

export async function GET(request: NextRequest) {
  const forwardedHost = request.headers.get("x-forwarded-host") || request.headers.get("host") || "";
  const isInternalHost =
    !forwardedHost ||
    forwardedHost.startsWith("localhost") ||
    forwardedHost.startsWith("127.0.0.1") ||
    forwardedHost.startsWith("0.0.0.0");

  const forwardedProto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    (!isInternalHost ? "https" : request.nextUrl.protocol.replace(":", ""));

  // Behind reverse proxies that don't forward Host, fall back to "/" so Scalar uses window.location.origin
  const isProxied = Boolean(request.headers.get("x-forwarded-for") || request.headers.get("cf-ray"));
  const origin =
    isInternalHost && isProxied
      ? "/"
      : forwardedHost
      ? `${forwardedProto}://${forwardedHost}`
      : "/";

  const spec = buildOpenApiSpec(origin);
  return NextResponse.json(spec, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
