import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { FilterParams } from "@/types/crm";

export async function POST(request: NextRequest) {
  try {
    const { errorResponse } = AuthService.requireAuth(request);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    const body = await request.json();
    const filterParams: FilterParams = body.filter_params || {};
    const limit: number | undefined = body.limit ? Number(body.limit) : undefined;

    const leadIds = LeadsService.getTargetLeadIds(filterParams, limit);
    return NextResponse.json({ leadIds, total: leadIds.length });
  } catch (error: any) {
    console.error("Failed to fetch target lead IDs:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to retrieve target lead IDs" },
      { status: 500 }
    );
  }
}
