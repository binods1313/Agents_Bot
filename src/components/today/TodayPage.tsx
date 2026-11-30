import { useState } from "react";
import { Loader2, RefreshCw, ShieldAlert, Check, X, ArrowRight, Ban } from "lucide-react";

import { openThread, useStore } from "@/state/store";
import { useShowThreads } from "@/lib/thread-preferences";
import { cn } from "@/lib/cn";
import { t } from "@/lib/i18n";
import type { NeedsYouItem, TodayAlert, TodayDueTask, TodayLine } from "../../../shared/today";
import { clearTodayAlerts, dismissTodayAlert, useDismissedAlerts, useTodayLoader, useTodayReady, useTodayView, visibleTodayAlerts } from "@/state/today";
import type { LocaleKey } from "@/locales";
import { ToolPage, ToolPageActions, ToolPageHeader } from "../ToolPageShell";

const KIND_LABEL: Record<NeedsYouItem["kind"], LocaleKey> = {
  "signed-out": "needsYou.signedOut",
  "usage-limit": "needsYou.usageLimit",
  "out-of-credit": "needsYou.outOfCredit",
  connection: "needsYou.connection",
  place: "needsYou.place",
  question: "needsYou.question",
  message: "needsYou.message",
};

function jumpToThread(item: { botId?: string; threadId?: string }, dispatch: ReturnType<typeof useStore>["dispatch"], state: ReturnType<typeof useStore>["state"], showThreads: boolean) {
  if (!item.threadId) return;
  openThread(dispatch, { botId: item.botId ?? "", threadId: item.threadId }, state, showThreads);
}

