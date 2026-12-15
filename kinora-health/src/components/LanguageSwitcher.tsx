import { setLocale } from "@/app/actions/auth";
import { LOCALE_NAMES } from "@/i18n";

/** Plain form so it works without JavaScript too. */
export function LanguageSwitcher({ locales, current, back, label }: { locales: string[]; current: string; back: string; label: string }) {
  return (
    <form action={setLocale} className="flex flex-wrap items-center gap-1" aria-label={label}>
      <input type="hidden" name="back" value={back} />
      <span className="me-1 text-sm text-muted" aria-hidden="true">🌐</span>
      {locales.map((l) => (
        <button
          key={l}
          name="locale"
          value={l}
          aria-pressed={l === current}
          className={`rounded-full border px-3 py-1 text-sm font-semibold ${l === current ? "border-teal-800 bg-teal-800 text-white" : "border-line bg-white text-ink hover:bg-teal-50"}`}
        >
          {LOCALE_NAMES[l] ?? l}
        </button>
      ))}
    </form>
  );
}
