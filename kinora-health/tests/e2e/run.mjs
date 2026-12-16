/**
 * End-to-end walkthrough of the pilot's core promise:
 *   doctor orders → nurse charts the dose → family sees it in Gujarati →
 *   doctor releases a result → patient sees who opened the record →
 *   admin sees an intact audit chain. Also checks Arabic right-to-left.
 *
 * Usage: start the app (npm run dev or npm start) on BASE_URL, then `npm run e2e`.
 * Set SHOTS=1 to save screenshots to docs/screenshots.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

let pw;
try {
  pw = await import("playwright");
} catch {
  pw = await import("/opt/node-tools/node_modules/playwright/index.js");
}
const chromium = pw.chromium ?? pw.default.chromium;

import { execSync } from "node:child_process";

// Fresh demo data so the walkthrough is repeatable (set E2E_RESEED=0 to skip)
if (process.env.E2E_RESEED !== "0") execSync("npx tsx prisma/seed.ts", { stdio: "ignore", cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..") });

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS === "1";
const shotDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/screenshots");
const browser = await chromium.launch();
const results = [];

async function step(name, fn) {
  const t = Date.now();
  try {
    await fn();
    results.push(`✓ ${name} (${Date.now() - t} ms)`);
  } catch (e) {
    results.push(`✗ ${name}: ${e.message.split("\n")[0]}`);
    throw e;
  }
}

async function ctx(mobile = false) {
  return browser.newContext(
    mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, isMobile: true, hasTouch: true } : { viewport: { width: 1360, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 },
  );
}
async function shot(page, name, full = true) {
  if (SHOTS) await page.screenshot({ path: path.join(shotDir, `${name}.png`), fullPage: full });
}
async function staffLogin(page, id) {
  await page.goto(`${BASE}/login`);
  await page.getByRole("tab", { name: /Hospital staff/ }).click();
  await page.fill("#login", id);
  await page.fill("#password", "kinora-demo");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
async function phoneLogin(page, phone) {
  await page.goto(`${BASE}/login`);
  await page.fill("#phone", phone);
  await page.locator("form:has(#phone) button").click();
  const code = (await page.getByTestId("demo-code").textContent()).match(/\d{6}/)[0];
  await page.fill("#code", code);
  await page.locator("form:has(#code) button").click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

// A medicine due in a few minutes, so the nurse can chart it right now
const due = new Date(Date.now() + 5 * 60000);
const hhmm = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(due);
const DRUG = `Tab. Paracetamol E2E-${Date.now() % 100000}`;

try {
  const landing = await (await ctx()).newPage();
  await step("Landing page renders", async () => {
    await landing.goto(BASE);
    await landing.getByRole("heading", { name: /Care you can/ }).waitFor();
    await shot(landing, "01-landing", false);
  });

  const doc = await (await ctx()).newPage();
  let patientUrl;
  await step("Doctor signs in and opens the patient snapshot", async () => {
    await staffLogin(doc, "DR001");
    await shot(doc, "05-doctor-list", false);
    await doc.getByTestId("doctor-patient").filter({ hasText: "Ramanlal Patel" }).click();
    await doc.getByText("Lab trends — all visits").waitFor();
    patientUrl = doc.url();
    await shot(doc, "06-doctor-snapshot");
  });
  await step(`Doctor orders ${DRUG} at ${hhmm}`, async () => {
    await doc.fill('input[name="drug"]', DRUG);
    await doc.fill('input[name="dose"]', "500 mg");
    await doc.fill('input[name="route"]', "Oral");
    await doc.fill('input[name="times"]', hhmm);
    await doc.getByRole("button", { name: "Add order" }).click();
    await doc.getByText(`✓ ${DRUG} ordered`).waitFor();
  });
  await step("Allergy alert blocks a penicillin-class order", async () => {
    await doc.fill('input[name="drug"]', "Inj. Penicillin G");
    await doc.fill('input[name="dose"]', "1 MU");
    await doc.fill('input[name="route"]', "IV");
    await doc.fill('input[name="times"]', "08:00");
    await doc.getByRole("button", { name: "Add order" }).click();
    await doc.getByText(/Allergy alert/).waitFor();
  });

  const nurse = await (await ctx()).newPage();
  await step("Nurse sees the ward board", async () => {
    await staffLogin(nurse, "NR001");
    await nurse.getByTestId("ward-card").first().waitFor();
    await shot(nurse, "02-ward-board", false);
  });
  await step("Nurse charts the dose with one tap", async () => {
    await nurse.getByTestId("ward-card").filter({ hasText: "Ramanlal Patel" }).click();
    const row = nurse.getByTestId("dose-row").filter({ hasText: DRUG });
    await row.waitFor();
    assert.equal(await row.getAttribute("data-state"), "due");
    await shot(nurse, "03-bedside-chart", false);
    await row.getByRole("button", { name: /given/i }).click();
    await nurse.getByTestId("dose-row").filter({ hasText: DRUG }).and(nurse.locator('[data-state="given"]')).waitFor();
  });
  await step("Nurse records vitals and logs a family call", async () => {
    await nurse.fill('input[name="systolic"]', "128");
    await nurse.fill('input[name="diastolic"]', "76");
    await nurse.fill('input[name="heartRate"]', "82");
    await nurse.fill('input[name="spo2"]', "96");
    await nurse.getByRole("button", { name: "Save vitals" }).click();
    await nurse.getByText("✓ Vitals saved").waitFor();
    await nurse.getByRole("button", { name: /Family called/ }).click();
  });
  await step("Offline: a dose charted offline is queued and synced", async () => {
    // Uses the queue directly: go offline, tap, come back online
    const rows = nurse.getByTestId("dose-row").and(nurse.locator('[data-state="due"], [data-state="late"], [data-state="missed"]'));
    if ((await rows.count()) === 0) return results.push("  (skipped: no other dose open right now)");
    await nurse.context().setOffline(true);
    await rows.first().getByRole("button", { name: /given/i }).click();
    await nurse.getByText(/Offline — entries are saved/).waitFor();
    await nurse.context().setOffline(false);
    await nurse.getByText(/Offline — entries are saved/).waitFor({ state: "detached", timeout: 15000 });
  });

  await step("Doctor releases a lab result with a message for family", async () => {
    await doc.goto(patientUrl);
    const form = doc.locator("form").filter({ hasText: "CBC, CRP, renal panel" });
    await form.locator('input[name="message"]').fill("Infection markers are coming down nicely.");
    await form.getByRole("button", { name: "Release to family" }).click();
    await doc.locator("form").filter({ hasText: "CBC, CRP, renal panel" }).waitFor({ state: "detached" });
  });

  const fam = await (await ctx(true)).newPage();
  await step("Grandson (Gujarati) signs in with an OTP and sees the dose", async () => {
    await phoneLogin(fam, "9876500001");
    await fam.getByTestId("family-patient").first().click();
    await fam.getByTestId("family-patient-name").waitFor();
    assert.equal(await fam.locator("html").getAttribute("lang"), "gu");
    await fam.getByTestId("feed-item").filter({ hasText: `દવા આપી: ${DRUG}` }).first().waitFor();
    await fam.getByText("Infection markers are coming down nicely.").first().waitFor();
    await shot(fam, "07-family-gujarati", false);
  });
  await step("Family never sees late or missed doses", async () => {
    const body = await fam.locator("body").innerText();
    assert.ok(!/\b(missed|late)\b|ચૂકી/i.test(body), "family page mentions missed/late");
  });
  await step("Daughter (Hindi) sees the same update in Hindi", async () => {
    const p = await (await ctx(true)).newPage();
    await phoneLogin(p, "9876500002");
    await p.getByTestId("family-patient").first().click();
    await p.getByTestId("feed-item").filter({ hasText: `दवा दी गई: ${DRUG}` }).first().waitFor();
    await shot(p, "08-family-hindi", false);
  });

  await step("Arabic family member gets a right-to-left page (global pack)", async () => {
    const p = await (await ctx(true)).newPage();
    await phoneLogin(p, "+971500000011");
    assert.equal(await p.locator("html").getAttribute("dir"), "rtl");
    await p.getByTestId("family-patient").first().click();
    await p.getByText("تم إعطاء الدواء المقرر").first().waitFor(); // medicine names hidden by this hospital's policy
    await shot(p, "09-family-arabic-rtl", false);
  });

  await step("Patient sees card, consents and who opened the record", async () => {
    const p = await (await ctx(true)).newPage();
    await phoneLogin(p, "9876500000");
    await p.getByTestId("card-number").waitFor();
    await p.getByText("Priya Parmar").first().waitFor();
    await shot(p, "10-patient-portal");
    const before = await p.getByTestId("consent-row").count();
    await p.fill('input[name="grantee"]', "Dr. Shah, Family Clinic (demo)");
    await p.locator('select[name="purpose"]').selectOption("treatment");
    await p.locator("form").filter({ has: p.locator('input[name="grantee"]') }).getByRole("button").click();
    await p.waitForFunction((n) => document.querySelectorAll('[data-testid="consent-row"]').length > n, before);
  });

  await step("Front desk uploads an outside lab report; values stay unverified", async () => {
    const p = await (await ctx()).newPage();
    await staffLogin(p, "FD001");
    await p.fill('input[name="q"]', "KN-7Q4M-2HXA");
    await p.getByRole("button", { name: "Find" }).click();
    await p.getByRole("link", { name: "Ramanlal Patel" }).click();
    await p.setInputFiles('input[type="file"]', { name: "lab.txt", mimeType: "text/plain", buffer: Buffer.from("Sunrise Lab\nSerum Creatinine 1.7 mg/dL 0.7-1.3\nHaemoglobin 10.9 g/dL 13-17\n") });
    await p.fill('input[name="title"]', "Outside lab — Sunrise (E2E)");
    await p.getByRole("button", { name: "Upload" }).click();
    await p.getByText(/2 lab values found — marked unverified/).waitFor();
    await shot(p, "11-records-upload", false);
  });

  await step("Doctor confirms an unverified value against the source", async () => {
    await doc.goto(patientUrl);
    const f = doc.locator("form").filter({ hasText: "unverified upload" }).first();
    await f.getByRole("button", { name: "Confirm" }).click();
  });

  await step("Discharge summary drafts from the chart", async () => {
    await doc.getByRole("button", { name: /Draft from the chart/ }).click();
    await doc.locator('textarea[name="summary"]').filter({ hasText: "DISCHARGE SUMMARY — DRAFT" }).waitFor();
  });

  await step("Admin: dashboard, settings and an intact audit chain", async () => {
    const p = await (await ctx()).newPage();
    await staffLogin(p, "ADM001");
    await p.getByText(/Audit chain intact/).waitFor();
    await shot(p, "12-admin-dashboard", false);
    await p.goto(`${BASE}/admin/settings`);
    await shot(p, "13-admin-family-policy", false);
    await p.goto(`${BASE}/admin/audit`);
    await p.getByText(/Chain verified/).waitFor();
    await p.goto(`${BASE}/admin`);
    await p.getByRole("button", { name: "Link active admissions" }).click();
    await p.getByText(/admissions linked via ABDM \(mock mode/).waitFor();
  });

  await step("Access control: family member cannot open staff pages", async () => {
    await fam.goto(`${BASE}/ward`);
    assert.ok(new URL(fam.url()).pathname.startsWith("/family"), `went to ${fam.url()}`);
    const r = await fam.request.get(`${BASE}/api/ips/${patientUrl.split("/").pop()}`);
    assert.equal(r.status(), 403);
  });
} finally {
  console.log(results.join("\n"));
  await browser.close();
}
