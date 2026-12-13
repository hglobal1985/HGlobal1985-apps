import { useEffect, type RefObject } from "react";
import { Platform } from "react-native";

/**
 * 電腦版左右滑（杜杜龍 2026-12-13「電腦版熱門職稱無法左右滑動」）：手機用手指滑本來就可以，
 * 電腦用滑鼠時另外支援 ①按住拖曳 ②滾輪上下轉＝左右捲。全站橫向膠囊列要給電腦用的，一律掛這個，不要另寫。
 * ref＝橫向 ScrollView 的 ref（網頁版取 getScrollableNode() 的 DOM）。拖曳超過 5px 才算拖，放開時吃掉那次點擊，避免誤點膠囊。
 */
export function useDesktopHScroll(ref: RefObject<unknown>, deps: unknown[] = []): void {
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const sv = ref.current as { getScrollableNode?: () => HTMLElement } | null;
    const el = sv?.getScrollableNode?.() ?? (sv as unknown as HTMLElement | null);
    if (!el || typeof el.addEventListener !== "function") return;
    const wheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 2 || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      if ((e.deltaY < 0 && el.scrollLeft <= 0) || (e.deltaY > 0 && el.scrollLeft >= max - 1)) return; // 到頭了就讓外面照常上下捲
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    };
    let down: { x: number; left: number } | null = null;
    let dragged = false;
    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault(); // 不搶走輸入框的焦點（否則建議列會跟著輸入框失焦而收起），也不會選到字
      down = { x: e.clientX, left: el.scrollLeft };
      dragged = false;
    };
    const onMove = (e: MouseEvent) => {
      if (!down) return;
      const dx = e.clientX - down.x;
      if (!dragged && Math.abs(dx) < 5) return;
      dragged = true;
      el.style.cursor = "grabbing";
      el.scrollLeft = down.left - dx;
      e.preventDefault();
    };
    const onUp = () => {
      down = null;
      el.style.cursor = "";
    };
    const onClick = (e: MouseEvent) => {
      if (!dragged) return;
      dragged = false;
      e.stopPropagation();
      e.preventDefault();
    };
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("mousedown", onDown);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    el.addEventListener("click", onClick, true);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("mousedown", onDown);
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      el.removeEventListener("click", onClick, true);
    };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}
