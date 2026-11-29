/**
 * Circuit breaker — runaway/cost guardrail policy (ported from Munder Difflin
 * `src/main/breaker.ts`, adapted to OpenMausBot harness types).
 *
 * Policy-only: reads per-agent signals, returns decisions. The caller
 * (harness bus / registry beat) performs enforcement (steer message, pause,
 * notify UI) and emits BreakerState.
 *
 * Ladder: healthy → steering → constrained → stopped. One level per beat,
 * never jumps to stop; de-escalates one level per healthy beat; hardStop is
 * OFF by default (caps at constrained, never kills).
 */

import { createHash } from "node:crypto";

/** Break level ladder. */
export type BreakerLevel = "healthy" | "steering" | "constrained" | "stopped";

/** The signal that tripped. */
export type BreakerCause = "no_progress" | "repeat_loop" | "spend" | "other";

/** What the beat should do this tick for one agent. */
export type BreakerAction = "none" | "steer" | "constrain" | "stop";

/** Per-agent state emitted/observed after a beat. */
export interface BreakerState {
  agentId: string;
  level: BreakerLevel;
  reason: string;
  ts: number;
  cause?: BreakerCause;
}

export interface BreakerDecision {
  state: BreakerState;
  action: BreakerAction;
  changed: boolean;
}

/** A cumulative usage snapshot point. Δ is computed across consecutive samples. */
export interface UsageSample {
  /** Cumulative output/input tokens for the agent, or total cost in cents. */
  cumulative: number;
  ts: number;
}

export interface BreakerConfig {
  /** Token cost ceiling (units of `sample.cumulative`) before steering. */
  spendCeiling?: number;
  /** Δ output/Δt in tokens/sec that trips velocity. */
  velocityCeiling?: number;
  /** Identical tool calls in a window that trip repeat_loop. */
  repeatThreshold?: number;
  /** Minutes without coordination progress that trips no_progress. */
  progressTimeoutMs?: number;
  /** If true, the ladder may escalate to `stopped` (kill). Default false. */
  hardStop?: boolean;
}

export type BreakerInput = {
  agentId: string;
  sample: UsageSample | null;
  progressing: boolean;
  lastWorkAt?: number;
  limitReason?: string;
  /** Running count of identical tool calls in current window. */
  repeatCalls?: number;
};

const DEFAULT_CONFIG: Required<BreakerConfig> = {
  spendCeiling: 50_000,
  velocityCeiling: 4_000_000,
  repeatThreshold: 6,
  progressTimeoutMs: 15 * 60 * 1000,
  hardStop: false,
};

export class CircuitBreaker {
  private config: Required<BreakerConfig>;
  private levels = new Map<string, BreakerLevel>();
  private prevSamples = new Map<string, UsageSample>();

  constructor(cfg: BreakerConfig = {}) {
    this.config = { ...DEFAULT_CONFIG, ...cfg };
  }

  private levelOf(agentId: string): BreakerLevel {
    return this.levels.get(agentId) ?? "healthy";
  }

  private escalate(level: BreakerLevel): BreakerLevel {
    switch (level) {
      case "healthy": return "steering";
      case "steering": return "constrained";
      case "constrained": return this.config.hardStop ? "stopped" : "constrained";
      case "stopped": return "stopped";
    }
  }

  private deescalate(level: BreakerLevel): BreakerLevel {
    switch (level) {
      case "stopped": return "constrained";
      case "constrained": return "steering";
      case "steering": return "healthy";
      case "healthy": return "healthy";
    }
  }

  /** One beat for one agent. Returns the decision (action fires only on escalation). */
  beat(input: BreakerInput): BreakerDecision {
    const { agentId } = input;
    const current = this.levelOf(agentId);
    const now = Date.now();
    let next = current;
    let cause: BreakerCause | undefined;
    let reason = "";

    const prev = this.prevSamples.get(agentId);
    if (input.sample) {
      // Cumulative spend over the ceiling trips even on the first sample.
      if (input.sample.cumulative > this.config.spendCeiling) {
        cause = "spend";
        reason = `cumulative spend above ceiling`;
      } else if (prev && input.sample.ts > prev.ts) {
        // Velocity is the diff of consecutive cumulative samples, never a
        // single sample treated as an increment.
        const dt = Math.max(1, input.sample.ts - prev.ts);
        const delta = Math.max(0, input.sample.cumulative - prev.cumulative);
        const velocity = delta / (dt / 1000);
        if (velocity > this.config.velocityCeiling) {
          cause = "spend";
          reason = `token velocity ${Math.round(velocity)}/s above ceiling`;
        }
      }
    }
    if (!cause && input.limitReason) {
      cause = "spend";
      reason = input.limitReason;
    }
    if (!cause && (input.repeatCalls ?? 0) >= this.config.repeatThreshold) {
      cause = "repeat_loop";
      reason = `${input.repeatCalls} identical tool calls in window`;
    }
    if (!cause && !input.progressing && input.lastWorkAt !== undefined) {
      if (now - input.lastWorkAt > this.config.progressTimeoutMs) {
        cause = "no_progress";
        reason = "no work progress within timeout";
      }
    }
    if (!cause && input.sample === null && !input.progressing) {
      cause = "other";
      reason = "no signal";
    }

    if (cause) {
      next = this.escalate(current);
    } else if (current !== "healthy") {
      next = this.deescalate(current);
    }

    this.prevSamples.set(agentId, input.sample ?? prev ?? { cumulative: 0, ts: now });
    if (next !== current) {
      this.levels.set(agentId, next);
    }

    const action: BreakerAction =
      next === current ? "none"
        : next === "stopped" ? "stop"
        : next === "constrained" ? "constrain"
        : next === "steering" ? "steer"
        : "none";

    return {
      state: { agentId, level: next, reason, ts: now, ...(cause ? { cause } : {}) },
      action,
      changed: next !== current,
    };
  }

  level(agentId: string): BreakerLevel {
    return this.levelOf(agentId);
  }

  reset(agentId: string): void {
    this.levels.delete(agentId);
    this.prevSamples.delete(agentId);
  }

  /** Stable identity hash for the state (for UI keys / dedupe). */
  fingerprint(state: BreakerState): string {
    return createHash("sha1").update(`${state.agentId}|${state.level}|${state.ts}`).digest("hex").slice(0, 12);
  }
}
