import { useEffect, useRef, useState } from "react";
import { pageZoom } from "@/lib/page-zoom";
import { DIM_COLOR } from "@/ui/dim-backdrop";
import type { Rect } from "@/features/admin/image-tools";

const MIN = 32;
type Drag = { kind: "move" | "nw" | "ne" | "sw" | "se"; startX: number; startY: number; box: Rect };

/**
 * 裁切框（網頁版）：拖曳框內移動、拖四個角縮放；aspect 有值時鎖定比例（例如 16/9）。
 * value／onChange 使用原圖像素座標。
 */
export function EdmCropper({ src, imgW, imgH, aspect, value, onChange, noZoom = false }: { src: string; imgW: number; imgH: number; aspect: number | null; value: Rect; onChange: (r: Rect) => void; /** true＝不顯示「縮小框／放大框」按鈕（人物照裁切，杜杜龍 2026-12-10）。 */ noZoom?: boolean }) {
  const wrap = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState({ w: 320, h: 320 });
  const drag = useRef<Drag | null>(null);
  const maxH = 460;
  // 寬度不能超過手機畫面（面板左右各留邊），否則右邊的把手會被切掉、拉不到。
  useEffect(() => {
    const fit = () => {
      const maxW = Math.min(420, Math.max(220, window.innerWidth / pageZoom() - 56));
      const s = Math.min(maxW / imgW, maxH / imgH, 1);
      setView({ w: Math.round(imgW * s), h: Math.round(imgH * s) });
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [imgW, imgH]);
  const k = view.w / imgW; // 原圖像素 → 畫面像素
  const box = { x: value.x * k, y: value.y * k, w: value.w * k, h: value.h * k };
  const emit = (b: Rect) => onChange({ x: Math.round(b.x / k), y: Math.round(b.y / k), w: Math.max(1, Math.round(b.w / k)), h: Math.max(1, Math.round(b.h / k)) });

  const start = (kind: Drag["kind"]) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { kind, startX: e.clientX, startY: e.clientY, box: { ...box } };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.startX) / pageZoom();
    const dy = (e.clientY - d.startY) / pageZoom();
    const b = d.box;
    if (d.kind === "move") {
      emit({ x: Math.min(Math.max(0, b.x + dx), view.w - b.w), y: Math.min(Math.max(0, b.y + dy), view.h - b.h), w: b.w, h: b.h });
      return;
    }
    // 對角固定，另一角跟著指標；鎖比例時以寬度為準。
    const fx = d.kind === "nw" || d.kind === "sw" ? b.x + b.w : b.x;
    const fy = d.kind === "nw" || d.kind === "ne" ? b.y + b.h : b.y;
    const px = Math.min(Math.max(0, (d.kind === "nw" || d.kind === "sw" ? b.x : b.x + b.w) + dx), view.w);
    const py = Math.min(Math.max(0, (d.kind === "nw" || d.kind === "ne" ? b.y : b.y + b.h) + dy), view.h);
    let w = Math.max(MIN, Math.abs(px - fx));
    let h = Math.max(MIN, Math.abs(py - fy));
    const left = px < fx;
    const up = py < fy;
    if (aspect) {
      h = w / aspect;
      const roomW = left ? fx : view.w - fx;
      const roomH = up ? fy : view.h - fy;
      if (h > roomH) (h = roomH), (w = h * aspect);
      if (w > roomW) (w = roomW), (h = w / aspect);
    }
    emit({ x: left ? fx - w : fx, y: up ? fy - h : fy, w, h });
  };
  const end = () => (drag.current = null);

  // 手指好操作（杜杜龍 2026-12-04）：兩指在框上捏合／張開＝縮放裁切框；下方也有「－／＋」鈕，不必拖小角點。
  const pts = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; box: Rect } | null>(null);
  const scaleBox = (b: Rect, f: number): Rect => {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    let w = Math.max(MIN, b.w * f);
    let h = aspect ? w / aspect : Math.max(MIN, b.h * f);
    if (aspect) {
      const maxW = Math.min(view.w, view.h * aspect);
      if (w > maxW) (w = maxW), (h = w / aspect);
    } else (w = Math.min(w, view.w)), (h = Math.min(h, view.h));
    return { x: Math.min(Math.max(0, cx - w / 2), view.w - w), y: Math.min(Math.max(0, cy - h / 2), view.h - h), w, h };
  };
  const onDown = (e: React.PointerEvent) => {
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 2) {
      const [a, b] = [...pts.current.values()];
      pinch.current = { d: Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1, box: { ...box } };
      drag.current = null;
    }
  };
  const onMove = (e: React.PointerEvent) => {
    if (pts.current.has(e.pointerId)) pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pts.current.size >= 2) {
      const [a, b] = [...pts.current.values()];
      emit(scaleBox(pinch.current.box, (Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1) / pinch.current.d));
      return;
    }
    move(e);
  };
  const onUp = (e: React.PointerEvent) => {
    pts.current.delete(e.pointerId);
    if (pts.current.size < 2) pinch.current = null;
    end();
  };
  const btn: React.CSSProperties = { minWidth: 96, minHeight: 44, borderRadius: 22, border: "2px solid #2F5D3A", background: "#fff", color: "#2F5D3A", font: "700 16px sans-serif" };

  // 四角把手：平常放在框的內側（不會被圖片邊緣切掉），觸控範圍 40px、看得到的圓點 24px。
  // 框太小時（杜杜龍 2026-12-08：小框整個被四個把手蓋滿，按不到中間、不能移動）：把手改放到框的外側，框內留給「移動」。
  const small = box.w < 100 || box.h < 100;
  const mark = Math.min(28, Math.min(box.w, box.h) * 0.45); // 中間十字記號跟著框大小縮，不蓋住框
  const out = small ? -36 : 0; // 觸控範圍 40px，往外推 36px＝只碰到框角 4px，框中間一定按得到「移動」
  const handle = (kind: "nw" | "ne" | "sw" | "se", style: React.CSSProperties) => (
    <div onPointerDown={start(kind)} style={{ position: "absolute", width: 40, height: 40, display: "flex", alignItems: "center", justifyContent: "center", touchAction: "none", cursor: kind === "nw" || kind === "se" ? "nwse-resize" : "nesw-resize", ...style }}>
      <div style={{ width: 24, height: 24, background: "#fff", border: "3px solid #2F5D3A", borderRadius: 12, boxShadow: "0 1px 4px rgba(0,0,0,.5)" }} />
    </div>
  );
  return (
    <div>
    <div ref={wrap} onPointerDownCapture={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} style={{ position: "relative", width: view.w, height: view.h, overflow: "hidden", userSelect: "none", touchAction: "none", background: "#000", borderRadius: 8, margin: "0 auto" }}>
      {/* 框外的圖片也能拖（杜杜龍 2026-12-08）：在圖片任何地方按住拖曳＝移動裁切框，框再小都移得動。 */}
      <img src={src} alt="" draggable={false} onPointerDown={start("move")} style={{ width: view.w, height: view.h, display: "block", cursor: "move", touchAction: "none" }} />
      <div onPointerDown={start("move")} style={{ position: "absolute", left: box.x, top: box.y, width: box.w, height: box.h, boxSizing: "border-box", boxShadow: `0 0 0 9999px ${DIM_COLOR}`, border: "5px solid #fff", cursor: "move", touchAction: "none" }}>
        {/* 中間的十字移動記號（只是提示，按下去一樣是移動）。 */}
        {mark >= 12 ? <div style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%, -50%)", width: mark, height: mark, borderRadius: mark / 2, background: "rgba(255,255,255,.85)", display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "none", color: "#2F5D3A", font: `700 ${Math.round(mark * 0.65)}px sans-serif` }}>✥</div> : null}
        {handle("nw", { left: out, top: out })}
        {handle("ne", { right: out, top: out })}
        {handle("sw", { left: out, bottom: out })}
        {handle("se", { right: out, bottom: out })}
      </div>
    </div>
    {noZoom ? null : (
    <div style={{ display: "flex", gap: 12, justifyContent: "center", marginTop: 10 }}>
      <button type="button" style={btn} onClick={() => emit(scaleBox(box, 0.85))}>－ 縮小框</button>
      <button type="button" style={btn} onClick={() => emit(scaleBox(box, 1 / 0.85))}>＋ 放大框</button>
    </div>
    )}
    </div>
  );
}
