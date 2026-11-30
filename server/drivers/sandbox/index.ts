// Sandbox computer providers for the OpenMausBot driver registry. Ported from
// Rakazo (Apache-2.0). Each provider adapts one backend (Docker, E2B, Daytona);
// the factory degrades to an unavailable None provider when its prerequisite is
// missing, so the harness never crashes on configuration gaps.
export { createSandboxProvider, sandboxProviderSnapshots, SANDBOX_KINDS } from "./factory.ts";
export type { SandboxEnv, SandboxKind, SandboxProviderSnapshot } from "./factory.ts";
export { DockerSandboxProvider, dockerCliAvailable } from "./docker-sandbox.ts";
export { E2BSandboxProvider } from "./e2b-sandbox.ts";
export { DaytonaSandboxProvider } from "./daytona-sandbox.ts";
export { NoneSandboxProvider, noneSandboxMessage } from "./none-sandbox.ts";
export type { SandboxProvider, SandboxCapabilities, SandboxComputerRef, SandboxExecRequest, SandboxExecResult, SandboxProviderOptions } from "./providers.ts";
