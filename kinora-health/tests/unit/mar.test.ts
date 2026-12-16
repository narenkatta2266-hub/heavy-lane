import { describe, expect, it } from "vitest";
import { buildDoses, classify, summarise, wasOnTime, type MarOrder } from "@/lib/mar";
import { zonedTimeToUtc } from "@/lib/tz";

const TZ = "Asia/Kolkata";
const at = (hhmm: string, d = 15) => zonedTimeToUtc({ y: 2026, m: 12, d }, hhmm, TZ);
const order: MarOrder = { id: "o1", drug: "Inj. Meropenem", dose: "1 g", route: "IV", times: ["06:00", "14:00", "22:00"], startAt: at("00:00", 12), status: "ACTIVE" };

describe("timezone", () => {
  it("08:00 in Kolkata is 02:30 UTC", () => {
    expect(at("08:00").toISOString()).toBe("2026-12-15T02:30:00.000Z");
  });
});

describe("MAR classification", () => {
  const due = at("14:00");
  const min = (m: number) => new Date(due.getTime() + m * 60000);
  it("is upcoming more than 30 min before", () => expect(classify(due, min(-31))).toBe("upcoming"));
  it("is due within ±30 min", () => {
    expect(classify(due, min(-30))).toBe("due");
    expect(classify(due, min(30))).toBe("due");
  });
  it("is late from 30 to 60 min", () => expect(classify(due, min(45))).toBe("late"));
  it("is missed after 60 min without a record", () => expect(classify(due, min(61))).toBe("missed"));
  it("a record always wins", () => expect(classify(due, min(300), { orderId: "o1", scheduledAt: due, status: "HELD", actedAt: min(2), nurseName: "P" })).toBe("held"));
  it("on time means within 30 min either side", () => {
    expect(wasOnTime(due, min(29))).toBe(true);
    expect(wasOnTime(due, min(-31))).toBe(false);
  });
});

describe("buildDoses", () => {
  it("lists every scheduled time in the window with its state", () => {
    const now = at("15:30");
    const doses = buildDoses([order], [{ orderId: "o1", scheduledAt: at("06:00"), status: "GIVEN", actedAt: at("06:05"), nurseName: "Rahul" }], { from: at("03:30"), to: at("23:59"), now, timeZone: TZ });
    expect(doses.map((d) => [d.scheduledAt.toISOString(), d.state])).toEqual([
      [at("06:00").toISOString(), "given"],
      [at("14:00").toISOString(), "missed"],
      [at("22:00").toISOString(), "upcoming"],
    ]);
    const s = summarise(doses.filter((d) => d.scheduledAt <= now));
    expect(s).toMatchObject({ given: 1, missed: 1, onTimePct: 100 });
  });
  it("respects start and end of the order", () => {
    const o = { ...order, startAt: at("10:00"), endAt: at("20:00") };
    const doses = buildDoses([o], [], { from: at("00:00"), to: at("23:59"), now: at("09:00"), timeZone: TZ });
    expect(doses.map((d) => d.scheduledAt.toISOString())).toEqual([at("14:00").toISOString()]);
  });
  it("stopped orders create no new doses", () => {
    const doses = buildDoses([{ ...order, status: "STOPPED" }], [], { from: at("00:00"), to: at("23:59"), now: at("09:00"), timeZone: TZ });
    expect(doses).toHaveLength(0);
  });
});
