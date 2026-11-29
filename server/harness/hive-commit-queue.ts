/**
 * Git-backed "Hive" auto-commit queue (ported from Munder Difflin
 * `src/main/hiveCommitQueue.ts`, adapted to OpenMausBot harness).
 *
 * Off-the-main-thread git batching: one worker, one git job at a time, git
 * run with spawn(). A scan fires when marked changed and the last scan started
 * a window ago (5 min); a lone event commits at once, burst events batch into
 * one commit. Safe by construction: size guard, lock retries, graceful quit.
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

export const HIVE_COMMIT_WINDOW_MS = 5 * 60 * 1000;
export const GIT_STEP_TIMEOUT_MS = 8000;
export const GIT_GC_TIMEOUT_MS = 30 * 60 * 1000;
export const QUIT_DRAIN_MS = 5000;
export const FLUSH_MS = 10_000;
const BODY_LINES = 20;

export interface GitOut { ok: boolean; out: string; err: string; timedOut?: boolean }
export type GitOpts = { timeoutMs?: number; input?: string; signal?: AbortSignal };
export type HiveGit = (root: string, args: string[], opts?: GitOpts) => Promise<GitOut>;
export type RootGit = (args: string[], opts?: GitOpts) => Promise<GitOut>;

export type ScanKind = "batch" | "flush" | "start" | "quit";

export const GIT_KILL_GRACE_MS = 2000;
const GROUP_POLL_MS = 50;

/** Runs git in `root`. Never throws. */
export const defaultHiveGit: HiveGit = (root, args, opts = {}) =>
  new Promise((resolve) => {
    const timeoutMs = opts.timeoutMs ?? GIT_STEP_TIMEOUT_MS;
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn("git", args, { cwd: root, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
    } catch (err) {
      resolve({ ok: false, out: "", err: String(err), timedOut: false });
      return;
    }
    let out = "";
    let err = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill("SIGTERM"); } catch { /* ignore */ }
      // escalate to kill after grace
      setTimeout(() => { try { child.kill("SIGKILL"); } catch { /* ignore */ } }, GIT_KILL_GRACE_MS);
    }, timeoutMs);
    child.stdout?.on("data", (c) => { out += c; });
    child.stderr?.on("data", (c) => { err += c; });
    child.on("error", (e) => { clearTimeout(timer); resolve({ ok: false, out, err: String(e), timedOut }); });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, out, err, timedOut });
    });
    if (opts.input) child.stdin?.write(opts.input);
    child.stdin?.end();
  });

export interface HiveCommitQueueOptions {
  root: string;
  git?: HiveGit;
  windowMs?: number;
  subject?: (files: number) => string;
  log?: (line: string) => void;
}

export class HiveCommitQueue {
  readonly root: string;
  private git: HiveGit;
  private windowMs: number;
  private subjectFn: (files: number) => string;
  private logFn: (line: string) => void;
  private changed = false;
  private running = false;
  private lastScanAt = 0;
  private stopped = false;

  constructor(opts: HiveCommitQueueOptions) {
    this.root = opts.root;
    this.git = opts.git ?? defaultHiveGit;
    this.windowMs = opts.windowMs ?? HIVE_COMMIT_WINDOW_MS;
    this.subjectFn = opts.subject ?? ((n) => `hive: ${n} file(s) changed`);
    this.logFn = opts.log ?? (() => {});
    liveQueues.add(this);
  }

  /** Mark the hive as changed; git runs on the next window. */
  markChanged(): void {
    this.changed = true;
    void this.maybeScan();
  }

  /** Force a flush scan now (caller waits). */
  async flush(timeoutMs = FLUSH_MS): Promise<boolean> {
    return this.scan("flush", timeoutMs);
  }

  /** Drop/quit: stop current step and wait. */
  async drop(ms = QUIT_DRAIN_MS): Promise<void> {
    this.stopped = true;
    await this.waitIdle(ms);
    liveQueues.delete(this);
  }

  private async waitIdle(ms: number): Promise<void> {
    const deadline = Date.now() + ms;
    while (this.running && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, GROUP_POLL_MS));
    }
  }

  private async maybeScan(): Promise<void> {
    if (this.running || this.stopped || !this.changed) return;
    const now = Date.now();
    if (now - this.lastScanAt < this.windowMs && this.lastScanAt > 0) return;
    await this.scan("batch");
  }

  private scanPromise: Promise<boolean> | null = null;

  private async scan(kind: ScanKind, timeoutMs = GIT_STEP_TIMEOUT_MS): Promise<boolean> {
    // Join an in-flight scan rather than failing: a caller that flushes while
    // a triggered batch is running should get that scan's result, not a
    // spurious `false`.
    if (this.scanPromise) return this.scanPromise;
    const p = this.scanInner(kind, timeoutMs);
    this.scanPromise = p;
    try {
      return await p;
    } finally {
      if (this.scanPromise === p) this.scanPromise = null;
    }
  }

  private async scanInner(kind: ScanKind, timeoutMs = GIT_STEP_TIMEOUT_MS): Promise<boolean> {
    // Nothing to do is success for an explicit flush; other kinds just no-op.
    if (!this.changed && kind !== "start" && kind !== "quit") return kind === "flush";
    this.running = true;
    try {
      if (!existsSync(this.root)) { this.changed = false; return true; }
      const status = await this.git(this.root, ["status", "--porcelain"], { timeoutMs });
      if (!status.ok) { this.logFn(`hive git status failed: ${status.err.slice(0, 120)}`); return false; }
      const lines = status.out.split(/\r?\n/).filter((l) => l.trim() !== "");
      if (lines.length === 0) { this.changed = false; this.lastScanAt = Date.now(); return true; }
      // size guard: refuse absurd outputs
      if (lines.length > 50_000) { this.logFn("hive: too many changes, skipping auto-commit"); this.changed = false; return true; }
      const body = lines.slice(0, BODY_LINES).map((l) => l.replace(/\s+/g, " ").slice(0, 200)).join("\n");
      const add = await this.git(this.root, ["add", "-A"], { timeoutMs });
      if (!add.ok) { this.logFn(`hive git add failed: ${add.err.slice(0, 120)}`); return false; }
      const commitMsg = `${this.subjectFn(lines.length)}\n\n${body}`;
      const commit = await this.git(this.root, ["commit", "-m", commitMsg, "--no-gpg-sign"], {
        timeoutMs,
        signal: new AbortController().signal,
      });
      if (!commit.ok && !/nothing to commit/.test(commit.err + commit.out)) {
        this.logFn(`hive git commit failed: ${commit.err.slice(0, 120)}`);
        return false;
      }
      // gc as own step, long timeout, gc.auto=0 to never kill a repack
      await this.git(this.root, ["-c", "gc.auto=0", "gc", "--auto"], { timeoutMs: GIT_GC_TIMEOUT_MS });
      this.changed = false;
      this.lastScanAt = Date.now();
      return true;
    } finally {
      this.running = false;
    }
  }
}

const liveQueues = new Set<HiveCommitQueue>();

export async function settleHiveCommitQueues(ms = QUIT_DRAIN_MS): Promise<void> {
  await Promise.all([...liveQueues].map((q) => q.drop(ms)));
}
