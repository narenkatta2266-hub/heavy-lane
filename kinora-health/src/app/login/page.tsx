import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { LoginForms } from "./LoginForms";
import { MESSAGES, isSupported } from "@/i18n";
import { getSessionUser, homeFor, LOCALE_COOKIE } from "@/lib/session";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect(homeFor(user.role));
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isSupported(c) ? c : "en";
  const all = MESSAGES[locale];
  const t = Object.fromEntries(Object.entries({ ...MESSAGES.en, ...all }).filter(([k]) => k.startsWith("login.") || k.startsWith("app.")));
  const demo = process.env.DEMO_MODE === "true";

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-5 px-4 py-10">
      <Link href="/" className="self-center"><Logo size={44} /></Link>
      <h1 className="text-center text-2xl font-bold">{t["login.title"]}</h1>
      <p className="text-center text-muted">{t["app.tagline"]}</p>
      <div className="self-center">
        <LanguageSwitcher locales={["en", "gu", "hi", "ar", "fr"]} current={locale} back="/login" label="Language" />
      </div>
      <LoginForms t={t} demo={demo} />
      {demo && (
        <details className="card p-4 text-sm">
          <summary className="cursor-pointer font-semibold">Demo accounts</summary>
          <table className="mt-3 w-full text-left">
            <tbody className="[&_td]:py-1">
              <tr><td>Nurse (ICU)</td><td><code>NR001</code></td></tr>
              <tr><td>Doctor</td><td><code>DR001</code></td></tr>
              <tr><td>Lab</td><td><code>LB001</code></td></tr>
              <tr><td>Front desk</td><td><code>FD001</code></td></tr>
              <tr><td>Hospital admin</td><td><code>ADM001</code></td></tr>
              <tr><td>Family (ગુજરાતી)</td><td><code>9876500001</code></td></tr>
              <tr><td>Family (हिन्दी)</td><td><code>9876500002</code></td></tr>
              <tr><td>Patient</td><td><code>9876500000</code></td></tr>
              <tr><td>Family (العربية, global pack)</td><td><code>+971500000011</code></td></tr>
              <tr><td>Nurse (global pack)</td><td><code>HV-NR01</code></td></tr>
            </tbody>
          </table>
          <p className="mt-2 text-muted">Staff password: <code>kinora-demo</code>. Family codes appear on screen in demo mode.</p>
        </details>
      )}
    </main>
  );
}
