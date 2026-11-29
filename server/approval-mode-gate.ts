/**
 * Approval gate — the single decision point for a permission request, used by
 * server/index.ts at `request.opened` and unit-tested directly.
 *
 * Safe by construction: `null`/`hold` never runs the action; only an explicit
 * `approve` does. `deny` wins over any stray `approve` (a mode that forbids an
 * action must never be overridden by a grant).
 */
import type { AutoVerdict } from "./auto-approve.ts";

export type GateAction = "approve" | "deny" | "hold";

export function gateApprovalMode(verdict: AutoVerdict | null): GateAction {
  if (!verdict) return "hold";
  if (verdict.deny) return "deny";
  if (verdict.approve) return "approve";
  return "hold";
}
