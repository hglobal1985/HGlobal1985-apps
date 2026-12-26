/** 蓋在整個畫面上面的一層（網頁版）。放在網頁最外面，不會被任何捲動區切掉。說明看 overlay.tsx。 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { z } from "../theme/tokens.ts";
import type { OverlayProps } from "./overlay-types.ts";

function host(): HTMLElement {
  const old = document.getElementById("hg-layers");
  if (old) return old;
  const el = document.createElement("div");
  el.id = "hg-layers";
  return document.body.appendChild(el);
}
const CAN_FOCUS = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select,[tabindex]:not([tabindex="-1"])';

export function Overlay({ children, label, level = "layer", through, beside }: OverlayProps) {
  const [root] = useState(host);
  const box = useRef<HTMLDivElement>(null);
  // 打開時把鍵盤焦點移進來、關掉時還回去；輸入框不還（手機會把鍵盤又叫出來）。
  useEffect(() => {
    if (through) return;
    const before = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(before)) box.current?.focus({ preventScroll: true });
    return () => {
      if (before?.isConnected && !/^(INPUT|TEXTAREA)$/.test(before.tagName)) before.focus({ preventScroll: true });
    };
  }, [through]);
  return createPortal(
    <div
      ref={box}
      role={through ? undefined : "dialog"}
      aria-modal={through || beside ? undefined : true}
      aria-label={label}
      tabIndex={through ? undefined : -1}
      onKeyDown={(e) => {
        if (through || e.key !== "Tab") return;
        const all = [...(box.current?.querySelectorAll<HTMLElement>(CAN_FOCUS) ?? [])].filter((x) => x.offsetParent !== null);
        const [first, last] = [all[0], all[all.length - 1]];
        if (!first || !last) return;
        if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) (e.preventDefault(), last.focus());
        else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
      }}
      style={{ position: "fixed", inset: 0, zIndex: z[level], display: "flex", flexDirection: "column", outline: "none", pointerEvents: through || beside ? "none" : "auto" }}
    >
      {children}
    </div>,
    root,
  );
}
