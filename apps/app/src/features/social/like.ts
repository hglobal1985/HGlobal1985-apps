/** 讚：按了馬上變，送不出去才退回來。訪客也可以按，「我按過了」記在他自己的手機。 */
import { api, errorText } from "@kit/data";
import { feel } from "@kit/feel";
import { sessionStore } from "@kit/session";
import { currentSkin } from "@kit/skin";
import { createStore, kv } from "@kit/store";
import { flashText } from "@kit/ui";

export type LikeKind = "play" | "clip" | "comment" | "photo" | "file";
const KEY = "hg:guest-likes";
const read = (): string[] => {
  try {
    const v: unknown = JSON.parse(kv.get(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
/** 訪客在這支手機按過的讚。 */
const pressed = createStore<readonly string[]>(read());
const mark = (id: string, on: boolean): void => {
  pressed.set((l) => (on ? [...l.filter((x) => x !== id), id].slice(-500) : l.filter((x) => x !== id)));
  kv.set(KEY, JSON.stringify(pressed.get()));
};
const isGuest = (): boolean => sessionStore.get().state === "guest";
/** 舊網站記的是教材編號。 */
const oldLiked = (lesson?: string): boolean => !!lesson && kv.get(`reels.guestLike.${lesson}`) === "1";
/** 我按過讚沒有：會員看伺服器給的，訪客看自己手機記的。 */
export const useLiked = (kind: LikeKind, id: string, server: boolean, lesson?: string): boolean => pressed.use((l) => server || (isGuest() && (l.includes(`${kind}:${id}`) || oldLiked(lesson))));

/** paint＝先把畫面改成這樣（送不出去會再叫一次改回來）；at＝在哪裡飄葉子。 */
export async function setLike(kind: LikeKind, id: string, on: boolean, paint: (on: boolean, n?: number) => void, at?: { x: number; y: number }): Promise<void> {
  const guest = isGuest();
  if (on) {
    feel("like");
    currentSkin().cheer("like", at);
  }
  if (guest) mark(`${kind}:${id}`, on);
  paint(on);
  try {
    const got = await api<{ on: boolean; n: number }>("POST", "/like", { kind, id, on });
    paint(on, got.n);
  } catch (e) {
    if (guest) mark(`${kind}:${id}`, !on);
    paint(!on);
    flashText(errorText(e), "bad");
  }
}
