import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Gujarati, Noto_Sans_Devanagari, Noto_Sans_Arabic } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { RTL, isSupported } from "@/i18n";
import { getSessionUser, LOCALE_COOKIE } from "@/lib/session";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const gu = Noto_Sans_Gujarati({ subsets: ["gujarati"], variable: "--font-noto-gu", display: "swap", weight: ["400", "600", "700"] });
const dev = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-noto-dev", display: "swap", weight: ["400", "600", "700"] });
const ar = Noto_Sans_Arabic({ subsets: ["arabic"], variable: "--font-noto-ar", display: "swap", weight: ["400", "600", "700"] });

export const metadata: Metadata = {
  title: { default: "Kinora — care you can see", template: "%s · Kinora" },
  description: "Digital nursing chart, family care updates and a unified patient record for hospitals.",
  manifest: "/manifest.webmanifest",
  applicationName: "Kinora",
};

export const viewport: Viewport = { themeColor: "#0F5C5C", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const store = await cookies();
  const user = await getSessionUser();
  const fromCookie = store.get(LOCALE_COOKIE)?.value;
  // Staff screens are English in the pilot; family and patient screens follow the user's language.
  const staff = user && !["GUARDIAN", "PATIENT"].includes(user.role);
  const locale = staff ? "en" : isSupported(fromCookie) ? fromCookie : (user?.locale ?? "en");
  return (
    <html lang={locale} dir={RTL.has(locale) ? "rtl" : "ltr"} className={`${inter.variable} ${gu.variable} ${dev.variable} ${ar.variable}`}>
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
