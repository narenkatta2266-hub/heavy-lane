# Kinora — research, red-team and business plan

*Prepared December 2026. Every figure below links to its source. Figures from vendor sites or self-reported surveys are marked as such; check the live ABDM dashboard before quoting national numbers in a pitch.*

## 1. The problem, from a family's chair

When an elderly patient is admitted, families carry a bag of paper: old discharge summaries, outside lab PDFs and prescriptions. Inside the hospital, the nursing chart (medicines given, vitals, urine and stool output, samples sent, doctor's rounds) sits on a clipboard or inside hospital software the family never sees. Relatives phone the nursing station again and again. Doctors flip through stacks of paper to find last year's creatinine.

Kinora sets out to fix four things:

1. A **digital nursing chart** that is faster than paper.
2. **Calm, hospital-approved updates** for families, in their own language.
3. **One screen** with the patient's whole history for the doctor.
4. **One card or number** that opens the record, with consent.

## 2. What exists today, and the gaps

| Layer | Examples | What it does | Gap |
|---|---|---|---|
| National ID and exchange | ABDM / ABHA (India), MyHealth@EU, NHS App, US TEFCA | ID, consent and exchange "plumbing" | Not a daily tool for nurses, doctors or families |
| Patient health-record apps | Eka Care, DRiefcase, ABHA app, Apple Health Records | Store PDFs and photos | No inpatient data, no nursing chart, no live family view ([Eka listing](https://apps.apple.com/in/app/eka-%20care/id1561621558)) |
| Hospital software (HMIS/EHR) | eSushrut, GHMIS, e-HCMS, KareXpert, Epic | Billing, admin, orders | Data stays in one hospital; families see nothing; big EHRs cost too much for most of the world ([GHMIS](https://gil.gujarat.gov.in/ghmis), [eSushrut](https://www.business-standard.com/industry/news/nha-cdac-esushrut-clinic-hmis-small-healthcare-providers-125081500689_1.html), [e-HCMS](https://nabh.co/software/e-hcms/)) |
| Family-update tools | Ease (US), Dozee Shravan (vitals monitoring), post-discharge apps | Partial | No Indian product found that covers general-ward or ICU family transparency ([MedBound](https://www.medboundtimes.com/amp/story/medbound-blog/bengaluru-start-up-introduces-shravan-remote-monitoring-for-hospitalized-family-members), [Ease](https://apps.apple.com/us/app/ease-applications-messaging/id838601897)) |

**Key numbers**
- **India:**
  - About 93–97 crore ABHA IDs and 100–120 crore linked records ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2281466), [NewsOnAir](https://newsonair.gov.in/over-104-crore-health-records-linked-to-over-93-crore-abha-accounts/)).
  - Registration is not use: one hospital study found ABHA used in about **24% of outpatient visits** ([BMC HSR 2026](https://link.springer.com/article/10.1186/s12913-026-14314-7)).
  - The steepest adoption drop-off is at the M2→M3 step, where records are actually shared and pulled ([HMPI 2026](https://hmpi.org/2026/07/09/from-infrastructure-to-impact-operationalizing-indias-ayushman-bharat-digital-mission/)).
  - The national medical regulator (NMC) requires medical-college hospitals to integrate their hospital software with ABDM ([NMC](https://nmc.org.in/whats-new/download/950)).
- **Privacy law:** India's DPDP Act and Rules require purpose-specific consent and allow penalties up to ₹250 cr. The main duties apply from **13 May 2027** ([PIB](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf), [KPMG](https://kpmg.com/in/en/insights/2025/12/the-privacy-prescription-impact-of-dpdp-act-and-rules-in-healthcare-and-life-sciences-sector.html)).
- **Global standards:** FHIR and the International Patient Summary (IPS) are becoming the common language.
  - IPS is the most common basis for national FHIR specifications (2025 State of FHIR survey, 57 countries, self-reported) ([Firely](https://simplifier.net/organization/firely/news/181)).
  - The G7 has committed to IPS ([G7 report](https://assets.publishing.service.gov.uk/government/uploads/system/uploads/attachment_data/file/1045267/G7-open-standards-final-report.pdf)).
- **EU:** under the European Health Data Space, cross-border Patient Summary and ePrescription exchange applies from **March 2029** ([European Commission](https://health.ec.europa.eu/ehealth-digital-health-and-care/european-health-data-space-regulation-ehds_en), [EUR-Lex 2026/2083](https://eur-lex.europa.eu/eli/reg_impl/2026/2083/oj/eng/pdf)).
- **Funding climate:** Indian healthtech funding fell to about $447M in 2025, a five-year low; sources disagree on how steep the fall was. Investors now reward unit economics ([LetsDataScience](https://letsdatascience.com/news/india-healthtech-funding-plunges-to-five-year-low-e00e71d2), [Inc42](https://inc42.com/buzz/why-vcs-are-rethinking-their-healthtech-bets/)). Hospital sales cycles are long and clinical validation is non-negotiable ([YourStory / ISB DLabs](https://yourstory.com/2026/04/isb-dlabs-i-heal-rewiring-access-healthtech-startups-india)).

## 3. Red-team: why this would fail, and the fix built in

**Evidence that this category is hard.** Google Health (shut 2012) and Microsoft HealthVault (shut 2019; date not independently verified) failed for four reasons:
- low awareness;
- occasional use outside chronic illness;
- patients had to type in their own data;
- trust worries and no clinician involvement.

([InformationWeek](https://www.informationweek.com/electronic-health-records/5-reasons-why-google-health-failed), [MobiHealthNews](https://www.mobihealthnews.com/news/10-reasons-why-google-health-failed), [Computerworld](https://www.computerworld.com/article/2509515/why-google-health-failed--too-little--too-soon.html), [Fast Company](https://www.fastcompany.com/1763777/there-no-such-thing-health-care-consumer))

| # | Failure mode | Fix | Where it lives in the product |
|---|---|---|---|
| 1 | "Another health locker": patients never maintain it | Data comes from the hospital's own workflow; patient-facing features are a by-product | Records are created by nurse, lab and doctor actions; front desk uploads at admission |
| 2 | Nurses won't chart twice | Faster than paper: due-dose list built from orders, one tap, offline queue, voice dictation | `/ward/[id]`, `DoseList` offline queue |
| 3 | Hospitals fear transparency | Hospital controls the family view. Late/missed doses are internal only. Results only after a doctor releases them. The audit trail is the hospital's defence in disputes | `/admin/settings`, `family-policy.ts`, tests |
| 4 | Unclear buyer and ROI | Measured pilot metrics on the admin dashboard; premium "Care Pass" as hospital revenue | `/admin` dashboard |
| 5 | "Global" means no focus | Architect globally (FHIR, Region Packs), sell in one city first. EU pack is a documented stub | `src/regions/*` |
| 6 | Government is the hardest first customer | Government is phase 3, via a funded public pilot or a system integrator, positioned as a complement to ABDM | §6 below |
| 7 | Incumbents copy the feature | Sell as an add-on beside existing hospital software. Moats: ward-speed UX, many languages and low-literacy design, trust, outcome data | Import + IPS export |
| 8 | A breach or a clinical-safety incident | Encryption, hash-chained audit, least privilege, security test (VAPT) before go-live. Values read from uploads stay "unverified" until a doctor confirms them. Not a diagnostic device | `crypto.ts`, `audit-chain.ts`, verify flow |
| 9 | Target users don't install apps | WhatsApp, SMS and voice channels, read-aloud, printed QR card, one literate relative as guardian | Outbox, `ReadAloud`, Kinora Card |
| 10 | The "unified history" starts empty | Useful with one hospital from day one. History grows via ABDM pull, partner labs and front-desk scanning | Records vault, exchange adapter |
| 11 | No clinical team | Recruit a clinical co-founder or advisors (doctor plus senior nurse) and an ex-hospital operations lead before raising | Validation track |
| 12 | Building before validating | Validation runs in parallel; a signed letter of intent before go-live | §7 below |

## 4. Strategy after the critique

- **Wedge: "Kinora Ward".** A digital nursing chart plus hospital-controlled family updates for private hospitals.
  - The hospital is the buyer, the nurse is the user, and the family is the visible beneficiary.
- **Expansion: "Kinora Record".** The lifelong unified record, fed by Ward data, ABDM pulls and uploads.
- **Long-term story: Region Packs.** A new country means configuration plus one adapter, not a rewrite.

### Pilot success metrics (shown live on `/admin`)

| Metric | Target |
|---|---|
| Family calls to the nursing station per patient-day | −40% |
| Doses charted on time | ≥ 95% |
| Nurse charting time per shift vs paper | −20% (time-and-motion study) |
| Discharge-summary turnaround | −30% |
| Family satisfaction (NPS) and willingness to pay for the Care Pass | measured |
| Admissions linked to ABDM | 100% of consenting patients |
| Audit chain integrity | 100% |

### Pricing hypotheses (to test in the pilot, not facts)

- **Hospital SaaS:** per occupied bed per month, tiered by ward type: general ward lower, ICU higher.
- **Care Pass:** a family add-on per admission, resold by the hospital (WhatsApp updates, results with a doctor's note, discharge pack). The hospital keeps a share.
- **Government:** per-facility licence, or a state-wide enterprise licence, after proof.

Test the price two ways:
- Offer two price points to two wards.
- Ask families a willingness-to-pay question at discharge.

## 5. Go-to-market

1. **Months 0–6:** one design-partner hospital in Ahmedabad, one ICU plus one general ward.
   - Paid pilot, even if small.
   - Weekly metrics review with the nursing head and the quality/NABH lead.
2. **Months 6–18:** 5–10 private hospitals in Gujarat and Maharashtra.
   - Partnerships with 1–2 hospital-software vendors to sell Kinora as an add-on.
   - ABDM certification as a health-information provider and user (HIP/HIU).
3. **Months 18+:**
   - **Government:** a public-hospital pilot (municipal or medical college, funded by CSR money or an innovation grant), then state health missions through a system integrator.
   - **International:** Gulf (Arabic pack already proven), then EU readiness for EHDS 2029.

## 6. Pitch per audience

See `docs/pitch/`:
- `vc-deck-outline.md`
- `hospital-one-pager.md`
- `government-brief.md`

## 7. Validation track (runs alongside the build)

1. Interview 15–20 people: 6 nurses, 4 doctors, 3 administrators or quality heads, 6 families. Scripts below.
2. Shadow one ward shift with a stopwatch: time per paper entry versus the Kinora tap.
3. Sign one design-partner hospital (a letter of intent for a paid pilot).
4. Recruit clinical advisors.
5. Check the trademark and domain for "Kinora". If it is taken, the alternates are Nadi, Carelume and Pulseleaf.

### Interview scripts

**Nurses**
1. Walk me through your last shift: where did charting take the most time?
2. How many times did a relative call or stop you? What did they ask?
3. What happens when a dose is late or held? Who finds out, and how?
4. If a phone or tablet were at the bedside, what would stop you using it?

**Doctors**
1. When a patient arrives with old reports, how long does it take to find what matters?
2. Which values do you trend most often across admissions?
3. What would you never want families to see before you have spoken to them?

**Administrators and quality heads**
1. Which complaints and disputes cost you the most time? Do they involve "nobody told us"?
2. How do you prepare NABH evidence for patient rights and medication safety today?
3. Who signs off a ₹X-per-bed software purchase, and what proof do they need?

**Families**
1. During the last admission, what did you not know that worried you most?
2. How did you get updates? How many calls a day?
3. Would you pay for daily updates and results explained by the doctor? How much would feel fair?
4. Which language and channel (WhatsApp, SMS, a voice call) would you trust?

## 8. Risks still open

- Live ABDM integration needs NHA sandbox approval and a certification test.
- WhatsApp delivery needs a Business API partner and message-template approval.
- Text recognition on photos (OCR) is not in the pilot: values from photos are typed and stay unverified.
- A clinical-safety review and a security test (VAPT) are required before real patient data is used.
- Families may push for more transparency than hospitals allow. The policy settings make that a hospital decision, and staff need training on it.
