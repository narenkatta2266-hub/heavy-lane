import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { can } from "@/lib/policy";
import { writeAudit } from "@/lib/audit";
import { ipsForPatient } from "@/lib/ips-data";

/** International Patient Summary (FHIR R4 document bundle) for one patient. */
export async function GET(_: Request, { params }: { params: Promise<{ patientId: string }> }) {
  const { patientId } = await params;
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const patient = await db.patient.findUnique({ where: { id: patientId } });
  if (!patient) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const decision = user.role === "PATIENT" ? can(user, "patient.viewOwn", { patientId }) : can(user, "patient.viewClinical", { tenantId: patient.tenantId });
  if (!decision.allowed) return NextResponse.json({ error: decision.reason }, { status: 403 });
  const bundle = await ipsForPatient(patientId, { name: user.name, organisation: user.tenantName });
  await writeAudit(user, { action: "export", entityType: "Patient", entityId: patientId, patientId, detail: { format: "IPS FHIR R4" } });
  return new NextResponse(JSON.stringify(bundle, null, 2), {
    headers: {
      "Content-Type": "application/fhir+json",
      "Content-Disposition": `attachment; filename="ips-${patient.cardNumber}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
