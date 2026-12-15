# Kinora — care you can see

Kinora puts a hospital stay on one screen for everyone involved:

- **Nurses** chart every dose, vital sign, intake/output and sample with one tap. It is faster than paper and works offline.
- **Families** get calm, hospital-approved updates in their own language by WhatsApp, SMS, voice or app.
- **Doctors** see the patient's whole history on one screen: allergies, problems, current medicines, abnormal labs, and trends across years and hospitals.
- **Patients** carry one card or number that opens their record. They choose who sees it and can see who opened it.

The core is built on international standards (HL7 FHIR R4, International Patient Summary). **Region Packs** adapt it to each country's health ID, national exchange, languages, units and privacy law. India (ABDM, DPDP Act) ships first, with a global default (Arabic/French, right-to-left) and an EU stub.

> Pilot build. Demo data is fictional. Not a medical device. Read `docs/security-and-privacy.md` before using it with real patients.

| Nurse bedside chart | Family view (Gujarati) | Doctor snapshot |
|---|---|---|
| ![](docs/screenshots/03-bedside-chart.png) | ![](docs/screenshots/07-family-gujarati.png) | ![](docs/screenshots/06-doctor-snapshot.png) |

## Quick start

Requirements: Node 22 and PostgreSQL 16 (or Docker).

```bash
cp .env.example .env          # then change the secrets
npm install
npx prisma migrate deploy
npm run seed                  # demo hospital, ICU patients, 4-day admission
npm run dev                   # http://localhost:3000
```

With Docker:

```bash
docker compose up --build
docker compose exec app npm run seed
```

### Demo accounts

Staff password: `kinora-demo`. Family and patient sign-in codes appear on screen while `DEMO_MODE=true`.

| Role | Sign in with | What to try |
|---|---|---|
| ICU nurse | `NR001` | Ward board → Ramanlal Patel → tap **✓ Given**, save vitals, log a family call, go offline and chart a dose |
| Doctor | `DR001` | Snapshot, 3-year creatinine trend, release a result with a message, order (try "Penicillin": allergy alert), **Draft from the chart** discharge summary |
| Lab | `LB001` | Collect samples, enter results |
| Front desk | `FD001` | Find `KN-7Q4M-2HXA` or ABHA `91-4567-8912-3456`, upload an outside lab report |
| Hospital admin | `ADM001` | Pilot dashboard, what families see, region switch, audit-chain verifier, message outbox, CSV import |
| Grandson (Gujarati) | `9876500001` | Family feed, read aloud, language switch |
| Daughter (Hindi) | `9876500002` | Same updates in Hindi |
| Patient | `9876500000` | Kinora card with QR, consents, access history, data-rights requests, IPS download |
| Family (Arabic, global pack) | `+971500000011` | Right-to-left layout; this hospital hides medicine names |
| Nurse (global pack) | `HV-NR01` | Second hospital, separate data |

## Tests

```bash
npm run lint && npm run typecheck
npm test                      # 46 unit tests: policy, audit chain, MAR timing, units, lab parser, IPS, translations, crypto
npm run build && npm start &
npm run e2e                   # 19-step browser walkthrough across all roles (reseeds the demo data)
SHOTS=1 npm run e2e           # also refreshes docs/screenshots
```

The end-to-end walkthrough covers this path:
1. The doctor orders a medicine, and an allergy alert blocks a penicillin order.
2. The nurse charts the dose with one tap, plus an offline dose that syncs later.
3. The grandson sees the dose in Gujarati and the daughter sees it in Hindi.
4. The doctor releases a result with a plain-words message.
5. Families never see late or missed doses.
6. The patient sees who opened the record and grants a consent.
7. The front desk uploads an outside report, and its values stay unverified until the doctor confirms them.
8. The discharge summary is drafted from the chart.
9. The admin sees an intact audit chain and links admissions through the ABDM adapter in mock mode.
10. A family member is blocked from staff pages and from the FHIR API.

## How it is built

```
src/app/            Next.js App Router pages and server actions
  ward/             nurse ward board + bedside chart
  doctor/           patient list + snapshot
  lab/  records/    sample worklist, front-desk records vault
  family/  me/      family feed, patient portal
  admin/            pilot dashboard, settings, audit, outbox, import
  api/              document download, IPS (FHIR) export
src/lib/
  policy.ts         who may do what (one function, unit-tested)
  mar.ts  tz.ts     medicine schedule → due / late / missed
  family-policy.ts  what families may see (hospital-controlled)
  audit-chain.ts    hash-chained audit log
  crypto.ts         scrypt, AES-256-GCM field encryption, signed sessions
  ips.ts            International Patient Summary (FHIR R4 document)
  lab-parser.ts  units.ts  pdf-text.ts
src/regions/        Region Packs: global, in (ABDM), eu (stub) + exchange adapters
src/i18n/           en, gu, hi, ar, fr
prisma/             FHIR-shaped schema, migrations, demo seed
docs/               research & business plan, pitch docs, security, ABDM, region guide
```

**Stack:**
- Next.js 16 and React 19 (server components and server actions).
- PostgreSQL through Prisma.
- Tailwind CSS 4.
- No paid services. WhatsApp/SMS go to an outbox; the ABDM adapter runs in mock mode until sandbox credentials are set.

## Mocked or not yet built in the pilot

- **Live national exchange.** ABDM needs NHA sandbox approval; see `docs/abdm-integration.md`.
- **WhatsApp/SMS delivery.** Needs a provider account. Messages are stored in the outbox.
- **Text recognition on photos (OCR).** Text-layer PDFs and typed values work. Photos need the values typed in, and they stay unverified.
- **Staff screens in other languages.** Staff screens are English; the family and patient screens are translated.
- **Real-patient readiness.** Needs a security test, a clinical safety sign-off and KMS-managed keys. See `docs/security-and-privacy.md`.

## Business documents

- `docs/research-and-business-plan.md`: market research, why this category has failed before and the fix for each failure mode, pilot metrics, pricing hypotheses, go-to-market, interview scripts.
- `docs/pitch/`: VC deck outline, hospital one-pager, government brief.
