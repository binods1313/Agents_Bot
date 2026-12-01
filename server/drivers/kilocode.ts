// Kilo Code CLI over ACP; spawns the local `kilo` binary (`kilo acp`) and uses the
// person's own signed-in kilo account — no API key needed, free models stream cleanly.
import { spawn, type ChildProcess } from "node:child_process";
import { createAcpDriver, type AcpSupport } from "./acp/core.ts";
import type { ModelCatalog } from "../contracts.ts";

const NO_MODELS: ModelCatalog = { default: "", options: [] };

// Free models confirmed working over `kilo acp` (session/prompt <15s, streams cleanly).
const WORKING_FREE_MODELS = new Set([
  "openrouter/nvidia/nemotron-3.5-lightning:free",
]);

// Free models probed and rejected — never expose them.
const DEAD_FREE_MODELS = new Set([
  "kilo/reflection/beam-free",
  "beam-free",
  "reflection/beam-free",
  "kilo/google/gemini-3-pro-image",
  "kilo/google/gemini-3.6-flash",
  "xai/grok-4.20-0309-non-reasoning",
  "xai/grok-4.6",
  "google/gemini-3.6-flash",
  "kilo/baidu/ernie-5.5-flash-preview:free",
  "kilo/nvidia/nemotron-3.5-super-vl:free",
]);

async function readLine(stream: NodeJS.ReadableStream, timeoutMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    let data = "";
    const timer = setTimeout(() => resolve(null), timeoutMs);
    stream.on("data", (chunk) => {
      data += chunk.toString();
      const nl = data.indexOf("\n");
      if (nl >= 0) {
        clearTimeout(timer);
        resolve(data.slice(0, nl));
        data = data.slice(nl + 1);
        stream.removeAllListeners("data");
      }
    });
    stream.on("end", () => clearTimeout(timer));
  });
}

async function resolveKilocodeModels(): Promise<ModelCatalog> {
  const kiloBin = process.env.KILO_BIN ?? "kilo";
  let proc: ChildProcess | null = null;
  let spawnFailed = false;
  try {
    proc = spawn(kiloBin, ["acp"], {
      stdio: ["pipe", "pipe", "pipe"],
      env: process.env,
    });
    const child = proc;
    if (child) {
      child.on("error", () => {
        spawnFailed = true;
        child.kill();
        proc = null;
      });
    }
  } catch {
    return { default: "", options: [] };
  }

  if (!proc || !proc.stdout || !proc.stdin) {
    return { default: "", options: [] };
  }
  const { stdout, stdin } = proc;

  let models: string[] = [];

  const send = (method: string, params: Record<string, unknown>, id: number) => {
    if (spawnFailed) return;
    const msg = JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";
    stdin.write(msg);
  };

  const waitForResponse = async (id: number, timeoutMs: number): Promise<string | null> => {
    if (spawnFailed) return null;
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline && !spawnFailed) {
      const line = await readLine(stdout, Math.max(100, deadline - Date.now()));
      if (!line) break;
      try {
        const msg = JSON.parse(line);
        if (msg.id === id) return line;
      } catch {}
    }
    return null;
  };

  try {
    // 1. initialize
    send("initialize", { protocolVersion: 1, clientCapabilities: {} }, 1);
    await waitForResponse(1, 3000);

    // 2. authenticate (kilo acp requires this before session/new answers)
    send("authenticate", { methodId: "kilo-login" }, 2);
    await waitForResponse(2, 3000);

    // 3. session/new — returns configOptions with model list (can take ~20s)
    send("session/new", { cwd: "", mcpServers: [] }, 3);
    const line = await waitForResponse(3, 25000);

    if (line) {
      try {
        const msg = JSON.parse(line);
        if (msg.result) {
          for (const co of msg.result.configOptions ?? []) {
            if (co.id === "model") {
              for (const option of co.options ?? []) {
                const mid = option.value as string | undefined;
                if (mid && !DEAD_FREE_MODELS.has(mid) && WORKING_FREE_MODELS.has(mid)) {
                  models.push(mid);
                }
              }
              break;
            }
          }
        }
      } catch {}
    }
  } catch {}
  finally {
    proc?.kill();
  }

  const options = models.map((id) => ({ id, label: id.split("/").pop() ?? id, provider: "kilocode" }));
  const defaultId = options[0]?.id ?? "";
  return { default: defaultId, options };
}

const support: AcpSupport = {
  driverKind: "kilocode",
  displayName: "Kilocode",
  access: "custom",
  models: NO_MODELS,
  defaultCli: "kilo",
  nativeSource: "kilocode.acp",
  loginNote: "Run `kilo auth login` in the terminal to sign in",
  spawnArgs: () => ["acp"],
  selectModel: { configId: "model", agentDefault: "kilo/default", allowLegacy: true },
  modelVariants: true,
  pickAuthMethod: (authMethods) => authMethods.find((m) => m.id === "kilo-login")?.id ?? null,
  authFailure: "continue",
  isAuthenticated: () => true,
  resolveModels: resolveKilocodeModels,
};

export const KilocodeDriver = createAcpDriver(support);
