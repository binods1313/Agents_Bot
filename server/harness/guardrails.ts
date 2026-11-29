/**
 * Harness guardrails — wires the ported Munder circuits into the OpenMausBot
 * EventBus (Phase 2 of PORTING_MAP.md):
 *   - CircuitBreaker + token caps → pause/steer a runaway bot, notify UI
 *   - HiveCommitQueue → auto-commit `~/.openmausbot` memory files to local git
 *
 * Attach with `guardrails.attach(bus)`. Detach restores the prior listener set.
 */

import type { RuntimeEvent } from "../../shared/runtime-events.ts";
import type { EventBus } from "./bus.ts";
import { CircuitBreaker, type BreakerDecision } from "./circuit-breaker.ts";
import { overLimits, type TokenCapState } from "./token-caps.ts";
import { HiveCommitQueue, FLUSH_MS } from "./hive-commit-queue.ts";

export interface GuardrailCallbacks {
  /** Called when a breaker decision escalates or recovers. */
  onBreaker?(decision: BreakerDecision): void;
  /** Called when an agent is over its token cap. */
  onOverCaps?(agentId: string, reason: string): void;
  log?(line: string): void;
}

export class Guardrails {
  private breaker = new CircuitBreaker();
  private caps = new Map<string, TokenCapState>();
  private hiveQueue: HiveCommitQueue | null = null;
  private detachBus: (() => void) | null = null;
  private logFn: (line: string) => void;
  private callbacks: GuardrailCallbacks;

  constructor(callbacks: GuardrailCallbacks = {}) {
    this.callbacks = callbacks;
    this.logFn = callbacks.log ?? (() => {});
  }

  /** Start the hive auto-commit queue over a git root (e.g. DATA_DIR). */
  connectHive(root: string, opts: { subject?: (files: number) => string } = {}): void {
    if (this.hiveQueue) return;
    this.hiveQueue = new HiveCommitQueue({
      root,
      subject: opts.subject,
      log: this.logFn,
    });
  }

  /** Mark hive changed (call after any memory note/task state write). */
  markHiveChanged(): void {
    this.hiveQueue?.markChanged();
  }

  /** Force the hive queue to flush now (tests / shutdown). Joins an in-flight scan. */
  async flushHive(timeoutMs = FLUSH_MS): Promise<boolean> {
    return this.hiveQueue?.flush(timeoutMs) ?? true;
  }

  setCap(agentId: string, cap: TokenCapState): void {
    this.caps.set(agentId, cap);
  }

  /** Attach to the harness bus. Returns a detach function. */
  attach(bus: EventBus): () => void {
    if (this.detachBus) return this.detachBus;
    const listener = (event: RuntimeEvent) => this.observe(event);
    this.detachBus = bus.subscribe(listener);
    return this.detachBus;
  }

  detach(): void {
    this.detachBus?.();
    this.detachBus = null;
  }

  /** Event hook: feeds breaker + caps + hive. */
  observe(event: RuntimeEvent): void {
    const agentId = this.agentIdFor(event);
    if (!agentId) return;

    if (event.type === "item.started" && event.itemType === "tool") {
      const decision = this.breaker.beat({
        agentId,
        sample: null,
        progressing: true,
        repeatCalls: this.repeatCalls(agentId, event.summary ?? event.title ?? ""),
      });
      this.emit(decision);
      return;
    }

    if (event.type === "runtime.error") {
      const decision = this.breaker.beat({
        agentId,
        sample: null,
        progressing: false,
        repeatCalls: 1,
      });
      this.emit(decision);
      return;
    }

    if (event.type === "turn.completed") {
      const cap = this.caps.get(agentId);
      const reason = overLimits(cap);
      if (reason) this.callbacks.onOverCaps?.(agentId, reason);
    }
  }

  private agentIdFor(event: RuntimeEvent): string | null {
    // Both are first-class base fields — no cast needed.
    return event.turnId ?? event.providerInstanceId ?? null;
  }

  private repeatCalls(agentId: string, key: string): number {
    // A cheap loop signal: consecutive identical tool summaries within a turn.
    if (!key) return 0;
    const k = `${agentId}::${key}`;
    const n = (this.toolCounts.get(k) ?? 0) + 1;
    this.toolCounts.set(k, n);
    return n;
  }

  private toolCounts = new Map<string, number>();

  private emit(decision: BreakerDecision): void {
    if (!decision.changed) return;
    this.callbacks.onBreaker?.(decision);
    const lvl = decision.state.level;
    if (lvl !== "healthy") {
      this.logFn(`breaker[${decision.state.agentId}] → ${lvl}: ${decision.state.reason}`);
    }
  }
}
