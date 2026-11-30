// The minimal computer contract a sandbox provider implements. Ported from
// Rakazo's SandboxProvider (Apache-2.0), trimmed to what OpenMausBot's driver
// registry needs: provision, stop and execute against a named sandbox, with a
// describe() for capabilities. Missing prerequisites are represented by
// NoneSandboxProvider, never by a throwing constructor.
export interface SandboxCapabilities {
  graphical: boolean;
  pty: boolean;
  persistentHome: boolean;
}

export interface SandboxComputerRef {
  id: string;
  kind: string;
  providerRef: string;
  botId?: string;
}

export interface SandboxExecRequest {
  /** argv with the command and its arguments. */
  argv: string[];
  /** Working directory inside the sandbox. */
  cwd?: string;
  timeoutMs?: number;
  env?: Record<string, string>;
}

export interface SandboxExecResult {
  stdout: string;
  stderr: string;
  code: number;
  timedOut?: boolean;
}

export interface SandboxProviderOptions {
  [name: string]: unknown;
}

export interface SandboxProvider {
  /** Stable provider id ("docker" | "e2b" | "daytona"). */
  readonly id: string;
  describe(): SandboxCapabilities;
  /** Allocate (or reconnect) a sandbox for a bot; returns its reference. */
  provision(request: { botId: string; homePath?: string }, signal?: AbortSignal): Promise<SandboxComputerRef>;
  /** True when the sandbox still exists and is running. */
  isRunning(computer: SandboxComputerRef): Promise<boolean>;
  /** Stop the sandbox (keeps disk when the backend allows). */
  stop(computer: SandboxComputerRef, signal?: AbortSignal): Promise<void>;
  /** Run a command inside the sandbox and wait for it to finish. */
  execute(computer: SandboxComputerRef, request: SandboxExecRequest, signal?: AbortSignal): Promise<SandboxExecResult>;
  /** Dispose any local handles. */
  dispose?(): Promise<void>;
}
