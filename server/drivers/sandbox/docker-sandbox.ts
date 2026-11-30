// Docker sandbox provider. Runs commands in a container started from a base
// image, using the `docker` CLI on the host. Degrades to a clear error when the
// CLI is missing or the daemon is stopped (checked by the factory and lazily at
// provision time). Ported from Rakazo's DockerSandboxProvider (Apache-2.0).
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import type { SandboxCapabilities, SandboxComputerRef, SandboxExecRequest, SandboxExecResult, SandboxProvider } from "./providers.ts";

const DOCKER = "docker";
const DEFAULT_IMAGE = process.env.SANDBOX_DOCKER_IMAGE ?? "node:20-slim";
const EXEC_TIMEOUT_MS = 60_000;

/** True when `docker version` answers, so the factory can mark availability. */
export function dockerCliAvailable(): boolean {
  const probe = spawnSync(DOCKER, ["version", "--format", "{{.Server.Version}}"], {
    encoding: "utf8",
    timeout: 8_000,
    windowsHide: true,
  });
  return probe.status === 0 && Boolean(probe.stdout?.trim());
}

export class DockerSandboxProvider implements SandboxProvider {
  readonly id = "docker";

  private readonly image: string;
  private readonly dockerBinary: string;

  constructor(image: string = DEFAULT_IMAGE, dockerBinary: string = DOCKER) {
    this.image = image;
    this.dockerBinary = dockerBinary;
  }

  describe(): SandboxCapabilities {
    return { graphical: false, pty: true, persistentHome: true };
  }

  private run(args: string[], signal?: AbortSignal): Promise<{ code: number; stdout: string; stderr: string }> {
    return new Promise((resolve) => {
      const child = spawn(this.dockerBinary, args, { windowsHide: true });
      let stdout = "", stderr = "";
      child.stdout.on("data", (chunk: Buffer) => { stdout += chunk; });
      child.stderr.on("data", (chunk: Buffer) => { stderr += chunk; });
      const abort = () => { child.kill("SIGTERM"); };
      signal?.addEventListener("abort", abort, { once: true });
      child.on("close", (code: number | null) => {
        signal?.removeEventListener("abort", abort);
        resolve({ code: code ?? 1, stdout, stderr });
      });
    });
  }

  async provision(request: { botId: string; homePath?: string }): Promise<SandboxComputerRef> {
    const name = `omb-sandbox-${request.botId}-${randomUUID().slice(0, 8)}`;
    // Start a long-running container with a sleep loop so `exec` can target it.
    const mountedHome = request.homePath ? ["-v", `${request.homePath}:/workspace`] : [];
    const start = await this.run([
      "run", "-d", "--name", name,
      ...mountedHome,
      this.image,
      "sh", "-c", "while true; do sleep 3600; done",
    ]);
    if (start.code !== 0) {
      throw new Error(`Docker sandbox start failed: ${start.stderr.trim() || `exit ${start.code}`}`);
    }
    return { id: name, kind: "docker", providerRef: name, botId: request.botId };
  }

  async isRunning(computer: SandboxComputerRef): Promise<boolean> {
    const inspect = await this.run(["inspect", "--format", "{{.State.Running}}", computer.providerRef]);
    return inspect.code === 0 && inspect.stdout.trim() === "true";
  }

  async stop(computer: SandboxComputerRef): Promise<void> {
    await this.run(["rm", "-f", computer.providerRef]);
  }

  async execute(computer: SandboxComputerRef, request: SandboxExecRequest, signal?: AbortSignal): Promise<SandboxExecResult> {
    const args = ["exec", computer.providerRef];
    if (request.cwd) args.push("--workdir", request.cwd);
    args.push(...request.argv);
    const { code, stdout, stderr } = await this.run(args, signal);
    if (code === 0) return { stdout, stderr, code };
    return { stdout, stderr, code, timedOut: signal?.aborted === true };
  }

  async dispose(): Promise<void> {
    // Container lifecycle is owned by the computer layer; nothing to hold.
  }
}

export { EXEC_TIMEOUT_MS };
