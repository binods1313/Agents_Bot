/**
 * Circuit-breaker alert buffer for the Today page.
 *
 * Guardrails emits a breaker decision whenever an agent's level escalates (or
 * recovers). The Today dashboard is read-side: it shows the alerts that are
 * still worth a look (the newest ones), so this keeps a small bounded ring of
 * the most recent escalations. It never decides anything — it only records what
 * Guardrails already decided.
 */
import type { TodayAlert } from "../shared/today.ts";

const MAX_ALERTS = 200;

export class BreakerAlerts {
  private items: TodayAlert[] = [];

  push(alert: TodayAlert): void {
    this.items.push(alert);
    if (this.items.length > MAX_ALERTS) {
      this.items.splice(0, this.items.length - MAX_ALERTS);
    }
  }

  /** Newest first. */
  list(limit = 50): TodayAlert[] {
    return this.items.slice(-limit).reverse();
  }

  clear(): void {
    this.items = [];
  }
}
