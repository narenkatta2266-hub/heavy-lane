import { AppShell } from "@/components/AppShell";
import { Card, PageTitle, Pill } from "@/components/ui";
import { requireUser, regionOf } from "@/lib/session";
import { db } from "@/lib/db";
import { fmtDateTime } from "@/components/format";
import { LOCALE_NAMES, RTL } from "@/i18n";

export const metadata = { title: "Message outbox" };

export default async function Outbox() {
  const user = await requireUser(["ADMIN", "SUPER_ADMIN"]);
  const tz = regionOf(user).timezone;
  const msgs = await db.outboundMessage.findMany({ where: { tenantId: user.tenantId }, orderBy: { createdAt: "desc" }, take: 100 });
  return (
    <AppShell user={user}>
      <PageTitle title="WhatsApp / SMS / voice outbox" subtitle="In the pilot, messages are stored here instead of being sent through a paid provider. Connect a provider (e.g. a WhatsApp Business API partner) to deliver them." />
      <Card>
        <ul className="divide-y divide-line">
          {msgs.map((m) => (
            <li key={m.id} className="py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <Pill tone="info" icon={false}>{m.channel}</Pill>
                <span>to {m.to.replace(/.(?=.{4})/g, "•")}</span>
                <span>{LOCALE_NAMES[m.locale] ?? m.locale}</span>
                <span>{fmtDateTime(m.createdAt, tz)}</span>
                <span>{m.status}</span>
              </div>
              <p className="mt-1" dir={RTL.has(m.locale) ? "rtl" : "ltr"}>{m.body.startsWith("Kinora code") ? "Kinora sign-in code (hidden)" : m.body}</p>
            </li>
          ))}
        </ul>
      </Card>
    </AppShell>
  );
}
