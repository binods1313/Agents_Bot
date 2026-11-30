// The unavailable sandbox provider. It answers every call with a clear error so
// a bot that reaches for an unconfigured sandbox sees a readable failure instead
// of a crash. This mirrors Rakazo's NoneSandboxProvider.
import type { SandboxCapabilities, SandboxComputerRef, SandboxExecRequest, SandboxExecResult, SandboxProvider } from "./providers.ts";

const UNAVAILABLE_CAPABILITIES: SandboxCapabilities = { graphical: false, pty: false, persistentHome: false };

export class NoneSandboxProvider implements SandboxProvider {
  readonly id = "none";
  private readonly message: string;

  constructor(message = "The sandbox provider is not configured.") {
    this.message = message;
  }

  describe(): SandboxCapabilities {
    return UNAVAILABLE_CAPABILITIES;
  }

  private fail(): never {
    throw new Error(this.message);
  }

  provision(_request: { botId: string; homePath?: string }): Promise<SandboxComputerRef> {
    return Promise.reject(new Error(this.message));
  }

  isRunning(_computer: SandboxComputerRef): Promise<boolean> {
    return Promise.reject(new Error(this.message));
  }

  stop(_computer: SandboxComputerRef): Promise<void> {
    return Promise.reject(new Error(this.message));
  }

  execute(_computer: SandboxComputerRef, _request: SandboxExecRequest): Promise<SandboxExecResult> {
    return Promise.reject(new Error(this.message));
  }

  async dispose(): Promise<void> {
    this.fail();
  }
}

/** The message a missing prerequisite produces, for a status line. */
export function noneSandboxMessage(prerequisite: string): string {
  return `Sandbox unavailable: ${prerequisite}.`;
}
