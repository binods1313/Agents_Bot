import { describe, expect, it } from "vitest";
import { autoVerdict } from "./auto-approve.ts";
import { gateApprovalMode } from "./approval-mode-gate.ts";

describe("gateApprovalMode", () => {
  it("holds when there is no verdict or no grant", () => {
    expect(gateApprovalMode(null)).toBe("hold");
    expect(gateApprovalMode({ approve: null, source: "no-grant" })).toBe("hold");
    expect(gateApprovalMode({ approve: null, source: "native-approval" })).toBe("hold");
    expect(gateApprovalMode({ approve: null, source: "explicit-approval-block" })).toBe("hold");
  });

  it("approves only on an explicit approve", () => {
    expect(gateApprovalMode({ approve: "approved Bash (full access)", source: "full-access" })).toBe("approve");
    expect(gateApprovalMode({ approve: "approved Bash (saved command)", source: "command-allowlist" })).toBe("approve");
  });

  it("denies when the mode forbids the action, even with a stray approve present", () => {
    const deny = { approve: null as string | null, source: "plan-readonly" as const, deny: "x" };
    expect(gateApprovalMode(deny)).toBe("deny");
    expect(gateApprovalMode({ ...deny, approve: "granted" })).toBe("deny");
  });

  it("turn-gating: Plan resolves to a deny, Ask holds, Full approves, through the real verdict path", () => {
    expect(gateApprovalMode(autoVerdict("plan", "Bash"))).toBe("deny");
    expect(gateApprovalMode(autoVerdict("plan", "Bash", { commandAllowed: true }))).toBe("deny");
    expect(gateApprovalMode(autoVerdict("ask", "Bash"))).toBe("hold");
    expect(gateApprovalMode(autoVerdict("edits", "Bash"))).toBe("hold");
    expect(gateApprovalMode(autoVerdict("auto", "Bash"))).toBe("hold");
    expect(gateApprovalMode(autoVerdict("full", "Bash"))).toBe("approve");
  });
});
