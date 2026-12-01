// Kilo Code CLI over ACP; spawns the local `kilo` binary (`kilo acp`) and uses the
// person's own signed-in kilo account — no API key needed, free models stream cleanly.
import { spawn } from "node:child_process";
import { createAcpDriver, type AcpSupport } from "./acp/core.ts";
import type { ModelCatalog } from "../contracts.ts";

const NO_MODELS: ModelCatalog = { default: "", options: [] };

// Dead free models that hang on session/prompt — never expose them.
const DEAD_FREE_MODELS = new Set([
  "kilo/reflection/beam-free",
  "beam-free",
  "reflection/beam-free",
]);

// Models confirmed working over `kilo acp` (stream cleanly, respond in <10s).
const WORKING_FREE_MODELS = new Set([
  "openrouter/nvidia/nemotron-3.5-lightning:free",
  "kilo/google/gemini-3-pro-image",
  "kilo/google/gemini-3.6-flash",
  "xai/grok-4.20-0309-non-reasoning",
  "xai/grok-4.6",
  "google/gemini-3.6-flash",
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
  const proc = spawn(kiloBin, ["acp"], {
    stdio: ["pipe", "pipe", "pipe"],
    env: process.env,
  });

  const send = (method: string, params: Record<string, unknown>, id: number) => {
    const msg = JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n";
    proc.stdin?.write(msg);
  };

  const drain = async (timeoutMs: number): Promise<string[]> => {
    const lines: string[] = [];
    while (true) {
      const line = await readLine(proc.stdout!, timeoutMs);
      if (!line) break;
      lines.push(line);
    }
    return lines;
  };

  let models: string[] = [];

  try {
    // 1. initialize
    send("initialize", { protocolVersion: 1, clientCapabilities: {} }, 1);
    await drain(3000);

    // 2. session/new — returns configOptions with model list
    send("session/new", { cwd: "", mcpServers: [] }, 2);
    const lines = await drain(10000);

    for (const line of lines) {
      try {
        const msg = JSON.parse(line);
        if (msg.id === 2 && msg.result) {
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
          break;
        }
      } catch {}
    }
  } catch {}
  finally {
    proc.kill();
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
