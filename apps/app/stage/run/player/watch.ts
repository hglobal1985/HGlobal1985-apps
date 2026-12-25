/**
 * 看門狗：畫面上這支沒有自己動起來就幫它。門檻是舊網站在真的 iPhone 上調出來的（2026-12-23），改之前先讀 docs/rules/reels-home.md。
 *
 *   有回應但停著：1.5 秒、3 秒各再叫它播一次 → 4 秒重建 → 還不動就請使用者點一下。
 *   還在下載（網路慢）不算卡住，給它 7～8 秒。
 *   播到一半等資料超過 0.8 秒、或剛回來超過 1.2 秒沒動，疊一隻小瓢蟲。
 *
 * 只做判斷（純函式＋一份狀態），不碰畫面和播放器，所以測得到。
 */
export const NUDGE_MS = 1500;
export const START_MS = 4000;
export const LOAD_MS = 8000;
export const BUFFER_MS = 7000;
export const PLAY_MS = 9000;
export const DEAD_MS = 2000;
export const SLOW_MS = 1200;
export const WAIT_MS = 800;
export const AGAIN_MS = 1000;

export type Dog = {
  /** 上一次「有前進」的時間。 */
  at: number;
  heard: boolean;
  /** 從什麼時候開始等資料；0＝沒在等。 */
  waiting: number;
  moved: boolean;
  /** 從別的地方回來、還沒動。 */
  back: boolean;
  nudged: number;
  built: number;
  off: boolean;
  denied: boolean;
  asked: boolean;
};
export const newDog = (at: number, back = false): Dog => ({ at, heard: false, waiting: 0, moved: back, back, nudged: 0, built: 0, off: false, denied: false, asked: false });

export type Bark = { do: "none" | "nudge" | "rebuild" | "ask"; slow: boolean };
/** 每 0.3 秒看一次。會直接改 d（記下叫過幾次）。 */
export function look(d: Dog, now: number, online: boolean, hidden: boolean): Bark {
  const none: Bark = { do: "none", slow: false };
  if (hidden) return (d.at = now), none; // 切到背景不算卡住
  if (!online) return (d.off = true), (d.at = now), { do: "none", slow: !d.moved || !!d.waiting };
  if (d.off) {
    // 網路回來了：沒在播的直接重來，不用等。
    d.off = false;
    if (!d.moved || d.waiting || d.asked) return Object.assign(d, { at: now, asked: false, nudged: 0, built: 0, heard: false, waiting: 0 }), { do: "rebuild", slow: true };
  }
  const idle = now - d.at;
  const slow = !d.moved || (d.back && idle > SLOW_MS) || (!!d.waiting && now - d.waiting > WAIT_MS);
  if (d.asked) return none;
  const rolling = d.moved && !d.back;
  if (d.heard && !d.waiting && !rolling) {
    if (d.denied && idle > 500) return (d.asked = true), { do: "ask", slow: false };
    if (d.nudged < 2 && idle > NUDGE_MS * (d.nudged + 1)) return d.nudged++, { do: "nudge", slow };
  }
  const limit = rolling ? PLAY_MS : d.heard ? (d.waiting ? BUFFER_MS : START_MS) : d.back ? DEAD_MS : LOAD_MS;
  if (idle < limit - (d.built && !rolling ? AGAIN_MS : 0)) return { do: "none", slow };
  if (d.built >= 1) return (d.asked = true), { do: "ask", slow: false };
  Object.assign(d, { built: d.built + 1, at: now, nudged: 0, heard: false, waiting: 0 });
  return { do: "rebuild", slow: true };
}
/** 影片往前走了。 */
export const progress = (d: Dog, now: number): void => void Object.assign(d, { at: now, moved: true, back: false, waiting: 0, nudged: 0, built: 0, asked: false });
export function waits(d: Dog, now: number, on: boolean): void {
  if (on && !d.waiting) d.asked = false; // 開始下載了＝有在動
  d.waiting = on ? d.waiting || now : 0;
}

/**
 * iPhone 現在准不准靜音自動播：低耗電模式連靜音都不准，YouTube 又不會說原因。
 * 用一支看不見、1 秒的黑畫面試播，被拒絕就馬上請使用者點一下，不讓人空等。
 */
const TINY = "data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMPbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAjl0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAA+gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAPoAAAAAAABAAAAAAGxbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAAAQABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABXG1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAARxzdGJsAAAAuHN0c2QAAAAAAAAAAQAAAKhhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFUxhdmM2MC4zMS4xMDIgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAALmF2Y0MBQsAK/+EAFmdCwArZHsBEAAADAAQAAAMACDxImSABAAVoy4PLIAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAAACQAAAAkAAAABhzdHRzAAAAAAAAAAEAAAABAABAAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAAQAAAAEAAAAUc3RzegAAAAAAAAASAAAAAQAAABRzdGNvAAAAAAAAAAEAAAM/AAAAYnVkdGEAAABabWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAtaWxzdAAAACWpdG9vAAAAHWRhdGEAAAABAAAAAExhdmY2MC4xNi4xMDAAAAAIZnJlZQAAABptZGF0AAAADmWIhAV///8PRQABQt+A";
let asked: Promise<boolean> | null = null;
addEventListenerSafe("visibilitychange", () => (asked = null)); // 去設定關掉低耗電再回來：重新問
function addEventListenerSafe(e: string, f: () => void) {
  if (typeof document !== "undefined") document.addEventListener(e, f);
}
export function autoplayDenied(): Promise<boolean> {
  return (asked ??= new Promise<boolean>((done) => {
    const v = document.createElement("video");
    v.muted = v.playsInline = true;
    v.setAttribute("muted", "");
    v.setAttribute("playsinline", "");
    v.src = TINY;
    setTimeout(() => done(false), 2000);
    v.play().then(() => (v.pause(), done(false)), (e: unknown) => done((e as { name?: string } | null)?.name === "NotAllowedError"));
  }));
}
