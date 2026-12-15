import { ageYears, dayOfStay } from "./format";
import { Pill } from "./ui";

type P = {
  name: string;
  sex: string;
  birthDate: Date;
  cardNumber: string;
  bloodGroup: string | null;
  allergies: { substance: string; reaction: string | null; severity: string }[];
};

export function PatientBanner({ patient, bed, ward, attending, reason, admittedAt, children }: { patient: P; bed?: string | null; ward?: string | null; attending?: string | null; reason?: string; admittedAt?: Date; children?: React.ReactNode }) {
  return (
    <div className="card mb-5 overflow-hidden">
      <div className="flex flex-wrap items-center gap-4 bg-teal-800 px-5 py-4 text-white">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/15 text-lg font-bold" aria-hidden="true">
          {patient.name.split(" ").map((p) => p[0]).slice(0, 2).join("")}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold sm:text-2xl">{patient.name}</h1>
          <div className="text-sm text-teal-100">
            {ageYears(patient.birthDate)} y · {patient.sex === "M" ? "Male" : patient.sex === "F" ? "Female" : patient.sex}
            {patient.bloodGroup ? ` · ${patient.bloodGroup}` : ""} · Card {patient.cardNumber}
          </div>
        </div>
        {bed && (
          <div className="text-right text-sm">
            <div className="font-bold">{ward} · {bed}</div>
            {admittedAt && <div className="text-teal-100">Day {dayOfStay(admittedAt)} · {attending}</div>}
          </div>
        )}
        {children}
      </div>
      <div className="flex flex-wrap items-center gap-2 px-5 py-3">
        {patient.allergies.length ? (
          patient.allergies.map((a) => (
            <Pill key={a.substance} tone="bad">
              ALLERGY: {a.substance}
              {a.reaction ? ` — ${a.reaction}` : ""}
            </Pill>
          ))
        ) : (
          <Pill tone="ok">No known allergies</Pill>
        )}
        {reason && <span className="text-sm text-muted">· {reason}</span>}
      </div>
    </div>
  );
}
