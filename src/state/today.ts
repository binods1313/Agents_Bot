// The Today Command Center as the sidebar's row and its page. One copy of the
// server's report, read when the page opens and when it refreshes. A server
// older than this page has neither report: it answers 404, and the sidebar
// falls back to what it showed before.
import { useEffect, useSyncExternalStore } from "react";
import type { TodayReport, TodayAlert } from "../../shared/today";
import { api } from "./api";

function store<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) { value = next; for (const listener of listeners) listener(); },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

const report = store<TodayReport | null>(null);
export const currentToday = report.get;
export const useTodayView = (): TodayReport | null => useSyncExternalStore(report.subscribe, report.get, report.get);
const hasReport = () => report.get() !== null;
export const useTodayReady = (): boolean => useSyncExternalStore(report.subscribe, hasReport, hasReport);

export type TodaySupport = "unknown" | "yes" | "no";
const support = store<TodaySupport>("unknown");
export const useTodaySupport = (): TodaySupport => useSyncExternalStore(support.subscribe, support.get, support.get);
/** Tests and previews say what the server does. */
export const setTodaySupport = support.set;

/** Local midnight, the default window start for the report. */
export function todayMidnight(now = Date.now()): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Fetch the report (and, via it, needs-you) once for the page's window. */
export async function refreshToday(since = todayMidnight()): Promise<TodayReport | null> {
  return api<TodayReport>(`/api/today?since=${since}`, { background: true })
    .then((next) => { report.set(next); support.set("yes"); return next; })
    .catch((error: unknown) => {
      const status = (error as { status?: number })?.status;
      if (status === 404 || status === 405) support.set("no");
      return null;
    });
}

/** The page's own loader: fetch on mount, and again when asked (via a nonce). */
export function useTodayLoader(refreshNonce: number): void {
  useEffect(() => {
    if (support.get() === "no") return;
    void refreshToday();
  }, [refreshNonce]);
}

/** Reset (dismiss) every breaker alert; the next refresh shows the cleared buffer. */
export async function clearTodayAlerts(): Promise<boolean> {
  return api<{ ok: boolean }>("/api/today/alerts/clear", { method: "POST", background: true })
    .then(() => { void refreshToday(); return true; })
    .catch(() => false);
}

/** Alerts the person dismissed this session (a per-page nonce survives refreshes). */
const dismissed = store<ReadonlySet<string>>(new Set());
export const useDismissedAlerts = (): ReadonlySet<string> => useSyncExternalStore(dismissed.subscribe, dismissed.get, dismissed.get);
export function dismissTodayAlert(id: string): void {
  dismissed.set(new Set(dismissed.get()).add(id));
}

/** The alerts still worth showing: server's, minus ones the person dismissed this session. */
export function visibleTodayAlerts(alerts: TodayAlert[] | undefined, dismissedSet: ReadonlySet<string>): TodayAlert[] {
  return (alerts ?? []).filter((alert) => !dismissedSet.has(alert.id));
}
