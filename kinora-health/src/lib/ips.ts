/**
 * Builds an HL7 FHIR R4 International Patient Summary (IPS) document bundle.
 * Pure function: takes plain data, returns JSON. Profile: http://hl7.org/fhir/uv/ips
 */
export type IpsInput = {
  patient: { id: string; name: string; sex: string; birthDate: Date; cardNumber: string; idType?: string | null; idValue?: string | null; phone?: string | null };
  author: { name: string; organisation: string };
  allergies: { id: string; substance: string; reaction?: string | null; severity: string }[];
  conditions: { id: string; name: string; code?: string | null; status: string; onset?: Date | null }[];
  medications: { id: string; drug: string; dose: string; route: string; times: string[]; status: string }[];
  results: { id: string; code: string; display: string; valueNum: number | null; valueText?: string | null; unit: string | null; effectiveAt: Date; verified: boolean; category: string }[];
  now?: Date;
};

const SYS = {
  loinc: "http://loinc.org",
  snomed: "http://snomed.info/sct",
  icd10: "http://hl7.org/fhir/sid/icd-10",
  card: "urn:kinora:card",
  ucum: "http://unitsofmeasure.org",
};

const ref = (type: string, id: string) => `urn:uuid:${type.toLowerCase()}-${id}`;

const SEX: Record<string, string> = { M: "male", F: "female", O: "other", male: "male", female: "female" };

function section(title: string, loinc: string, entries: string[], emptyText: string) {
  return {
    title,
    code: { coding: [{ system: SYS.loinc, code: loinc }] },
    text: { status: "generated", div: `<div xmlns="http://www.w3.org/1999/xhtml">${entries.length ? `${entries.length} item(s)` : emptyText}</div>` },
    ...(entries.length
      ? { entry: entries.map((reference) => ({ reference })) }
      : { emptyReason: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/list-empty-reason", code: "unavailable" }] } }),
  };
}

export function buildIps(input: IpsInput) {
  const now = input.now ?? new Date();
  const pRef = ref("Patient", input.patient.id);
  const [given, ...rest] = input.patient.name.split(" ");
  const identifiers: { system: string; value: string; type?: { text: string } }[] = [
    { system: SYS.card, value: input.patient.cardNumber },
  ];
  if (input.patient.idType && input.patient.idValue) {
    identifiers.push({ system: `urn:kinora:id:${input.patient.idType.toLowerCase()}`, value: input.patient.idValue, type: { text: input.patient.idType } });
  }

  const patient = {
    resourceType: "Patient",
    id: `patient-${input.patient.id}`,
    identifier: identifiers,
    name: [{ text: input.patient.name, given: [given], family: rest.join(" ") || undefined }],
    gender: SEX[input.patient.sex] ?? "unknown",
    birthDate: input.patient.birthDate.toISOString().slice(0, 10),
    ...(input.patient.phone ? { telecom: [{ system: "phone", value: input.patient.phone }] } : {}),
  };

  const allergies = input.allergies.map((a) => ({
    fullUrl: ref("AllergyIntolerance", a.id),
    resource: {
      resourceType: "AllergyIntolerance",
      id: `allergy-${a.id}`,
      clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical", code: "active" }] },
      code: { text: a.substance },
      patient: { reference: pRef },
      criticality: a.severity === "severe" ? "high" : "low",
      ...(a.reaction ? { reaction: [{ manifestation: [{ text: a.reaction }] }] } : {}),
    },
  }));

  const conditions = input.conditions.map((c) => ({
    fullUrl: ref("Condition", c.id),
    resource: {
      resourceType: "Condition",
      id: `condition-${c.id}`,
      clinicalStatus: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/condition-clinical", code: c.status === "resolved" ? "resolved" : "active" }] },
      code: { text: c.name, ...(c.code ? { coding: [{ system: SYS.icd10, code: c.code }] } : {}) },
      subject: { reference: pRef },
      ...(c.onset ? { onsetDateTime: c.onset.toISOString() } : {}),
    },
  }));

  const meds = input.medications.map((m) => ({
    fullUrl: ref("MedicationStatement", m.id),
    resource: {
      resourceType: "MedicationStatement",
      id: `med-${m.id}`,
      status: m.status === "ACTIVE" ? "active" : "completed",
      medicationCodeableConcept: { text: m.drug },
      subject: { reference: pRef },
      dosage: [{ text: `${m.dose} ${m.route} at ${m.times.join(", ")}`, route: { text: m.route } }],
    },
  }));

  const obs = input.results.map((o) => ({
    fullUrl: ref("Observation", o.id),
    resource: {
      resourceType: "Observation",
      id: `obs-${o.id}`,
      status: o.verified ? "final" : "preliminary",
      category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: o.category === "VITAL" ? "vital-signs" : "laboratory" }] }],
      code: { coding: [{ system: SYS.loinc, code: o.code, display: o.display }], text: o.display },
      subject: { reference: pRef },
      effectiveDateTime: o.effectiveAt.toISOString(),
      ...(o.valueNum != null
        ? { valueQuantity: { value: o.valueNum, unit: o.unit ?? undefined, system: SYS.ucum } }
        : { valueString: o.valueText ?? "" }),
    },
  }));

  const labs = obs.filter((o) => o.resource.category[0].coding[0].code === "laboratory");
  const vitals = obs.filter((o) => o.resource.category[0].coding[0].code === "vital-signs");

  const composition = {
    resourceType: "Composition",
    id: `ips-${input.patient.id}`,
    status: "final",
    type: { coding: [{ system: SYS.loinc, code: "60591-5", display: "Patient summary Document" }] },
    subject: { reference: pRef },
    date: now.toISOString(),
    author: [{ display: `${input.author.name}, ${input.author.organisation}` }],
    title: `Patient Summary — ${input.patient.name}`,
    section: [
      section("Allergies and Intolerances", "48765-2", allergies.map((e) => e.fullUrl), "No known allergies"),
      section("Problem List", "11450-4", conditions.map((e) => e.fullUrl), "No known problems"),
      section("Medication Summary", "10160-0", meds.map((e) => e.fullUrl), "No known medications"),
      section("Results", "30954-2", labs.map((e) => e.fullUrl), "No results"),
      section("Vital Signs", "8716-3", vitals.map((e) => e.fullUrl), "No vital signs"),
    ],
  };

  return {
    resourceType: "Bundle",
    id: `ips-bundle-${input.patient.id}-${now.getTime()}`,
    meta: { profile: ["http://hl7.org/fhir/uv/ips/StructureDefinition/Bundle-uv-ips"] },
    identifier: { system: "urn:kinora:ips", value: `${input.patient.id}-${now.getTime()}` },
    type: "document",
    timestamp: now.toISOString(),
    entry: [
      { fullUrl: ref("Composition", input.patient.id), resource: composition },
      { fullUrl: pRef, resource: patient },
      ...allergies,
      ...conditions,
      ...meds,
      ...obs,
    ],
  };
}
