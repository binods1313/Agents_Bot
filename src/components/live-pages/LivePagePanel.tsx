import { useEffect, useRef, useState } from "react";
import { Eraser, Loader2, RotateCw, X } from "lucide-react";

import { useCaptionChrome } from "@/components/DesktopCapabilities";
import { t } from "@/lib/i18n";
import { useStore } from "@/state/store";
import { closeLivePage, useLivePage } from "@/lib/live-page";
import { htmlPreviewDocument } from "@/components/HtmlFilePreview";
import { PANEL_MIN_WIDTH, useComputerPanelResize } from "../computer-panel-resize";

/**
 * The Live Pages viewer: the artifact a bot rendered (an HTML dashboard, chart or
 * document) shown beside the conversation in a sandboxed frame. Ported from
 * Rakazo's PageViewHost: one pane per conversation, iterative updates replace the
 * document in place, and the frame may never reach the network (CSP `default-src
 * 'none'`). The pane gives way when another side panel opens.
 */
export function LivePagePanel() {
  const page = useLivePage();
  const { state } = useStore();
  const otherPanel = state.computerOpen || state.settingsOpen || state.inspectorOpen || state.activityOpen;
  const hadOtherPanel = useRef(otherPanel);
  useEffect(() => {
    if (otherPanel && !hadOtherPanel.current) closeLivePage();
    hadOtherPanel.current = otherPanel;
  }, [otherPanel]);
  if (!page || otherPanel || state.activeView !== "chat") return null;
  return <Panel key={page.threadId} page={page} />;
}

function Panel({ page }: { page: ReturnType<typeof useLivePage> & NonNullable<unknown> }) {
  const { dragProps } = useCaptionChrome();
  const { panelWidth, maxWidth, separatorRef, separatorWidth, onSeparatorKeyDown, onResizeStart, onResizeMove, onResizeEnd } = useComputerPanelResize();
  const [dragging, setDragging] = useState(false);
  const [booting, setBooting] = useState(page.react === true);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const computed = htmlPreviewDocument(page.html);

  // Reload the frame when the artifact revision changes.
  const [frameKey, setFrameKey] = useState(0);
  useEffect(() => {
    setFrameKey((n) => n + 1);
    setBooting(page.react === true);
  }, [page.revision, page.html]);

  return (
    <aside aria-label={t("livePages.panel.aria", { name: page.title })} data-live-page style={{ width: panelWidth }}
      className="animate-panel-in relative flex h-full shrink-0 flex-col border-l border-hairline/40 bg-panel max-md:absolute max-md:inset-0 max-md:z-40 max-md:w-full!">
      <div
        ref={separatorRef} role="separator" aria-orientation="vertical"
        aria-label={t("computer.resizeAria")} aria-valuemin={PANEL_MIN_WIDTH} aria-valuemax={maxWidth}
        aria-valuenow={separatorWidth ?? undefined} tabIndex={0}
        onKeyDown={onSeparatorKeyDown}
        onPointerDown={(e) => { setDragging(true); onResizeStart(e); }}
        onPointerMove={onResizeMove}
        onPointerUp={(e) => { setDragging(false); onResizeEnd(e); }}
        onPointerCancel={(e) => { setDragging(false); onResizeEnd(e); }}
        className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-col-resize hover:bg-accent/40 focus-visible:bg-accent/60 max-md:hidden"
      />
      <header {...dragProps} className="ml-1.5 flex items-center gap-1 py-2.5 pl-2.5 pr-3">
        <div className="min-w-0 flex-1">
          <h2 dir="auto" className="truncate text-[14px] font-semibold text-ink">{page.title}</h2>
          <p className="truncate text-[12px] text-ink-secondary">{t("livePages.panel.bot", { name: page.botId ?? "" })}</p>
        </div>
        <button type="button" className="ui-icon-button shrink-0" aria-label={t("webPanels.page.reload")} title={t("webPanels.page.reload")}
          onClick={() => setFrameKey((n) => n + 1)}><RotateCw size={16} /></button>
        <button type="button" className="ui-icon-button shrink-0" aria-label={t("livePages.panel.clear")} title={t("livePages.panel.clear")}
          onClick={closeLivePage}><Eraser size={16} /></button>
        <button type="button" className="ui-icon-button shrink-0" aria-label={t("publishedApps.preview.close")} title={t("publishedApps.preview.close")}
          onClick={closeLivePage}><X size={18} /></button>
      </header>

      <div className={dragging ? "pointer-events-none flex min-h-0 flex-1 flex-col" : "flex min-h-0 flex-1 flex-col"}>
        {booting && page.react === true ? (
          <div className="flex flex-1 items-center justify-center gap-2 text-ink-secondary">
            <Loader2 size={18} className="animate-spin" />{t("livePages.panel.booting")}
          </div>
        ) : (
          <iframe
            key={frameKey}
            ref={frameRef}
            data-live-page-frame
            title={page.title}
            srcDoc={computed}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            className="min-h-0 w-full flex-1 border-0 bg-white"
          />
        )}
      </div>
    </aside>
  );
}
