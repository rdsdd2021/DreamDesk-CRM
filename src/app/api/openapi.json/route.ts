import { NextRequest, NextResponse } from "next/server";
import { buildOpenApiSpec } from "@/lib/openapi/spec";

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const spec = buildOpenApiSpec(origin);
  return NextResponse.json(spec, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
