/**
 * Line雲端頻道的行為紀錄（杜杜龍 2026-12-21，規則見 docs/rules/same-space.md）：
 * 卡片有一半以上出現在畫面上就開始計時，離開時記下停留秒數（dwell）；停留超過 1 秒另記一次「出現過」（impression）；
 * 打開檔案頁記 open。先存在記憶體，每 10 秒或離開頁面時一次送出；訪客不送（伺服器也不記）。
 */
import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { api, type SpaceEvent } from "@/api/client";

const FLUSH_MS = 10_000;
const queue: SpaceEvent[] = [];
let enabled = false;

export function spacePush(e: SpaceEvent) {
  if (enabled) queue.push(e);
}
export function spaceFlush() {
  if (!queue.length) return;
  const events = queue.splice(0, 100);
  void api("POST", "/space/event", { events }).catch(() => undefined);
  if (queue.length) spaceFlush();
}

/** 畫面上看得到的卡片：開始計時、離開時送出停留秒數。回傳「這次看得到的卡片編號」更新函式。 */
export function useSpaceTracker(loggedIn: boolean) {
  const shown = useRef(new Map<string, number>());
  const impressed = useRef(new Set<string>());
  enabled = loggedIn;
  const close = (id: string, now = Date.now()) => {
    const start = shown.current.get(id);
    if (start === undefined) return;
    shown.current.delete(id);
    const sec = Math.round((now - start) / 100) / 10;
    spacePush({ id, kind: "dwell", sec });
    if (sec >= 1 && !impressed.current.has(id)) {
      impressed.current.add(id);
      spacePush({ id, kind: "impression" });
    }
  };
  const closeAll = () => {
    const now = Date.now();
    for (const id of [...shown.current.keys()]) close(id, now);
  };
  useEffect(() => {
    const t = setInterval(spaceFlush, FLUSH_MS);
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") (closeAll(), spaceFlush());
    });
    const onHide = () => (closeAll(), spaceFlush());
    if (Platform.OS === "web" && typeof window !== "undefined") window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(t);
      sub.remove();
      if (Platform.OS === "web" && typeof window !== "undefined") window.removeEventListener("pagehide", onHide);
      closeAll();
      spaceFlush();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** 傳入目前看得到（一半以上）的卡片編號。 */
  const setVisible = (ids: string[]) => {
    const now = Date.now();
    const next = new Set(ids);
    for (const id of [...shown.current.keys()]) if (!next.has(id)) close(id, now);
    for (const id of ids) if (!shown.current.has(id)) shown.current.set(id, now);
  };
  /** 打開檔案頁前：先結算停留、記一次 open。 */
  const opened = (id: string) => {
    close(id);
    spacePush({ id, kind: "open" });
    spaceFlush();
  };
  return { setVisible, opened };
}
