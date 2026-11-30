// @vitest-environment happy-dom
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const server = vi.hoisted(() => ({
  calls: [] as Array<{ path: string; method: string }>,
  report: null as null | {
    since: number; until: number; tiles: []; minutesSaved: number; routines: { ok: number; failed: number };
    needsYou: Array<{ kind: string; id: string; at: number; botId: string; threadId: string; text?: string; requestId?: string }>;
    lines: Array<{ id: string; at: number; botId: string; threadId?: string; title: string; ok: boolean }>;
    moreLines: number; routineCount: number; alerts?: Array<{ kind: string; id: string; at: number; botId?: string; threadId?: string; level: string; reason: string }>;
    dueTasks?: Array<{ id: string; at: number; botId?: string; threadId?: string; title: string; dueAt?: number }>;
  },
}));
vi.mock("../../state/api", () => ({
  api: vi.fn(async (path: string, init?: RequestInit) => {
    server.calls.push({ path, method: init?.method ?? "GET" });
    if (path === "/api/today/alerts/clear") return { ok: true };
    return server.report;
  }),
}));

import { initialState, StoreContext, type AppState } from "@/state/store";
import { setTodaySupport } from "@/state/today";
import { TodayPage } from "./TodayPage";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const dispatch = vi.fn();
const mount = (child: ReactElement) => act(async () => {
  root.render(createElement(StoreContext.Provider,
    { value: { state: { ...initialState } as AppState, dispatch, flushBotPatches: vi.fn(), refreshInstances: vi.fn(), refreshModels: vi.fn() } as never }, child));
});
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const click = (selector: string) => act(async () => { document.querySelector<HTMLElement>(selector)!.click(); });

beforeEach(() => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  server.calls.length = 0;
  dispatch.mockClear();
  setTodaySupport("unknown");
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("the Today page", () => {
  it("shows needs-you questions with inline Allow/Deny for approvals", async () => {
    server.report = {
      since: 1, until: 2, tiles: [], minutesSaved: 0, routines: { ok: 1, failed: 0 },
      needsYou: [
        { kind: "question", id: "q1", at: 1, botId: "b1", threadId: "t1", text: "Approve: Run rm -rf build", requestId: "p1" },
      ],
      lines: [], moreLines: 0, routineCount: 0, alerts: [], dueTasks: [],
    };
    await mount(createElement(TodayPage));
    await settle();
    expect(document.querySelector("[data-today-item=question]")?.textContent).toContain("Approve: Run rm -rf build");
    // Deny first: the approval disables both buttons while a decision is in flight.
    await click("[data-today-deny]");
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "decideRequest", requestId: "p1", behavior: "deny" }));
  });

  it("lists breaker alerts and dismisses one inline", async () => {
    server.report = {
      since: 1, until: 2, tiles: [], minutesSaved: 0, routines: { ok: 0, failed: 0 },
      needsYou: [], lines: [], moreLines: 0, routineCount: 0,
      alerts: [{ kind: "breaker", id: "b-1", at: 1, botId: "b1", threadId: "t1", level: "constrained", reason: "spend" }],
      dueTasks: [],
    };
    await mount(createElement(TodayPage));
    await settle();
    expect(document.querySelector("[data-today-alert]")?.textContent).toContain("spend");
    await click("[data-today-dismiss]");
    expect(document.querySelector("[data-today-alert]")).toBeNull();
  });

  it("jumps to a due task's thread on click", async () => {
    server.report = {
      since: 1, until: 2, tiles: [], minutesSaved: 0, routines: { ok: 0, failed: 0 },
      needsYou: [], lines: [], moreLines: 0, routineCount: 0, alerts: [],
      dueTasks: [{ id: "r1", at: 1, botId: "b1", threadId: "t1", title: "Morning digest", dueAt: 2 }],
    };
    await mount(createElement(TodayPage));
    await settle();
    expect(document.querySelector("[data-today-due]")?.textContent).toContain("Morning digest");
    await click("[data-today-due]");
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "revealThread", threadId: "t1" }));
  });

  it("clears all alerts through the server and refreshes", async () => {
    server.report = {
      since: 1, until: 2, tiles: [], minutesSaved: 0, routines: { ok: 0, failed: 0 },
      needsYou: [], lines: [], moreLines: 0, routineCount: 0,
      alerts: [{ kind: "breaker", id: "b-clear", at: 1, level: "constrained", reason: "spend" }],
      dueTasks: [],
    };
    await mount(createElement(TodayPage));
    await settle();
    await click("[data-today-clear-alerts]");
    await settle();
    expect(server.calls.some((call) => call.path === "/api/today/alerts/clear" && call.method === "POST")).toBe(true);
  });
});
