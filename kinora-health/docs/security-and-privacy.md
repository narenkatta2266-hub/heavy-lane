# Security and privacy

## Controls in the pilot build

| Control | Implementation | Code |
|---|---|---|
| Authentication | Staff: ID + scrypt-hashed password. Families and patients: 6-digit one-time code (5-minute expiry, 5 attempts). Sessions are HMAC-signed, httpOnly, SameSite=Lax cookies lasting 12 hours | `lib/crypto.ts`, `app/actions/auth.ts` |
| Brute-force limits | Per-login throttle (5 tries per 10 minutes). Production should add a gateway rate limiter | `app/actions/auth.ts` |
| Authorisation | One policy function, `can()`, used by every action and page. Covers tenant isolation, role actions, and the guardian link plus live consent | `lib/policy.ts`, `tests/unit/policy.test.ts` |
| Family data minimisation | Families see only curated messages. Late or missed doses, raw vitals and staff notes are never sent. Results go out only after a doctor releases them | `lib/family-policy.ts` |
| Encryption at rest (fields) | National IDs use AES-256-GCM. Lookup uses an HMAC keyed hash, and IDs are shown masked | `lib/crypto.ts` |
| Tamper-evident audit | Every view, entry, release, consent change and export is written to a per-hospital SHA-256 hash chain, under a Postgres advisory lock. A verifier runs on the admin screens | `lib/audit-chain.ts`, `lib/audit.ts` |
| Access transparency | Patients and families see who opened the record | `/me`, `/family/[id]` |
| Uploads | Size limit, MIME allow-list, PDF magic-number check, SHA-256 stored, private no-store downloads with an audit row | `app/actions/records.ts`, `api/documents` |
| Clinical safety | Values read from uploads are stored as `verified=false`. They are exported as FHIR `preliminary` until a doctor confirms them. Allergy check on new medicine orders | `lab-parser.ts`, `actions/doctor.ts` |
| Idempotent offline sync | A client-generated id plus a unique (order, time) pair, so a dose can never be recorded twice | `actions/ward.ts` |
| Headers | X-Frame-Options DENY, nosniff, strict referrer, permissions policy | `next.config.ts` |

## How the rules map to the code

| Requirement | India: DPDP Act 2023 + Rules 2025 | EU: GDPR / EHDS | US: HIPAA | Kinora |
|---|---|---|---|---|
| Purpose-specific consent | Required; blanket consent is not valid | Art. 6/9 | Authorisation for non-treatment uses | `Consent.purpose` plus expiry; the region pack lists the purposes |
| Notice in plain language | Required | Art. 13 | Notice of privacy practices | Translated family and patient screens |
| Access / correction / erasure | Rights of the data principal | Art. 15–17 | Access and amendment | `/me` → data-rights requests (`DataRequest`) |
| Emergency processing | s.7 | Art. 9(2)(c) | Treatment exception | Region pack `emergencyAccess`; production needs a break-glass flag |
| Security safeguards | "Reasonable security", penalty up to ₹250 cr | Art. 32 | Security Rule | Controls above |
| Audit of access | Good practice | Art. 30 / EHDS logging | Audit controls | Hash-chained audit |
| Data residency | Per notification | Per member state | — | One database and bucket per region deployment |

## Before real patient data (required)

- [ ] Third-party security test (VAPT) and a fix cycle. CERT-In-empanelled auditor for Indian public-sector buyers.
- [ ] Move secrets and the data key to a KMS with key rotation, and add a re-encryption job.
- [ ] Gateway rate limiting, a WAF, and centralised logs with alerting.
- [ ] Break-glass emergency access with a reason, flagged to the patient.
- [ ] Process data-rights requests within legal timelines (admin workflow).
- [ ] Backups with restore drills; document RPO/RTO.
- [ ] Clinical safety case and hazard log (e.g. DCB0129/0160-style), signed off by the hospital's clinical lead.
- [ ] Map DPDP duties (Significant Data Fiduciary status, consent-manager rules) with counsel.
- [ ] ISO 27001 roadmap; cyber insurance.
