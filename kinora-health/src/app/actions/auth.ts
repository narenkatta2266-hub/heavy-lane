"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { hashPassword, randomCode, verifyPassword } from "@/lib/crypto";
import { createSession, destroySession, getSessionUser, homeFor, LOCALE_COOKIE } from "@/lib/session";
import { writeAudit } from "@/lib/audit";
import { isSupported } from "@/i18n";

export type LoginState = { error?: string; otpSentTo?: string; demoCode?: string };

const DEMO = process.env.DEMO_MODE === "true";

// Simple in-process throttle; production uses the gateway's rate limiter.
const attempts = new Map<string, { n: number; until: number }>();
function throttled(key: string) {
  const a = attempts.get(key);
  if (a && a.until > Date.now() && a.n >= 5) return true;
  return false;
}
function fail(key: string) {
  const a = attempts.get(key);
  const until = Date.now() + 10 * 60000;
  attempts.set(key, { n: (a && a.until > Date.now() ? a.n : 0) + 1, until });
}

export async function staffLogin(_: LoginState, form: FormData): Promise<LoginState> {
  const login = String(form.get("login") ?? "").trim().toUpperCase();
  const password = String(form.get("password") ?? "");
  if (throttled(login)) return { error: "Too many attempts. Try again in 10 minutes." };
  const user = await db.user.findUnique({ where: { login } });
  if (!user || !user.active || ["GUARDIAN", "PATIENT"].includes(user.role) || !verifyPassword(password, user.passwordHash)) {
    fail(login);
    return { error: "Staff ID or password is wrong." };
  }
  await createSession(user.id);
  await writeAudit({ id: user.id, name: user.name, role: user.role, tenantId: user.tenantId }, { action: "login", entityType: "User", entityId: user.id });
  redirect(homeFor(user.role));
}

function normPhone(p: string) {
  return p.replace(/[\s-]/g, "");
}

export async function requestOtp(_: LoginState, form: FormData): Promise<LoginState> {
  const phone = normPhone(String(form.get("phone") ?? ""));
  if (throttled(phone)) return { error: "login.error" };
  const user = await db.user.findFirst({ where: { login: phone, role: { in: ["GUARDIAN", "PATIENT"] }, active: true } });
  // Same answer whether or not the number exists, so nobody can probe who is a patient.
  if (!user) {
    fail(phone);
    return { otpSentTo: phone, demoCode: DEMO ? "(no account for this number in the demo)" : undefined };
  }
  const code = randomCode(6);
  await db.otpCode.create({ data: { userId: user.id, codeHash: hashPassword(code), expiresAt: new Date(Date.now() + 5 * 60000) } });
  await db.outboundMessage.create({
    data: { tenantId: user.tenantId, channel: "sms", to: phone, locale: user.locale, body: `Kinora code: ${code}. Valid 5 minutes. Do not share it.`, status: DEMO ? "shown on screen (demo)" : "queued" },
  });
  return { otpSentTo: phone, demoCode: DEMO ? code : undefined };
}

export async function verifyOtp(_: LoginState, form: FormData): Promise<LoginState> {
  const phone = normPhone(String(form.get("phone") ?? ""));
  const code = String(form.get("code") ?? "").trim();
  const user = await db.user.findFirst({ where: { login: phone, role: { in: ["GUARDIAN", "PATIENT"] } } });
  if (!user || throttled(phone)) return { error: "login.error", otpSentTo: phone };
  const otp = await db.otpCode.findFirst({ where: { userId: user.id, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { expiresAt: "desc" } });
  if (!otp || otp.attempts >= 5 || !verifyPassword(code, otp.codeHash)) {
    if (otp) await db.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    fail(phone);
    return { error: "login.error", otpSentTo: phone };
  }
  await db.otpCode.update({ where: { id: otp.id }, data: { usedAt: new Date() } });
  await createSession(user.id);
  await writeAudit({ id: user.id, name: user.name, role: user.role, tenantId: user.tenantId }, { action: "login", entityType: "User", entityId: user.id, patientId: user.patientId });
  redirect(homeFor(user.role));
}

export async function signOut() {
  await destroySession();
  redirect("/login");
}

export async function setLocale(form: FormData) {
  const locale = String(form.get("locale") ?? "");
  const back = String(form.get("back") ?? "/");
  if (isSupported(locale)) {
    (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
    const u = await getSessionUser();
    if (u && ["GUARDIAN", "PATIENT"].includes(u.role)) await db.user.update({ where: { id: u.id }, data: { locale } });
  }
  redirect(back.startsWith("/") ? back : "/");
}
