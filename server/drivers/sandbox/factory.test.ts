import { describe, expect, it } from "vitest";
import { createSandboxProvider, sandboxProviderSnapshots } from "./factory.ts";
import { NoneSandboxProvider } from "./none-sandbox.ts";
import { DockerSandboxProvider } from "./docker-sandbox.ts";
import { E2BSandboxProvider } from "./e2b-sandbox.ts";
import { DaytonaSandboxProvider } from "./daytona-sandbox.ts";

describe("createSandboxProvider", () => {
  it("returns an unavailable None provider for an unknown kind", () => {
    const { provider, snapshot } = createSandboxProvider("flying-saucer");
    expect(provider).toBeInstanceOf(NoneSandboxProvider);
    expect(snapshot).toMatchObject({ kind: "none", available: false });
  });

  it("e2b degrades to unavailable without E2B_API_KEY", () => {
    const { provider, snapshot } = createSandboxProvider("e2b", {});
    expect(provider).toBeInstanceOf(NoneSandboxProvider);
    expect(snapshot).toMatchObject({ kind: "e2b", available: false, reason: expect.stringContaining("E2B_API_KEY") });
  });

  it("e2b is available when E2B_API_KEY is provided", () => {
    const { provider, snapshot } = createSandboxProvider("e2b", { e2bApiKey: "sk-test" });
    expect(provider).toBeInstanceOf(E2BSandboxProvider);
    expect(snapshot).toMatchObject({ kind: "e2b", available: true });
  });

  it("daytona degrades to unavailable without DAYTONA_API_KEY", () => {
    const { provider, snapshot } = createSandboxProvider("daytona", {});
    expect(provider).toBeInstanceOf(NoneSandboxProvider);
    expect(snapshot).toMatchObject({ kind: "daytona", available: false, reason: expect.stringContaining("DAYTONA_API_KEY") });
  });

  it("daytona is available when DAYTONA_API_KEY is provided", () => {
    const { provider, snapshot } = createSandboxProvider("daytona", { daytonaApiKey: "da-test" });
    expect(provider).toBeInstanceOf(DaytonaSandboxProvider);
    expect(snapshot).toMatchObject({ kind: "daytona", available: true });
  });

  it("docker degrades to unavailable when no docker CLI/daemon is present, and is available when it is", () => {
    const { provider, snapshot } = createSandboxProvider("docker", {});
    // Both outcomes are valid depending on the host; assert consistency.
    if (snapshot.available) {
      expect(provider).toBeInstanceOf(DockerSandboxProvider);
    } else {
      expect(provider).toBeInstanceOf(NoneSandboxProvider);
      expect(snapshot.reason).toContain("docker");
    }
  });

  it("snapshots lists every kind without throwing", () => {
    const snapshots = sandboxProviderSnapshots({});
    expect(snapshots.map((s) => s.kind)).toEqual(["docker", "e2b", "daytona"]);
    for (const s of snapshots) expect(typeof s.available).toBe("boolean");
  });
});
