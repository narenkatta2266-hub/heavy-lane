# How to add a country (Region Pack)

A Region Pack adapts Kinora to one country without changing the core. Packs live in `src/regions/<code>/`.

## 1. Create `src/regions/<code>/pack.ts`

Copy `src/regions/global/pack.ts` and fill in these fields:

| Field | What to set | Example (India) |
|---|---|---|
| `locales` | UI languages, default first. Each needs `src/i18n/messages/<locale>.json` | `["en","gu","hi"]` |
| `timezone` | IANA zone used for medicine schedules | `Asia/Kolkata` |
| `units` | Display units; values are converted automatically | glucose `mg/dL`, temp `F` |
| `idTypes` | National health IDs, each with a validation regex and an example | ABHA (14 digits), ABHA address |
| `consentPurposes` | Purposes and default durations. `care_updates` is required (family view) | care_updates 30 days |
| `privacyLaw` | Name, link and plain summary of the law | DPDP Act 2023 + Rules 2025 |
| `emergencyAccess` | The rule for break-glass access | DPDP s.7 |
| `exchange` | Which adapter connects to the national network | `abdm` |

## 2. Write or reuse an exchange adapter

Implement `NationalExchange` from `src/regions/types.ts`:

```ts
verifyId(idType, value)
linkCareContext({ patientRef, encounterId, display })
pushDocument({ patientRef, bundle })      // bundle = FHIR IPS document
fetchRecords({ patientRef, consentId })
```

Start in mock mode, as `src/regions/in/abdm-adapter.ts` does. Then fill in the live calls once you have sandbox credentials.

Register the adapter in `getExchange()` in `src/regions/index.ts`.

## 3. Translations

Add `src/i18n/messages/<locale>.json` with every key from `en.json`, keeping the `{placeholders}`. The unit test `translations › every language has every key` fails until the file is complete. Right-to-left languages work automatically; add the code to `RTL` in `src/i18n/index.ts` if it is new.

## 4. Register and test

1. Add the pack to `REGION_PACKS` in `src/regions/index.ts`.
2. Run `npm test`. The region-pack tests check that time zones are valid and that every ID example matches its regex.
3. In the app, go to Admin → Family view & region → Switch.

## Candidate packs and their national exchanges

| Region | ID | Exchange | Law |
|---|---|---|---|
| India | ABHA | ABDM HIP/HIU (FHIR R4) | DPDP Act 2023 |
| EU | National IDs | MyHealth@EU Patient Summary (EHDS, 2029) | GDPR + EHDS |
| UK | NHS number | GP Connect / NHS Spine | UK GDPR, DSPT |
| UAE | Emirates ID | Malaffi (Abu Dhabi), NABIDH (Dubai), Riayati | UAE PDPL + health data law |
| USA | — | TEFCA / SMART on FHIR | HIPAA |
| Africa / LatAm | National IDs | OpenHIE-based national exchanges, Pan-American IPS work | National laws |

The UK, UAE, US and Africa/LatAm rows are planning notes. Confirm each one with official sources before building the pack.
