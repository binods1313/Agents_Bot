// @vitest-environment happy-dom
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { initialState, StoreContext, type AppState } from "@/state/store";
import { openLivePage, updateLivePage, closeLivePage } from "@/lib/live-page";
import { LivePagePanel } from "./LivePagePanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
const dispatch = vi.fn();
const mount = (child: ReactElement) => act(async () => {
  root.render(createElement(StoreContext.Provider,
    { value: { state: { ...initialState } as AppState, dispatch, flushBotPatches: vi.fn(), refreshInstances: vi.fn(), refreshModels: vi.fn() } as never }, child));
});
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

beforeEach(() => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
  dispatch.mockClear();
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
  closeLivePage();
  vi.unstubAllGlobals();
});

describe("LivePagePanel", () => {
  it("renders the artifact in a sandboxed frame with a strict CSP", async () => {
    openLivePage({ threadId: "t1", title: "Dashboard", html: "<h1>hi</h1>" });
    await mount(createElement(LivePagePanel));
    await settle();
    const frame = document.querySelector<HTMLIFrameElement>("iframe[data-live-page-frame]");
    expect(frame).not.toBeNull();
    expect(frame!.srcdoc).toContain("<h1>hi</h1>");
    expect(frame!.srcdoc).toContain("Content-Security-Policy");
    expect(frame!.getAttribute("sandbox")).toBe("allow-scripts");
  });

  it("shows nothing when no page is open", async () => {
    await mount(createElement(LivePagePanel));
    await settle();
    expect(document.querySelector("[data-live-page]")).toBeNull();
  });

  it("re-renders when the bot updates the artifact", async () => {
    openLivePage({ threadId: "t1", title: "Chart", html: "<p>v1</p>" });
    await mount(createElement(LivePagePanel));
    await settle();
    const first = document.querySelector<HTMLIFrameElement>("iframe[data-live-page-frame]");
    const firstSrc = first!.srcdoc;
    act(() => updateLivePage("t1", "<p>v2</p>"));
    await settle();
    const second = document.querySelector<HTMLIFrameElement>("iframe[data-live-page-frame]");
    expect(second!.srcdoc).toContain("<p>v2</p>");
    expect(second!.srcdoc).not.toBe(firstSrc);
  });
});
