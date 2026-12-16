import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/session";
import { can } from "@/lib/policy";
import { getFile } from "@/lib/storage";
import { writeAudit } from "@/lib/audit";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const doc = await db.document.findUnique({ where: { id }, include: { patient: true } });
  if (!doc) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const decision =
    user.role === "PATIENT"
      ? can(user, "patient.viewOwn", { patientId: doc.patientId })
      : can(user, user.role === "FRONT_DESK" ? "document.upload" : "patient.viewClinical", { tenantId: doc.patient.tenantId });
  if (!decision.allowed) return NextResponse.json({ error: decision.reason }, { status: 403 });
  const data = await getFile(doc.storageKey);
  await writeAudit(user, { action: "view", entityType: "Document", entityId: doc.id, patientId: doc.patientId, detail: { title: doc.title } });
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": doc.mime,
      "Content-Disposition": `inline; filename="${doc.fileName.replace(/[^\w.\-]/g, "_")}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
