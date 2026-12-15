import Link from "next/link";
import { Logo } from "@/components/Logo";

export default function Home() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <Logo size={36} />
        <Link href="/login" className="btn btn-primary">Sign in</Link>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-8 md:grid-cols-2">
        <div>
          <p className="mb-3 inline-block rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-600">For hospitals · nurses · doctors · families</p>
          <h1 className="text-4xl font-bold leading-tight text-ink sm:text-5xl">
            Care you can <span className="text-teal-800">see</span>.
          </h1>
          <p className="mt-4 text-lg text-muted">
            Kinora replaces the paper nursing chart with a one-tap bedside record, sends families calm, hospital-approved updates in their own
            language, and gives doctors the whole story of a patient on one screen.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/login" className="btn btn-primary text-lg">Open the demo</Link>
            <a href="#how" className="btn btn-ghost text-lg">How it works</a>
          </div>
        </div>
        <div className="card relative overflow-hidden p-6">
          <svg viewBox="0 0 320 80" className="mb-4 w-full" aria-hidden="true">
            <path className="pulse-line" d="M0 45h70l14-28 22 52 18-38 10 14h186" fill="none" stroke="#F2994A" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <ul className="space-y-3 text-sm">
            {[
              ["08:02", "✓", "Medicine given: Inj. Meropenem (Nurse Priya)", "ok"],
              ["09:40", "🩺", "Dr. Mehta visited: “Fever has settled. Good progress.”", "info"],
              ["10:15", "🧪", "Blood sample collected for CBC, CRP. Results after doctor review.", "info"],
              ["11:30", "✓", "Sat in a chair for 20 minutes and asked about Nikhil.", "ok"],
            ].map(([time, icon, text]) => (
              <li key={time} className="flex gap-3 rounded-xl bg-ivory p-3">
                <span className="font-mono text-muted">{time}</span>
                <span aria-hidden="true">{icon}</span>
                <span>{text}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">What a family sees — in Gujarati, Hindi, Arabic, French or English, with read-aloud.</p>
        </div>
      </section>

      <section id="how" className="bg-white py-14">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 md:grid-cols-3">
          {[
            ["Nurses", "Faster than paper", "Due-dose list built from the doctor's orders. One tap for given, held or refused. Vitals, intake/output, samples and voice notes. Works offline on the ward and syncs later."],
            ["Families", "Calm, approved updates", "The hospital decides what families see. Doses given, doctor visits, samples collected, results the doctor has released — by WhatsApp, SMS, voice or app, in their language."],
            ["Doctors", "The whole story in seconds", "Allergies, problems, active medicines, abnormal labs and trends on one snapshot. Old reports and outside lab PDFs in the same timeline. One-click discharge summary draft."],
          ].map(([who, title, body]) => (
            <div key={who} className="card p-6">
              <div className="text-sm font-bold uppercase tracking-wide text-amber-600">{who}</div>
              <h2 className="mt-1 text-xl font-bold">{title}</h2>
              <p className="mt-2 text-muted">{body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-2xl font-bold">Built for every country</h2>
        <p className="mt-2 max-w-3xl text-muted">
          One standards-based core (HL7 FHIR R4 and the International Patient Summary) plus Region Packs that add each country&apos;s health ID,
          national exchange, languages, units and privacy law. India (ABDM, DPDP Act) ships first; a global default covers phone and QR identity
          with Arabic and French; an EU pack is ready for the European Health Data Space.
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            ["Tamper-evident audit", "Every view and every entry is written to a hash-chained log. Families and patients see who opened the record."],
            ["Consent first", "Purpose-specific, time-limited consent. Rights to download, correct and erase built in."],
            ["Layer, not replacement", "Sits beside the hospital's existing software. Import from CSV, HL7 or FHIR; export IPS."],
          ].map(([t, b]) => (
            <div key={t} className="rounded-2xl border border-line bg-white p-5">
              <h3 className="font-bold">{t}</h3>
              <p className="mt-1 text-sm text-muted">{b}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="border-t border-line py-6 text-center text-sm text-muted">
        Kinora pilot build · Demo data is fictional · Not a medical device
      </footer>
    </div>
  );
}
