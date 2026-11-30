// A live page a bot rendered, shown beside the conversation: the artifact's
// document (HTML or a React bootstrap) and the revision that last updated it.
// Ported from Rakazo's PageViewHost split-pane viewer: the host owns one open
// page per conversation, and iterative updates replace the document while the
// pane stays open.
import { useSyncExternalStore } from "react";

export interface LivePage {
  /** Stable per conversation: the thread that owns the artifact. */
  threadId: string;
  /** The artifact's document: full HTML, or a body fragment wrapped by the panel. */
  html: string;
  /** A short name shown in the panel header. */
  title: string;
  /** Grows on every update so the frame reloads even for identical HTML. */
  revision: number;
  /** The bot that produced it (for the header). */
  botId?: string;
  /** True when the artifact asks for React; the sandboxed frame then boots the
   * bundled runtime before rendering. */
  react?: boolean;
}

let current: LivePage | null = null;
const listeners = new Set<() => void>();

function set(next: LivePage | null): void {
  current = next;
  for (const listener of listeners) listener();
}

/** The page each conversation had open, kept per thread. */
const leftOpen = new Map<string, LivePage>();

export function openLivePage(page: Omit<LivePage, "revision">): void {
  const prev = leftOpen.get(page.threadId);
  const revision = (prev?.revision ?? 0) + 1;
  const next = { ...page, revision };
  leftOpen.delete(page.threadId);
  set(next);
}

/** A bot updated the artifact: bump the revision so the frame re-renders. */
export function updateLivePage(threadId: string, html: string, title?: string): void {
  if (!current || current.threadId !== threadId) return;
  set({ ...current, html, ...(title ? { title } : {}), revision: current.revision + 1 });
}

export const closeLivePage = (): void => set(null);

/** The chat moved conversations: keep the open page for the one it left, show
 * the one the other had open when the person left it, if any. */
export function moveLivePage(from: string | undefined, to: string | undefined, show: boolean): void {
  if (current && from !== undefined) leftOpen.set(from, { ...current, revision: current.revision + 1 });
  let kept: LivePage | null = null;
  if (show && to !== undefined) {
    kept = leftOpen.get(to) ?? null;
    leftOpen.delete(to);
  }
  set(kept);
}

export function useLivePage(): LivePage | null {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; },
    () => current,
    () => current,
  );
}

/** Tests and previews say what the server does. */
export const setLivePage = set;
