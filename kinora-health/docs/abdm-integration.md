# ABDM integration (India pack)

**Status:** sandbox-ready interface, running in **mock mode**. No call is made to the ABDM network until credentials are configured and the live calls are implemented.

## What Kinora does as a Health Information Provider (HIP)

1. **Verify ABHA.** On registration or import, `verifyId("ABHA", value)` is called. IDs are stored encrypted and found by a keyed hash.
2. **Link care contexts.** Each admission becomes a care context (`linkCareContext`). The admin dashboard has a "Link active admissions" button.
3. **Share data on consent.** On a consent request from the patient's PHR app, `pushDocument` sends FHIR R4 bundles. The pilot builds an International Patient Summary (`lib/ips.ts`). ABDM's own profiles (DischargeSummary, DiagnosticReport, Prescription and so on) are mapped from the same data model.
4. **As a Health Information User (HIU),** `fetchRecords` pulls the patient's history from other hospitals after consent. This is the answer to the "empty history" problem.

## Going live

1. Register the hospital on the ABDM sandbox and get a client ID and secret.
2. Set `ABDM_BASE_URL`, `ABDM_CLIENT_ID` and `ABDM_CLIENT_SECRET`.
3. Implement the marked calls in `src/regions/in/abdm-adapter.ts`:
   - gateway session token
   - ABHA verification
   - care-context linking (user-initiated and HIP-initiated)
   - the data-push callback, with encryption as the ABDM specifications require
4. Pass the milestone tests (M1, M2, M3) and get listed as an integrated software solution.

Check the current specifications on the official ABDM sandbox site before implementing; API versions change.
