import { NextRequest, NextResponse } from "next/server";
import { LeadsService } from "@/lib/services/leadsService";
import { AuthService } from "@/lib/services/authService";
import { CallSyncService } from "@/lib/services/callSyncService";
import { getDefaultCountryCode } from "@/lib/db/database";
import { maskPhoneNumber, cleanPhoneDigits } from "@/lib/utils/phoneMasker";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const leadId = Number(id);
    if (!leadId || isNaN(leadId)) {
      return NextResponse.json({ error: "Invalid lead ID" }, { status: 400 });
    }

    const sessionId = request.cookies.get("dreamdesk_session")?.value;
    const session = sessionId ? AuthService.getSession(sessionId) : null;
    const currentUser = session?.user;

    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const contact = LeadsService.getRawLeadContact(leadId);
    if (!contact) {
      return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    }

    // Role-based permission check: Counselors can only call leads assigned to them unless permitted
    if (
      !session.permissions.canViewAllLeads &&
      contact.assigned_to &&
      contact.assigned_to !== currentUser.id
    ) {
      return NextResponse.json(
        { error: "Access denied: Lead is assigned to another counselor" },
        { status: 403 }
      );
    }

    let contactId = "";
    try {
      const body = await request.json();
      contactId = body?.contactId ? String(body.contactId) : "";
    } catch {
      // empty body is valid for primary dial
    }

    const altContact = contactId
      ? contact.alternate_contacts.find((c) => c.id === contactId)
      : null;

    const targetPhone = altContact ? altContact.phone : contact.phone;
    const targetLabel = altContact ? altContact.label : (contact.phone_label || "Primary");

    if (!targetPhone || !targetPhone.trim()) {
      return NextResponse.json(
        { error: "No phone number available for this student lead" },
        { status: 400 }
      );
    }

    const rawDigits = cleanPhoneDigits(targetPhone);
    const maskedPhone = maskPhoneNumber(targetPhone);

    // Format dial URI using configured default country code
    const defaultCc = getDefaultCountryCode();
    let dialNumber = rawDigits;
    if (targetPhone.trim().startsWith("+")) {
      dialNumber = `+${rawDigits}`;
    } else if (rawDigits.length === 10) {
      const ccDigits = defaultCc.replace(/[^0-9]/g, "") || "91";
      dialNumber = `+${ccDigits}${rawDigits}`;
    }

    // Only log call_attempt when Linkmy CallSync is NOT enabled (to avoid duplicate entries)
    const csCfg = CallSyncService.getRawSettings();
    if (!csCfg.is_enabled || !csCfg.company_key) {
      LeadsService.logLeadActivity({
        lead_id: leadId,
        activity_type: "call_attempt",
        title: `Outbound Call Initiated (${targetLabel})`,
        description: `Dialer intent activated on ${targetLabel} number by ${currentUser.name} (${currentUser.role})`,
        new_value: maskedPhone,
        performed_by_name: currentUser.name || "Counselor",
      });
    }

    return NextResponse.json({
      success: true,
      dialUri: `tel:${dialNumber}`,
      maskedPhone,
    });
  } catch (error: any) {
    console.error("Failed to generate call intent:", error);
    return NextResponse.json(
      { error: error?.message || "Failed to trigger call dialer" },
      { status: 500 }
    );
  }
}
