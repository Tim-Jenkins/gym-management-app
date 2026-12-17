import { describe, expect, it } from "vitest";
import { signedInMemberId } from "./model";

describe("signedInMemberId", () => {
  it("reads a member id from the sign-in cookie", () => {
    const id = "5f0c7a0e-3b8e-4f8e-9a51-6f3d2c1b0a99";
    expect(signedInMemberId(id)).toBe(id);
  });

  it("treats a missing cookie as signed out", () => {
    expect(signedInMemberId(undefined)).toBeUndefined();
  });

  it("treats a cookie that is not a member id as signed out", () => {
    expect(signedInMemberId("not-a-member-id")).toBeUndefined();
    expect(signedInMemberId("")).toBeUndefined();
  });
});
