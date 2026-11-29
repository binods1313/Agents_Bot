import { describe, expect, it } from "vitest";
import { BreakerAlerts } from "./breaker-alerts.ts";

describe("BreakerAlerts", () => {
  it("keeps the newest alerts first, bounded to the cap", () => {
    const buf = new BreakerAlerts();
    for (let i = 0; i < 250; i++) {
      buf.push({ kind: "breaker", id: `b-${i}`, at: 1000 + i, level: "constrained", reason: "spend" });
    }
    const list = buf.list(50);
    expect(list).toHaveLength(50);
    expect(list[0].id).toBe("b-249");
    expect(list[49].id).toBe("b-200");
  });

  it("lists a bounded number even when fewer exist", () => {
    const buf = new BreakerAlerts();
    buf.push({ kind: "breaker", id: "a", at: 1, level: "steering", reason: "repeat_loop" });
    buf.push({ kind: "breaker", id: "b", at: 2, level: "constrained", reason: "spend" });
    expect(buf.list(10).map((alert) => alert.id)).toEqual(["b", "a"]);
    expect(buf.list(1).map((alert) => alert.id)).toEqual(["b"]);
  });

  it("can be cleared", () => {
    const buf = new BreakerAlerts();
    buf.push({ kind: "breaker", id: "a", at: 1, level: "steering", reason: "x" });
    buf.clear();
    expect(buf.list()).toEqual([]);
  });
});
