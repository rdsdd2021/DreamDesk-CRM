import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { FilterParams } from "@/types/crm";

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;

    const page = parseInt(searchParams.get("page") || "1", 10);
    const limit = parseInt(searchParams.get("limit") || "50", 10);
    const search = searchParams.get("search") || undefined;
    const sortBy = searchParams.get("sortBy") || "id";
    const sortOrder = (searchParams.get("sortOrder") as "asc" | "desc") || "desc";

    // Parse status array: ?status=New,Contacted
    const statusParam = searchParams.get("status");
    const status = statusParam ? statusParam.split(",").filter(Boolean) : undefined;

    // Parse assigned_to array: ?assigned_to=usr_admin,unassigned
    const assignedParam = searchParams.get("assigned_to");
    const assigned_to = assignedParam ? assignedParam.split(",").filter(Boolean) : undefined;

    // Parse campaign_id array: ?campaign_id=camp_delhi_fair
    const campaignParam = searchParams.get("campaign_id");
    const campaign_id = campaignParam ? campaignParam.split(",").filter(Boolean) : undefined;

    // Parse disposition_id array: ?disposition_id=disp_high_intent
    const dispositionParam = searchParams.get("disposition_id");
    const disposition_id = dispositionParam ? dispositionParam.split(",").filter(Boolean) : undefined;

    // Parse dynamic facets from query params: ?facet_stream=Science&facet_school=DPS
    let filterParamsCampaigns: string[] | undefined = undefined;
    let filterParamsDisps: string[] | undefined = undefined;
    const facets: Record<string, string[]> = {};
    for (const [key, value] of searchParams.entries()) {
      if (key.startsWith("facet_") && value) {
        const fieldName = key.replace("facet_", "");
        if (fieldName === "campaign_id") {
          // If passed as facet_campaign_id, merge with campaign_id
          const vals = value.split(",").filter(Boolean);
          if (vals.length > 0) {
            filterParamsCampaigns = vals;
          }
        } else if (fieldName === "disposition_id") {
          const vals = value.split(",").filter(Boolean);
          if (vals.length > 0) {
            filterParamsDisps = vals;
          }
        } else {
          facets[fieldName] = value.split(",").filter(Boolean);
        }
      }
    }

    // Check user session for Strict Private Leads RBAC enforcement
    const { session, errorResponse } = AuthService.requireAuth(request);
    if (errorResponse) {
      return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
    }

    const currentUser = session.user;
    const userScope = {
      userId: currentUser.id,
      role: currentUser.role,
      canViewAllLeads: session.permissions.canViewAllLeads,
      name: currentUser.name,
    };

    let finalAssignedTo = assigned_to;
    const isGlobalLookup = LeadsService.isGlobalIdentifierSearch(search);
    // If user is counselor or telecaller, enforce strict private leads
    // EXCEPT when searching database-wide by phone number or Lead ID
    if (!userScope.canViewAllLeads && !isGlobalLookup) {
      finalAssignedTo = [userScope.userId];
    } else if (isGlobalLookup && !userScope.canViewAllLeads) {
      finalAssignedTo = undefined;
    }

    const date_from = searchParams.get("date_from") || undefined;
    const date_to = searchParams.get("date_to") || undefined;
    const calling_recency = (searchParams.get("calling_recency") || searchParams.get("facet_calling_recency")) as any;
    const reassigned_only = searchParams.get("reassigned_only") === "1" || searchParams.get("reassigned_only") === "true";

    const filterParams: FilterParams = {
      page,
      limit,
      search,
      status,
      assigned_to: finalAssignedTo,
      campaign_id: campaign_id || filterParamsCampaigns,
      disposition_id: disposition_id || filterParamsDisps,
      calling_recency: calling_recency && calling_recency !== "all" ? calling_recency : undefined,
      reassigned_only: reassigned_only || undefined,
      facets: Object.keys(facets).length > 0 ? facets : undefined,
      date_from,
      date_to,
      sort_by: sortBy,
      sort_order: sortOrder,
    };

    const includeFacets = searchParams.get("include_facets") !== "0";
    const result = LeadsService.getLeads(filterParams, userScope, { includeFacets });
    return NextResponse.json(result);
  } catch (error: any) {
    console.error("Failed to fetch leads:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to fetch leads" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const { session, errorResponse } = AuthService.requireAuth(request);
  if (errorResponse) {
    return NextResponse.json({ error: errorResponse.error }, { status: errorResponse.status });
  }

  try {
    const body = await request.json();
    if (!body?.name || !body?.phone) {
      return NextResponse.json({ error: "Fields 'name' and 'phone' are required" }, { status: 400 });
    }

    const lead = LeadsService.createSingleLead(
      {
        name: body.name,
        phone: body.phone,
        email: body.email,
        whatsapp_phone: body.whatsapp_phone,
        campaign_id: body.campaign_id,
        assigned_to: body.assigned_to,
        status: body.status,
        tags: body.tags,
        attributes: body.attributes,
        alternate_contacts: body.alternate_contacts,
        allow_duplicate: Boolean(body.allow_duplicate),
      },
      session.user
    );

    return NextResponse.json({ success: true, lead }, { status: 201 });
  } catch (err: any) {
    const status = err?.status === 409 ? 409 : 400;
    return NextResponse.json(
      {
        error: err?.message || "Failed to create lead",
        ...(err?.existingLead ? { existing_lead: err.existingLead } : {}),
      },
      { status }
    );
  }
}
