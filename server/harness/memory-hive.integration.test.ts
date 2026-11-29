import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Guardrails } from "./guardrails.ts";

// Re-assigned in beforeAll after vi.resetModules() so every module below shares
// one registry (workspace's hive-trigger must be the same instance we wire).
let hive: typeof import("./hive-commit-queue.ts");
let gr: typeof import("./guardrails.ts");
let trg: typeof import("./hive-trigger.ts");

async function git(args: string[], cwd: string) {
  const r = await hive.defaultHiveGit(cwd, args);
  if (!r.ok) throw new Error(`git ${args.join(" ")} failed: ${r.err}`);
  return r;
}

async function commitCount(dir: string): Promise<number> {
  const r = await git(["log", "--oneline"], dir);
  return r.out.trim().split(/\r?\n/).filter(Boolean).length;
}

describe("memory writes trigger the hive commit queue (Phase 2c)", () => {
  let dataDir: string;
  let guardrails: Guardrails;
  let ws: typeof import("../workspace.ts");
  let store: typeof import("../memory-store.ts");
  let marks = 0;

  beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), "omb-hive-int-"));

    // workspace.ts / memory-store.ts capture DATA_DIR at import time. The worker
    // may already have evaluated server/config.ts (cached DATA_DIR), so reset the
    // module registry, then point OMB_DATA_DIR at the temp repo and load every
    // module here fresh (one shared registry).
    vi.resetModules();
    process.env.OMB_DATA_DIR = dataDir;
    hive = await import("./hive-commit-queue.ts");
    gr = await import("./guardrails.ts");
    trg = await import("./hive-trigger.ts");
    ws = await import("../workspace.ts");
    store = await import("../memory-store.ts");

    await git(["init", "-q"], dataDir);
    await git(["config", "user.email", "test@hive.local"], dataDir);
    await git(["config", "user.name", "Hive Test"], dataDir);
    await git(["commit", "--allow-empty", "-m", "init", "--no-gpg-sign"], dataDir);

    guardrails = new gr.Guardrails({ log: () => {} });
    guardrails.connectHive(dataDir);
    // Wire exactly what index.ts wires, with a counter to observe firing.
    trg.setHiveCommitTrigger(() => {
      marks += 1;
      guardrails.markHiveChanged();
    });
  });

  afterAll(async () => {
    await hive.settleHiveCommitQueues(2000);
    delete process.env.OMB_DATA_DIR;
    // message-db may hold sqlite handles open; best-effort cleanup.
    try {
      rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    } catch {
      /* left for the OS temp pruner */
    }
  });

  it("commits a MEMORY.md write into DATA_DIR", async () => {
    marks = 0;
    const before = await commitCount(dataDir);
    ws.writeMemoryFile("bot-1", "# memory\nfact: alpha\n");
    expect(marks).toBeGreaterThan(0);
    expect(await guardrails.flushHive(8000)).toBe(true);
    expect(await commitCount(dataDir)).toBe(before + 1);
    const files = await git(["ls-files"], dataDir);
    expect(files.out).toContain("MEMORY.md");
    // The memory write is committed; ignore live sqlite journal churn
    // (messages.db-*), which is not a memory file.
    const status = await git(["status", "--porcelain"], dataDir);
    expect(status.out).not.toContain("workspaces/");
  });

  it("does not mark on read-only operations", async () => {
    marks = 0;
    ws.readMemoryText(join(ws.workspaceDir("bot-1"), "MEMORY.md"));
    ws.readMemoryTopic("bot-1", "topics.md");
    store.readMemoryDoc("bot-1", "MEMORY.md");
    expect(marks).toBe(0);
  });

  it("does not mark when a write fails", async () => {
    marks = 0;
    // Over MEMORY_FILE_MAX_BYTES → MemoryStoreError thrown before any write or trigger.
    expect(() => store.writeMemoryDoc("bot-2", "memory/topics.md", "x".repeat(2_000_000))).toThrow();
    expect(marks).toBe(0);
  });

  it("commits a thread-notes doc write (memory-store path)", async () => {
    marks = 0;
    const before = await commitCount(dataDir);
    store.writeMemoryDoc("bot-1", "memory/threads/thr_1.md", "note: landed\n");
    expect(marks).toBeGreaterThan(0);
    expect(await guardrails.flushHive(8000)).toBe(true);
    expect(await commitCount(dataDir)).toBe(before + 1);
    const files = await git(["ls-files"], dataDir);
    expect(files.out).toContain("threads/thr_1.md");
  });
});
