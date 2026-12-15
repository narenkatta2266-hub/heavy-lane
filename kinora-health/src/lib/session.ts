import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "./db";
import { signToken, verifyToken } from "./crypto";
import { can, type Action, type PolicyContext } from "./policy";
import { getRegion } from "@/regions";
import { isSupported } from "@/i18n";

const COOKIE = "kn_session";
const LOCALE_COOKIE = "kn_locale";
const SESSION_HOURS = 12;

export type SessionUser = {
  id: string;
  name: string;
  role: string;
  tenantId: string;
  tenantName: string;
  regionCode: string;
  locale: string;
  patientId: string | null;
  title: string | null;
};

export async function createSession(userId: string) {
  const exp = Date.now() + SESSION_HOURS * 3600 * 1000;
  (await cookies()).set(COOKIE, signToken({ uid: userId, exp }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const tok = verifyToken<{ uid: string; exp: number }>(store.get(COOKIE)?.value);
  if (!tok || tok.exp < Date.now()) return null;
  const u = await db.user.findUnique({ where: { id: tok.uid }, include: { tenant: true } });
  if (!u || !u.active) return null;
  const override = store.get(LOCALE_COOKIE)?.value;
  return {
    id: u.id,
    name: u.name,
    role: u.role,
    tenantId: u.tenantId,
    tenantName: u.tenant.name,
    regionCode: u.tenant.regionCode,
    locale: isSupported(override) ? override : u.locale,
    patientId: u.patientId,
    title: u.title,
  };
});

export async function requireUser(roles?: string[]): Promise<SessionUser> {
  const u = await getSessionUser();
  if (!u) redirect("/login");
  if (roles && !roles.includes(u.role)) redirect(homeFor(u.role));
  return u;
}

export function homeFor(role: string) {
  switch (role) {
    case "NURSE":
      return "/ward";
    case "DOCTOR":
      return "/doctor";
    case "LAB":
      return "/lab";
    case "FRONT_DESK":
      return "/records";
    case "ADMIN":
    case "SUPER_ADMIN":
      return "/admin";
    case "GUARDIAN":
      return "/family";
    case "PATIENT":
      return "/me";
    default:
      return "/";
  }
}

/** Throw if the policy says no. Use inside server actions. */
export function assertCan(user: SessionUser, action: Action, ctx: PolicyContext = {}) {
  const d = can(user, action, ctx);
  if (!d.allowed) throw new Error(`Not allowed: ${d.reason}`);
}

export function regionOf(user: SessionUser) {
  return getRegion(user.regionCode);
}

export { LOCALE_COOKIE };
