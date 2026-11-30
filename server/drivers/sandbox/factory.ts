// Sandbox computer providers, ported from Rakazo (Apache-2.0). Each provider
// adapts one sandbox backend (Docker, E2B, Daytona) to a minimal computer
// contract: provision/stop/execute against a named sandbox. Providers degrade
// gracefully to "unavailable" when their prerequisite (a CLI/service, or an API
// key) is missing, so the harness never crashes on configuration gaps.
import type { SandboxProvider } from "./providers.ts";
import { DockerSandboxProvider, dockerCliAvailable } from "./docker-sandbox.ts";
import { E2BSandboxProvider } from "./e2b-sandbox.ts";
import { DaytonaSandboxProvider } from "./daytona-sandbox.ts";
import { NoneSandboxProvider } from "./none-sandbox.ts";

export type { SandboxProvider, SandboxProviderOptions, SandboxCapabilities, SandboxComputerRef } from "./providers.ts";

/** The kinds a factory can create, with their availability reasons. */
export const SANDBOX_KINDS = ["docker", "e2b", "daytona"] as const;
export type SandboxKind = (typeof SANDBOX_KINDS)[number];

export interface SandboxProviderSnapshot {
  kind: SandboxKind | "none";
  available: boolean;
  reason?: string;
}

/** An available provider's runtime options. Missing envs make the factory return
 * `NoneSandboxProvider` (unavailable) instead of throwing. */
export interface SandboxEnv {
  dockerUrl?: string;
  supervisorUrl?: string;
  dockerImage?: string;
  e2bApiKey?: string;
  e2bTemplate?: string;
  daytonaApiKey?: string;
  daytonaApiUrl?: string;
  daytonaTarget?: string;
}

const envOf = (name: string): string | undefined => {
  const value = process.env[name];
  return value && value.trim() ? value.trim() : undefined;
};

/**
 * Build the provider for a kind, or an unavailable `None` provider when its
 * prerequisite is missing. Never throws for a missing key/service.
 */
export function createSandboxProvider(kind: string, env: SandboxEnv = {}): {
  provider: SandboxProvider;
  snapshot: SandboxProviderSnapshot;
} {
  if (kind === "docker") {
    // Docker Desktop itself is the prerequisite; a stopped service is caught
    // lazily at provision time, but a missing `docker` CLI is a hard no.
    if (!dockerCliAvailable()) {
      return { provider: new NoneSandboxProvider("Docker sandbox needs the `docker` CLI with a running daemon."), snapshot: { kind, available: false, reason: "docker CLI/daemon unavailable" } };
    }
    const image = env.dockerImage ?? envOf("SANDBOX_DOCKER_IMAGE");
    return { provider: new DockerSandboxProvider(image), snapshot: { kind, available: true } };
  }
  if (kind === "e2b") {
    const key = env.e2bApiKey ?? envOf("E2B_API_KEY");
    if (!key) {
      return { provider: new NoneSandboxProvider("E2B sandbox needs E2B_API_KEY."), snapshot: { kind, available: false, reason: "E2B_API_KEY missing" } };
    }
    return { provider: new E2BSandboxProvider(key, env.e2bTemplate ?? envOf("E2B_TEMPLATE")), snapshot: { kind, available: true } };
  }
  if (kind === "daytona") {
    const key = env.daytonaApiKey ?? envOf("DAYTONA_API_KEY");
    if (!key) {
      return { provider: new NoneSandboxProvider("Daytona sandbox needs DAYTONA_API_KEY."), snapshot: { kind, available: false, reason: "DAYTONA_API_KEY missing" } };
    }
    return {
      provider: new DaytonaSandboxProvider(key, env.daytonaApiUrl ?? envOf("DAYTONA_API_URL"), env.daytonaTarget ?? envOf("DAYTONA_TARGET")),
      snapshot: { kind, available: true },
    };
  }
  return { provider: new NoneSandboxProvider(`Unknown sandbox provider "${kind}".`), snapshot: { kind: "none", available: false, reason: `unknown kind ${kind}` } };
}

/** List every configured provider with its availability (for a status panel). */
export function sandboxProviderSnapshots(env: SandboxEnv = {}): SandboxProviderSnapshot[] {
  return SANDBOX_KINDS.map((kind) => createSandboxProvider(kind, env).snapshot);
}
