import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import { HiveCommitQueue, settleHiveCommitQueues, defaultHiveGit } from "./hive-commit-queue.ts";

describe("HiveCommitQueue", () => {
  afterEach(async () => {
    await settleHiveCommitQueues(2000);
  });

  it("commits changed files into a git repo", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hive-test-"));
    await defaultHiveGit(dir, ["init", "-q"]);
    await defaultHiveGit(dir, ["config", "user.email", "test@hive.local"]);
    await defaultHiveGit(dir, ["config", "user.name", "Hive Test"]);
    await defaultHiveGit(dir, ["commit", "--allow-empty", "-m", "init", "--no-gpg-sign"]);

    const q = new HiveCommitQueue({ root: dir, windowMs: 0 });
    writeFileSync(join(dir, "note.md"), "hello", "utf8");
    q.markChanged();
    const ok = await q.flush(8000);
    expect(ok).toBe(true);

    const log = await defaultHiveGit(dir, ["log", "--oneline", "-3"]);
    expect(log.ok).toBe(true);
    expect(log.out).toContain("hive:");
  });

  it("skips commit when nothing actually changed", async () => {
    const dir = mkdtempSync(join(tmpdir(), "hive-test-"));
    await defaultHiveGit(dir, ["init", "-q"]);
    await defaultHiveGit(dir, ["config", "user.email", "test@hive.local"]);
    await defaultHiveGit(dir, ["config", "user.name", "Hive Test"]);
    await defaultHiveGit(dir, ["commit", "--allow-empty", "-m", "init", "--no-gpg-sign"]);

    const q = new HiveCommitQueue({ root: dir, windowMs: 0 });
    q.markChanged();
    const ok = await q.flush(5000);
    expect(ok).toBe(true);
    const log = await defaultHiveGit(dir, ["log", "--oneline", "-3"]);
    expect(log.out.trim().split(/\r?\n/).length).toBe(1);
  });
});
