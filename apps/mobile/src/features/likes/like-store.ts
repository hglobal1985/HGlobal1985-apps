import { useCallback, useEffect, useSyncExternalStore } from "react";
import { api } from "@/api/client";
import { useSession } from "@/state/session";
import { flashText } from "@/ui/flash-notice";

/**
 * 教材的讚（杜杜龍 2026-12-23，規則見 docs/rules/comments.md「以教材為單位」）：課程頁（播放器下方、清單每一列）與短影音是同一個讚、同一個數字。
 * 這裡記「這次開啟期間按過的結果」：在哪裡按，其他地方（同一支影片放在別的地方也算）馬上一起變，不必重新讀取整門課。
 * 會員按過沒＝伺服器說的；訪客伺服器只累計人數，「我按過了」記在這台裝置的瀏覽器。
 */
export type LikeState = { on: boolean; n: number };
type Server = { likes?: number; liked?: boolean };
/** base＝按下去那時畫面上的伺服器數字：之後讀到新的數字就以新的為準。 */
type Kept = LikeState & { base: number };

const kept = new Map<string, Kept>();
const listeners = new Map<string, Set<() => void>>();
const watchers = new Set<(ids: string[], s: LikeState) => void>();
const busy = new Set<string>();
let owner = "";
/** 換人登入／登出：上一個人按的不能留著。 */
function own(sub: string) {
  if (owner === sub) return;
  owner = sub;
  kept.clear();
}

const guestKey = (id: string) => `reels.guestLike.${id}`; // 名稱沿用短影音的，之前按過的才認得
const guestMem = new Map<string, boolean>();
export function guestLiked(id: string): boolean {
  if (guestMem.has(id)) return guestMem.get(id)!;
  let on = false;
  try {
    on = globalThis.localStorage?.getItem(guestKey(id)) === "1";
  } catch {
    /* 讀不到＝沒按過 */
  }
  guestMem.set(id, on);
  return on;
}
function setGuest(id: string, on: boolean) {
  guestMem.set(id, on);
  try {
    if (on) globalThis.localStorage?.setItem(guestKey(id), "1");
    else globalThis.localStorage?.removeItem(guestKey(id));
  } catch {
    /* 無痕模式存不了就只記在這次開啟期間 */
  }
}

/** 畫面要顯示的：這次按的結果，還是伺服器的（伺服器的已經包含這次按的就用伺服器的，別人按的才會更新）。 */
function resolve(k: Kept | undefined, s: Server, id: string, sub: string): LikeState {
  const n = s.likes ?? 0;
  if (sub) return k && k.on !== !!s.liked ? k : { on: !!s.liked, n };
  return { on: guestLiked(id), n: k && k.base === n ? k.n : n };
}

function put(ids: string[], v: Kept | null) {
  for (const id of ids) {
    if (v) kept.set(id, v);
    else kept.delete(id);
    listeners.get(id)?.forEach((f) => f());
  }
}

/** 按讚／收回：先改畫面再送出，失敗改回來。reel＝在短影音按的（算進短影音成效）。 */
export async function sendLike(id: string, now: LikeState, base: number, sub: string, reel = false): Promise<void> {
  if (busy.has(id)) return;
  busy.add(id);
  own(sub);
  const before = kept.get(id) ?? null;
  const apply = (ids: string[], v: Kept | null, s: LikeState) => {
    if (!sub) for (const x of ids) setGuest(x, s.on);
    put(ids, v);
    watchers.forEach((f) => f(ids, s));
  };
  const next: Kept = { on: !now.on, n: Math.max(0, now.n + (now.on ? -1 : 1)), base };
  apply([id], next, next);
  try {
    const r = await api<{ on: boolean; likes: number; ids?: string[] }>("POST", reel ? "/reels/like" : `/lessons/${encodeURIComponent(id)}/like`, { id, on: next.on });
    const s = { on: r.on, n: r.likes, base };
    apply(r.ids?.length ? r.ids : [id], s, s);
  } catch (e) {
    apply([id], before, now);
    flashText((e as Error).message);
  } finally {
    busy.delete(id);
  }
}

/** 一筆教材現在的讚與按下去的動作。 */
export function useLike(id: string, server: Server): LikeState & { toggle: () => void } {
  const sub = useSession().member?.sub ?? "";
  own(sub);
  const subscribe = useCallback(
    (f: () => void) => {
      const set = listeners.get(id) ?? new Set();
      listeners.set(id, set.add(f));
      return () => {
        set.delete(f);
        if (!set.size) listeners.delete(id);
      };
    },
    [id],
  );
  const k = useSyncExternalStore(subscribe, () => kept.get(id), () => undefined);
  const s = resolve(k, server, id, sub);
  return { ...s, toggle: () => void sendLike(id, s, server.likes ?? 0, sub) };
}

/** 短影音的清單用：任何地方按了讚就告訴它（ids＝同一筆教材的所有編號）。 */
export function useLikeWatch(f: (ids: string[], s: LikeState) => void) {
  useEffect(() => {
    watchers.add(f);
    return () => void watchers.delete(f);
  }, [f]);
}
