// Kilo Code CLI over ACP; spawns the local `kilo` binary (`kilo acp`) and uses the
// person's own signed-in kilo account — no API key needed, free models stream cleanly.
import { createAcpDriver, type AcpSupport } from "./acp/core.ts";
import type { ModelCatalog } from "../contracts.ts";

const NO_MODELS: ModelCatalog = { default: "", options: [] };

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
  resolveModels: async () => NO_MODELS,
};

export const KilocodeDriver = createAcpDriver(support);
