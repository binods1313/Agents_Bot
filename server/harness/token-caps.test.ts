import { describe, it, expect } from "vitest";
import { MAX_AGENT_TOKEN_CAP, overLimits, validTokenCap } from "./token-caps.ts";

describe("token-caps", () => {
  it("exposes the accepted ceiling", () => {
    expect(MAX_AGENT_TOKEN_CAP).toBe(10_000_000_000);
  });

  it("reports over-limit", () => {
    expect(overLimits({ cap: 1000, used: 1500 })).toMatch(/over token cap/);
    expect(overLimits({ cap: 1000, used: 999 })).toBeUndefined();
    expect(overLimits(null)).toBeUndefined();
    expect(overLimits({ cap: 0, used: 50 })).toBeUndefined();
  });

  it("validates caps against the ceiling", () => {
    expect(validTokenCap(1000)).toBe(true);
    expect(validTokenCap(MAX_AGENT_TOKEN_CAP)).toBe(true);
    expect(validTokenCap(MAX_AGENT_TOKEN_CAP + 1)).toBe(false);
    expect(validTokenCap(0)).toBe(false);
    expect(validTokenCap(-1)).toBe(false);
    expect(validTokenCap(Infinity)).toBe(false);
  });
});
