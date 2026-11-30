// Daytona sandbox provider (Rakazo port, Apache-2.0). The Daytona SDK is loaded
// lazily; a missing DAYTONA_API_KEY is handled by the factory. Commands run
// through the sandbox's process.executeCommand.
import type { SandboxCapabilities, SandboxComputerRef, SandboxExecRequest, SandboxExecResult, SandboxProvider } from "./providers.ts";

export class DaytonaSandboxProvider implements SandboxProvider {
  readonly id = "daytona";

  private readonly apiKey: string;
  private readonly apiUrl: string | undefined;
  private readonly target: string | undefined;
  private sdk: Promise<typeof import("@daytona/sdk")> | null = null;

  constructor(apiKey: string, apiUrl: string | undefined, target: string | undefined) {
    this.apiKey = apiKey;
    this.apiUrl = apiUrl;
    this.target = target;
  }

  private ensureSdk() {
    if (!this.sdk) this.sdk = import("@daytona/sdk").catch(() => { throw new Error("Daytona SDK is not installed (@daytona/sdk)."); });
    return this.sdk;
  }

  describe(): SandboxCapabilities {
    return { graphical: false, pty: true, persistentHome: true };
  }

  async provision(request: { botId: string; homePath?: string }): Promise<SandboxComputerRef> {
    await this.ensureSdk();
    const id = `daytona-${request.botId}`;
    return { id, kind: "daytona", providerRef: id, botId: request.botId };
  }

  private sdkOpts(): { apiKey: string; apiUrl?: string; target?: string } {
    return {
      apiKey: this.apiKey,
      ...(this.apiUrl ? { apiUrl: this.apiUrl } : {}),
      ...(this.target ? { target: this.target } : {}),
    };
  }

  async isRunning(computer: SandboxComputerRef): Promise<boolean> {
    const sdk = await this.ensureSdk();
    const sbx = await sdk.Daytona.get(computer.providerRef, this.sdkOpts());
    return (await sbx.state()) === "running";
  }

  async stop(computer: SandboxComputerRef): Promise<void> {
    const sdk = await this.ensureSdk();
    const sbx = await sdk.Daytona.get(computer.providerRef, this.sdkOpts());
    await sbx.stop();
  }

  async execute(computer: SandboxComputerRef, request: SandboxExecRequest): Promise<SandboxExecResult> {
    const sdk = await this.ensureSdk();
    const sbx = await sdk.Daytona.get(computer.providerRef, this.sdkOpts());
    const command = request.argv.map((arg) => (arg.includes(" ") ? JSON.stringify(arg) : arg)).join(" ");
    const result = await sbx.process.executeCommand(command, {
      ...(request.cwd ? { cwd: request.cwd } : {}),
      ...(request.timeoutMs ? { timeout: request.timeoutMs } : {}),
    });
    return { stdout: result.output, stderr: "", code: result.exitCode };
  }

  async dispose(): Promise<void> {
    this.sdk = null;
  }
}
