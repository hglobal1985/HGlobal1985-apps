/** 這支手機的個人偏好（深色、簡單畫面、字體、聲音、震動、音樂）。畫面用 usePrefs()，改用 setPrefs()。 */
import { kv, kvReady } from "./kv";
import { createStore } from "./store.ts";
import { OLD_ELDER_KEY, PREFS_KEY, readPrefs, type Prefs, withPatch } from "./prefs-core.ts";

const load = (): Prefs => readPrefs(kv.get(PREFS_KEY), kv.get(OLD_ELDER_KEY));
export const prefsStore = createStore<Prefs>(load());
// 手機 App 要等儲存的東西讀完才知道；網頁這裡等於什麼都沒做。
void kvReady.then(() => {
  const next = load();
  if (JSON.stringify(next) !== JSON.stringify(prefsStore.get())) prefsStore.set(next);
});

export type { Prefs };
export const getPrefs = (): Prefs => prefsStore.get();
export function setPrefs(patch: Partial<Prefs>): void {
  prefsStore.set((old) => withPatch(old, patch));
  kv.set(PREFS_KEY, JSON.stringify(prefsStore.get()));
}
export const usePrefs = (): Prefs => prefsStore.use();
