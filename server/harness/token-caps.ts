/**
 * Per-agent token caps (ported from Munder Difflin `src/shared/tokenCaps.ts`).
 */

/** Highest accepted per-agent token ceiling across config/UI. */
export const MAX_AGENT_TOKEN_CAP = 10_000_000_000;

export interface TokenCapState {
  /** Token ceiling for the period (tokens). */
  cap: number;
  /** Tokens consumed this period. */
  used: number;
  /** Period reset epoch ms; absent = no reset. */
  resetsAt?: number;
}

/** Over-limit result, mirror of Munder's `overLimits` shape. */
export function overLimits(state: TokenCapState | null | undefined): string | undefined {
  if (!state) return undefined;
  if (state.cap <= 0) return undefined;
  if (state.used >= state.cap) {
    const over = state.used - state.cap;
    return `over token cap by ${over.toLocaleString()} tokens (cap ${state.cap.toLocaleString()})`;
  }
  return undefined;
}

/** Is a requested cap within the accepted ceiling? */
export function validTokenCap(cap: number): boolean {
  return Number.isFinite(cap) && cap > 0 && cap <= MAX_AGENT_TOKEN_CAP;
}
