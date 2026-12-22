/**
 * 首頁短影音的行為紀錄（杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md）：
 * 目前畫面上那一支開始計時，滑走時記下停留秒數（dwell）；停留超過 1 秒另記一次「出現過」（impression，推薦時排到後面）；
 * 按「看完整版」記 open。先存在記憶體，每 10 秒或離開頁面時一次送出；訪客只送 view（觀看次數），其他不送（伺服器也不記）。
 * 觀看次數（杜杜龍 2026-12-22）：真的播放滿 3 秒記一次 view（訪客也算），這次開著 App 期間同一支只算一次；伺服器把它加到課程的點閱數。
 * 試看一分鐘不算「學習中」：這裡只記短影音自己的行為，不碰課程的學習紀錄。
 */
import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { api } from "@/api/client";

type ReelEvent = { id: string; kind: "impression" | "dwell" | "open" | "view"; sec?: number };
/** 這次開著 App 期間已經算過觀看的短影音（滑回來重看不再加）。 */
const viewed = new Set<string>();
const FLUSH_MS = 10_000;
const queue: ReelEvent[] = [];
let enabled = false;

function flush() {
  if (!queue.length) return;
  const events = queue.splice(0, 100);
  void api("POST", "/reels/event", { events }).catch(() => undefined);
  if (queue.length) flush();
}

export function useReelTracker(loggedIn: boolean) {
  const cur = useRef<{ id: string; at: number } | null>(null);
  const impressed = useRef(new Set<string>());
  enabled = loggedIn;
  const push = (e: ReelEvent) => {
    if (enabled || e.kind === "view") queue.push(e);
  };
  const close = () => {
    const c = cur.current;
    if (!c) return;
    cur.current = null;
    const sec = Math.round((Date.now() - c.at) / 100) / 10;
    push({ id: c.id, kind: "dwell", sec });
    if (sec >= 1 && !impressed.current.has(c.id)) {
      impressed.current.add(c.id);
      push({ id: c.id, kind: "impression" });
    }
  };
  useEffect(() => {
    const t = setInterval(flush, FLUSH_MS);
    const sub = AppState.addEventListener("change", (s) => {
      if (s !== "active") (close(), flush());
    });
    const onHide = () => (close(), flush());
    if (Platform.OS === "web" && typeof window !== "undefined") window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(t);
      sub.remove();
      if (Platform.OS === "web" && typeof window !== "undefined") window.removeEventListener("pagehide", onHide);
      close();
      flush();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** 現在畫面上的那一支（null＝四格或沒有）。 */
  const setActive = (id: string | null) => {
    if (cur.current?.id === id) return;
    close();
    if (id) cur.current = { id, at: Date.now() };
  };
  /** 按「看完整版」前：結算停留、記一次 open。 */
  const opened = (id: string) => {
    close();
    push({ id, kind: "open" });
    flush();
  };
  /** 播放滿 3 秒：算一次觀看（同一支只算一次）。 */
  const watched = (id: string) => {
    if (viewed.has(id)) return;
    viewed.add(id);
    push({ id, kind: "view" });
  };
  return { setActive, opened, pause: close, watched };
}
