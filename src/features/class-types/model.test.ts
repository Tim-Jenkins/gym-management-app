import { describe, expect, it } from "vitest";
import { ClassType, findByName, parseNewClassType, sortByName } from "./model";

const DURATION_ERROR = "Enter the duration as a whole number of minutes above zero";
const CAPACITY_ERROR = "Enter the capacity as a whole number of places above zero";

function classType(name: string, id: string): ClassType {
  return ClassType.parse({
    id,
    name,
    defaultDurationMinutes: 45,
    defaultCapacity: 20,
    createdAt: "2026-01-01T00:00:00.000Z",
  });
}

describe("parseNewClassType", () => {
  it("trims the name and reads form text as whole numbers", () => {
    expect(parseNewClassType({ name: "  Spin ", defaultDurationMinutes: " 45 ", defaultCapacity: "20" })).toEqual({
      ok: true,
      value: { name: "Spin", defaultDurationMinutes: 45, defaultCapacity: 20 },
    });
  });

  it("explains that a name with a NUL character can't be stored, instead of failing", () => {
    expect(parseNewClassType({ name: "Sp\u0000in", defaultDurationMinutes: "45", defaultCapacity: "20" })).toEqual({
      ok: false,
      fieldErrors: { name: "Remove the hidden character from the name" },
    });
  });

  it("reports one message per invalid field", () => {
    expect(parseNewClassType({ name: "   ", defaultDurationMinutes: "0", defaultCapacity: "2.5" })).toEqual({
      ok: false,
      fieldErrors: { name: "Enter the class type's name", defaultDurationMinutes: DURATION_ERROR, defaultCapacity: CAPACITY_ERROR },
    });
  });

  it.each(["", "abc", "-5", "0", "1.5", "Infinity", "0x10", "0b11", "1e2", "+30", "30.0", "1,000", null])("rejects %j as a duration or capacity", (value) => {
    expect(parseNewClassType({ name: "Yoga", defaultDurationMinutes: value, defaultCapacity: value })).toEqual({
      ok: false,
      fieldErrors: { defaultDurationMinutes: DURATION_ERROR, defaultCapacity: CAPACITY_ERROR },
    });
  });

  it("accepts a 60-character name and explains why a longer one is rejected", () => {
    expect(parseNewClassType({ name: "A".repeat(60), defaultDurationMinutes: "30", defaultCapacity: "8" }).ok).toBe(true);
    expect(parseNewClassType({ name: "A".repeat(61), defaultDurationMinutes: "30", defaultCapacity: "8" })).toEqual({
      ok: false,
      fieldErrors: { name: "Keep the name to 60 characters or fewer" },
    });
  });
});

describe("findByName", () => {
  const existing = [classType("Spin", "6f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f")];

  it("matches names whatever their case or surrounding spaces", () => {
    expect(findByName(existing, " SPIN ")?.name).toBe("Spin");
  });

  it("finds nothing for a different name", () => {
    expect(findByName(existing, "Spinning")).toBeUndefined();
  });
});

describe("sortByName", () => {
  it("lists class types A to Z regardless of case", () => {
    const yoga = classType("Yoga", "6f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f");
    const barre = classType("barre", "7f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f");
    const spin = classType("Spin", "8f1c1f2e-8a5b-4c1d-9e2f-0a1b2c3d4e5f");
    expect(sortByName([yoga, barre, spin]).map((c) => c.name)).toEqual(["barre", "Spin", "Yoga"]);
  });
});
