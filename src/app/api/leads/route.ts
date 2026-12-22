import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { SyncService } from "@/lib/services/syncService";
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
    const rawCallVolume = searchParams.get("call_volume") || searchParams.get("facet_call_volume");
    const call_volume = rawCallVolume ? rawCallVolume.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
    const reassigned_only = searchParams.get("reassigned_only") === "1" || searchParams.get("reassigned_only") === "true";

    let call_rules: FilterParams["call_rules"] = undefined;
    const rawCallRules = searchParams.get("call_rules");
    if (rawCallRules) {
      try {
        const parsed = JSON.parse(rawCallRules);
        const validMetrics = new Set(["total_calls", "dialled", "connected", "unanswered", "talk_minutes"]);
        const validOps = new Set(["gte", "lte", "eq", "gt", "lt"]);
        if (Array.isArray(parsed)) {
          const cleaned = parsed.filter(
            (r) =>
              r &&
              typeof r === "object" &&
              validMetrics.has(r.metric) &&
              validOps.has(r.op) &&
              Number.isFinite(Number(r.value))
          ).map((r, i) => ({
            id: String(r.id || `cr_${i}`),
            metric: r.metric,
            op: r.op,
            value: Number(r.value),
          }));
          if (cleaned.length > 0) call_rules = cleaned;
        }
      } catch {
        // ignore malformed call_rules
      }
    }

    let custom_recency: FilterParams["custom_recency"] = undefined;
    const rawCustomRecency = searchParams.get("custom_recency");
    if (rawCustomRecency) {
      try {
        const parsed = JSON.parse(rawCustomRecency);
        const validModes = new Set([
          "called_within_days",
          "uncalled_for_days",
          "called_between",
          "uncalled_between",
        ]);
        if (parsed && typeof parsed === "object" && validModes.has(parsed.mode)) {
          custom_recency = {
            mode: parsed.mode,
            days: Number.isFinite(Number(parsed.days)) ? Math.max(1, Math.round(Number(parsed.days))) : undefined,
            from: typeof parsed.from === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.from) ? parsed.from : undefined,
            to: typeof parsed.to === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.to) ? parsed.to : undefined,
          };
        }
      } catch {
        // ignore malformed custom_recency
      }
    }

    const filterParams: FilterParams = {
      page,
      limit,
      search,
      status,
      assigned_to: finalAssignedTo,
      campaign_id: campaign_id || filterParamsCampaigns,
      disposition_id: disposition_id || filterParamsDisps,
      calling_recency: calling_recency && calling_recency !== "all" ? calling_recency : undefined,
      call_volume,
      custom_recency,
      call_rules,
      reassigned_only: reassigned_only || undefined,
      facets: Object.keys(facets).length > 0 ? facets : undefined,
      date_from,
      date_to,
      sort_by: sortBy,
      sort_order: sortOrder,
    };

    if (searchParams.get("facets_only") === "1") {
      const result = LeadsService.getFacetsAndSummary(filterParams, userScope);
      return NextResponse.json(result);
    }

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
    const source = body?.source === "manual" ? "manual" : "api";
    if (source === "manual" && session.user.role !== "admin") {
      return NextResponse.json({ error: "Only admins can manually add leads" }, { status: 403 });
    }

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
        source,
      },
      session.user
    );

    try {
      SyncService.publish("lead_updated", "created", {
        entityId: lead?.id,
        userId: session.user.id,
      });
    } catch {}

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
