/**
 * 首頁短影音的行為紀錄（杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md）：
 * 目前畫面上那一支開始計時，滑走時記下停留秒數（dwell）；停留超過 1 秒另記一次「出現過」（impression，推薦時排到後面）；
 * 按「看完整版」記 open。先存在記憶體，每 10 秒或離開頁面時一次送出。
 * 訪客（杜杜龍 2026-12-22 短影音成效）：view、dwell、open 都送，伺服器只加總成「每天每支幾次」，不記是誰；impression 只有會員送。clip＝這支片段幾秒（算「看完一整段」用）。
 * 觀看次數（杜杜龍 2026-12-22）：真的播放滿 3 秒記一次 view（訪客也算）；每「滑到一次」算一次（滑走再滑回來會再算，原地無限重播不重複算）；伺服器加到這一支教材的觀看次數與課程點閱數。
 * 幾秒開始播（杜杜龍 2026-12-23）：每支從輪到它到真的動了等多久記一次 start（訪客也記；伺服器只加總成每天每支每種手機，不記是誰）。
 * 試看一分鐘不算「學習中」：這裡只記短影音自己的行為，不碰課程的學習紀錄。
 */
import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { api, type ReelPlat } from "@/api/client";

type ReelEvent = { id: string; kind: "impression" | "dwell" | "open" | "view" | "start"; sec?: number; clip?: number; plat?: ReelPlat; first?: boolean; ok?: boolean };
/** 這一次停在畫面上已經算過觀看的短影音（滑走就清掉，滑回來再看滿 3 秒會再算一次；原地重播不重複算）。 */
const viewed = new Set<string>();
const FLUSH_MS = 10_000;
const queue: ReelEvent[] = [];
let enabled = false;
/** 這次打開 App 之後第一支（連播放程式都要重新下載，本來就比較慢，分開看）。 */
let opening = true;
function platOf(): ReelPlat {
  if (Platform.OS !== "web" || typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  if (/iPhone|iPod/.test(ua)) return "iphone";
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ipad";
  return /Android/.test(ua) ? "android" : "other";
}

function flush() {
  if (!queue.length) return;
  const events = queue.splice(0, 100);
  void api("POST", "/reels/event", { events }).catch(() => undefined);
  if (queue.length) flush();
}

export function useReelTracker(loggedIn: boolean) {
  const cur = useRef<{ id: string; at: number; clip: number } | null>(null);
  const impressed = useRef(new Set<string>());
  enabled = loggedIn;
  const push = (e: ReelEvent) => {
    if (enabled || e.kind !== "impression") queue.push(e);
  };
  const close = () => {
    const c = cur.current;
    if (!c) return;
    cur.current = null;
    viewed.delete(c.id);
    const sec = Math.round((Date.now() - c.at) / 100) / 10;
    push({ id: c.id, kind: "dwell", sec, clip: c.clip });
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
  const setActive = (id: string | null, clip = 0) => {
    if (cur.current?.id === id) return;
    close();
    if (id) cur.current = { id, at: Date.now(), clip };
  };
  /** 按「看完整版」前：結算停留、記一次 open。 */
  const opened = (id: string) => {
    close();
    push({ id, kind: "open" });
    flush();
  };
  /** 播放滿 3 秒：算一次觀看（這一次停留只算一次）；真的算了回傳 true（畫面上的數字馬上 +1）。 */
  const watched = (id: string): boolean => {
    if (viewed.has(id)) return false;
    viewed.add(id);
    push({ id, kind: "view" });
    return true;
  };
  /** 這一支等了幾毫秒才開始播（ok＝false：沒等到就滑走了）。 */
  const timed = (id: string, ms: number, ok: boolean) => {
    push({ id, kind: "start", sec: Math.round(ms / 10) / 100, plat: platOf(), first: opening, ok });
    opening = false;
  };
  return { setActive, opened, pause: close, watched, timed };
}
