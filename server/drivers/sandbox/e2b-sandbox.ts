// E2B sandbox provider (Rakazo port, Apache-2.0). The E2B SDK is loaded lazily
// only when the provider is used; a missing E2B_API_KEY is handled by the
// factory (NoneSandboxProvider). Commands run through the sandbox's process API.
import type { SandboxCapabilities, SandboxComputerRef, SandboxExecRequest, SandboxExecResult, SandboxProvider } from "./providers.ts";

export class E2BSandboxProvider implements SandboxProvider {
  readonly id = "e2b";

  private readonly apiKey: string;
  private readonly template: string | undefined;
  private sdk: Promise<typeof import("@e2b/desktop")> | null = null;

  constructor(apiKey: string, template: string | undefined) {
    this.apiKey = apiKey;
    this.template = template;
  }

  private ensureSdk() {
    if (!this.sdk) this.sdk = import("@e2b/desktop").catch(() => { throw new Error("E2B SDK is not installed (@e2b/desktop)."); });
    return this.sdk;
  }

  describe(): SandboxCapabilities {
    return { graphical: false, pty: true, persistentHome: true };
  }

  async provision(request: { botId: string; homePath?: string }): Promise<SandboxComputerRef> {
    const sdk = await this.ensureSdk();
    // Create the sandbox lazily; a missing template keeps the default E2B one.
    const created = await sdk.Sandbox.create(this.template ?? "default", { apiKey: this.apiKey });
    return { id: created.sandboxId, kind: "e2b", providerRef: created.sandboxId, botId: request.botId };
  }

  async isRunning(computer: SandboxComputerRef): Promise<boolean> {
    const sdk = await this.ensureSdk();
    const info = await sdk.Sandbox.getInfo(computer.providerRef, { apiKey: this.apiKey });
    return info.state === "running";
  }

  async stop(computer: SandboxComputerRef): Promise<void> {
    const sdk = await this.ensureSdk();
    await sdk.Sandbox.kill(computer.providerRef, { apiKey: this.apiKey });
  }

  async execute(computer: SandboxComputerRef, request: SandboxExecRequest): Promise<SandboxExecResult> {
    const sdk = await this.ensureSdk();
    const sbx = await sdk.Sandbox.connect(computer.providerRef, { apiKey: this.apiKey });
    const result = await sbx.process.exec(request.argv, {
      ...(request.cwd ? { cwd: request.cwd } : {}),
      ...(request.timeoutMs ? { timeout: request.timeoutMs } : {}),
    });
    return { stdout: result.stdout, stderr: result.stderr, code: result.exitCode };
  }

  async dispose(): Promise<void> {
    this.sdk = null;
  }
}