function NeedsYouCard({ item, dispatch, state, showThreads }: {
  item: NeedsYouItem;
  dispatch: ReturnType<typeof useStore>["dispatch"];
  state: ReturnType<typeof useStore>["state"];
  showThreads: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const approval = item.kind === "question" ? item : null;
  const isApproval = Boolean(approval?.requestId);
  const decide = (behavior: "allow" | "deny") => {
    if (!approval?.requestId) return;
    setBusy(true);
    dispatch({
      type: "decideRequest",
      threadId: approval.threadId,
      requestId: approval.requestId,
      behavior,
      message: behavior === "deny" ? "Denied by the user." : undefined,
      onError: () => setBusy(false),
    });
  };
  return (
    <div data-today-item={item.kind} className="flex items-start gap-3 rounded-xl border border-hairline/40 bg-card px-3 py-2.5">
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-medium text-ink-secondary">{t(KIND_LABEL[item.kind] ?? "needsYou.item")}</div>
        <div className="mt-0.5 truncate text-[14px] text-ink">
          {item.kind === "question" ? item.text : "text" in item ? item.text : ""}
        </div>
        {isApproval && (
          <div className="mt-2 flex items-center gap-2">
            <button type="button" data-today-allow onClick={() => decide("allow")} disabled={busy}
              className="flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[12px] font-medium text-white hover:opacity-90 disabled:opacity-50">
              <Check size={13} /> {t("today.allow")}
            </button>
            <button type="button" data-today-deny onClick={() => decide("deny")} disabled={busy}
              className="flex items-center gap-1 rounded-lg border border-danger/30 px-2.5 py-1 text-[12px] font-medium text-danger hover:bg-danger/10 disabled:opacity-50">
              <X size={13} /> {t("today.deny")}
            </button>
          </div>
        )}
      </div>
      <button type="button" onClick={() => jumpToThread(item, dispatch, state, showThreads)} aria-label={t("today.openThread")} title={t("today.openThread")}
        className="shrink-0 rounded-lg p-1.5 text-ink-secondary hover:bg-raised hover:text-ink">
        <ArrowRight size={15} />
      </button>
    </div>
  );
}

function AlertCard({ alert, dispatch, state, showThreads }: {
  alert: TodayAlert;
  dispatch: ReturnType<typeof useStore>["dispatch"];
  state: ReturnType<typeof useStore>["state"];
  showThreads: boolean;
}) {
  return (
    <div data-today-alert className="flex items-start gap-3 rounded-xl border border-danger/20 bg-card px-3 py-2.5">
      <ShieldAlert size={16} className="mt-0.5 shrink-0 text-danger" />
      <div className="min-w-0 flex-1">
        <div className="text-[12px] font-medium text-danger uppercase">{t("alerts.breaker")} · {alert.level}</div>
        <div className="mt-0.5 truncate text-[14px] text-ink">{alert.reason}</div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button type="button" data-today-inspect onClick={() => jumpToThread(alert, dispatch, state, showThreads)} aria-label={t("today.inspect")} title={t("today.inspect")}
          className="rounded-lg px-2 py-1 text-[12px] font-medium text-ink-secondary hover:bg-raised hover:text-ink">
          {t("today.inspect")}
        </button>
        <button type="button" data-today-dismiss onClick={() => dismissTodayAlert(alert.id)} aria-label={t("today.dismiss")} title={t("today.dismiss")}
          className="rounded-lg p-1.5 text-ink-secondary hover:bg-raised hover:text-ink">
          <Ban size={14} />
        </button>
      </div>
    </div>
  );
}

function DueTaskCard({ task, dispatch, state, showThreads }: {
  task: TodayDueTask;
  dispatch: ReturnType<typeof useStore>["dispatch"];
  state: ReturnType<typeof useStore>["state"];
  showThreads: boolean;
}) {
  return (
    <button type="button" data-today-due onClick={() => jumpToThread(task, dispatch, state, showThreads)}
      className="flex w-full items-center gap-3 rounded-xl border border-hairline/40 bg-card px-3 py-2.5 text-left hover:bg-raised/50">
      <span className="size-2 shrink-0 rounded-full bg-warning" />
      <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{task.title}</span>
      <ArrowRight size={14} className="shrink-0 text-ink-secondary" />
    </button>
  );
}

function LineRow({ line, dispatch, state, showThreads }: {
  line: TodayLine;
  dispatch: ReturnType<typeof useStore>["dispatch"];
  state: ReturnType<typeof useStore>["state"];
  showThreads: boolean;
}) {
  return (
    <button type="button" data-today-line onClick={() => jumpToThread(line, dispatch, state, showThreads)}
      className="flex w-full items-center gap-3 rounded-xl border border-hairline/40 bg-card px-3 py-2.5 text-left hover:bg-raised/50">
      <span className={cn("size-2 shrink-0 rounded-full", line.ok ? "bg-success" : "bg-danger")} />
      <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{line.title}</span>
      <span className="shrink-0 text-[12px] text-ink-secondary">{line.ok ? t("today.done") : t("today.failed")}</span>
    </button>
  );
}

function CardSection({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <section data-today-section className="rounded-2xl border border-hairline/40 bg-app p-4">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {typeof count === "number" && count > 0 && (
          <span className="rounded-full bg-raised px-2 py-0.5 text-[12px] font-medium text-ink-secondary">{count}</span>
        )}
      </div>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

export function TodayPage() {
  const { state, dispatch } = useStore();
  const showThreads = useShowThreads();
  const [refreshNonce, setRefreshNonce] = useState(0);
  useTodayLoader(refreshNonce);
  const view = useTodayView();
  const ready = useTodayReady();
  const dismissed = useDismissedAlerts();
  const alerts = visibleTodayAlerts(view?.alerts, dismissed);
  const [clearing, setClearing] = useState(false);

  const refresh = () => setRefreshNonce((n) => n + 1);
  const clearAlerts = async () => { setClearing(true); await clearTodayAlerts(); setClearing(false); };

  return (
    <ToolPage label={t("sidebar.nav.today")}>
      <ToolPageHeader backLabel={t("today.back")} onBack={() => dispatch({ type: "showChat" })}>
        <span className={cn("mr-1 text-[18px] font-semibold tracking-tight text-ink")}>{t("sidebar.nav.today")}</span>
        <ToolPageActions>
          <button type="button" data-today-refresh onClick={refresh} aria-label={t("today.refresh")} title={t("today.refresh")}
            className="flex size-9 items-center justify-center rounded-lg text-ink-secondary hover:bg-raised hover:text-ink">
            <RefreshCw size={16} />
          </button>
        </ToolPageActions>
      </ToolPageHeader>
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {!ready && <div className="flex items-center justify-center gap-2 py-16 text-ink-secondary"><Loader2 size={18} className="animate-spin" />{t("today.loading")}</div>}
        {ready && view && (
          <div className="mx-auto flex max-w-3xl flex-col gap-4">
            <CardSection title={t("today.needsYouTitle")} count={view.needsYou.length}>
              {view.needsYou.length === 0 && <div className="py-2 text-center text-[13px] text-ink-secondary">{t("today.noNeedsYou")}</div>}
              {view.needsYou.map((item) => <NeedsYouCard key={item.id} item={item} dispatch={dispatch} state={state} showThreads={showThreads} />)}
            </CardSection>

            <CardSection title={t("today.alertsTitle")} count={alerts.length}>
              {alerts.length === 0 && <div className="py-2 text-center text-[13px] text-ink-secondary">{t("today.noAlerts")}</div>}
              {alerts.map((alert) => <AlertCard key={alert.id} alert={alert} dispatch={dispatch} state={state} showThreads={showThreads} />)}
              {alerts.length > 0 && (
                <button type="button" data-today-clear-alerts onClick={clearAlerts} disabled={clearing}
                  className="self-end rounded-lg px-2.5 py-1 text-[12px] font-medium text-ink-secondary hover:bg-raised hover:text-ink disabled:opacity-50">
                  {clearing ? t("today.clearing") : t("today.clearAlerts")}
                </button>
              )}
            </CardSection>

            <CardSection title={t("today.dueTasksTitle")} count={(view.dueTasks?.length ?? 0) + view.lines.length}>
              {(view.dueTasks?.length ?? 0) === 0 && view.lines.length === 0 && (
                <div className="py-2 text-center text-[13px] text-ink-secondary">{t("today.noDueTasks")}</div>
              )}
              {(view.dueTasks ?? []).map((task) => <DueTaskCard key={task.id} task={task} dispatch={dispatch} state={state} showThreads={showThreads} />)}
              {view.lines.slice(0, 20).map((line) => <LineRow key={line.id} line={line} dispatch={dispatch} state={state} showThreads={showThreads} />)}
            </CardSection>
          </div>
        )}
      </div>
    </ToolPage>
  );
}
