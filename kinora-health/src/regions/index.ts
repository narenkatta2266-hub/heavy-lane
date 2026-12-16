import type { NationalExchange, RegionPack } from "./types";
import globalPack from "./global/pack";
import inPack from "./in/pack";
import euPack from "./eu/pack";
import { AbdmMockExchange } from "./in/abdm-adapter";
import { IpsExportExchange } from "./global/ips-adapter";

export const REGION_PACKS: Record<string, RegionPack> = {
  global: globalPack,
  in: inPack,
  eu: euPack,
};

export function getRegion(code: string | null | undefined): RegionPack {
  return REGION_PACKS[code ?? "global"] ?? globalPack;
}

export function getExchange(pack: RegionPack): NationalExchange {
  switch (pack.exchange.adapter) {
    case "abdm":
      return new AbdmMockExchange();
    default:
      return new IpsExportExchange();
  }
}

export function validateNationalId(pack: RegionPack, idType: string, value: string): string | null {
  const spec = pack.idTypes.find((t) => t.code === idType);
  if (!spec) return `ID type ${idType} is not used in ${pack.name}`;
  const cleaned = value.replace(/[\s-]/g, "");
  if (!new RegExp(spec.pattern).test(cleaned)) return `${spec.label} looks wrong. Example: ${spec.example}`;
  return null;
}

export type { RegionPack, NationalExchange } from "./types";
