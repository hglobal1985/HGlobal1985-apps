/**
 * 節日佈景自動換（規則在 packages/shared/src/festival.ts）：開機時先決定要穿哪一款，時間到了自己換過去、換回來。
 * 畫面一開始就要是對的那一款，所以外框等它（skinReady）；程式檔太慢就先用經典校園，好了再換，不讓人對著空白等。
 */
import { nextTurn, type Run, runNow, skinFor } from "../../../shared/src/festival.ts";
import { festivalStore } from "../session/session.ts";
import { getPrefs, prefsStore, setPrefs } from "../store/prefs.ts";
import { createStore } from "../store/store.ts";
import { markSkin } from "./mark";
import { wearSkin } from "./skin.tsx";

/** 現在是哪一檔；沒有過節就 null。 */
export const festNow = createStore<Run | null>(null);
/** 可以開始畫了。 */
export const skinReady = createStore(false);
const PATIENCE = 3500;
/** 瀏覽器的鬧鐘最久只能設二十四天。 */
const FAR = 20 * 86_400_000;
let alarm: ReturnType<typeof setTimeout> | undefined;

const want = (): string => skinFor(festivalStore.get(), getPrefs().away, Date.now());
function wear(): Promise<void> {
  const [runs, now] = [festivalStore.get(), Date.now()];
  const run = runNow(runs, now);
  if (run?.key !== festNow.get()?.key || run?.to !== festNow.get()?.to) festNow.set(run);
  clearTimeout(alarm);
  const at = nextTurn(runs, now);
  if (at) alarm = setTimeout(() => void wear(), Math.min(at - now + 200, FAR));
  markSkin(want());
  return wearSkin(want(), skinReady.get());
}
/** 開機呼叫一次（要在登入狀態放好之後）。 */
export function startSkin(): void {
  const go = () => skinReady.set(true);
  void wear().then(go, go);
  if (want() === "classic") go();
  else setTimeout(go, PATIENCE);
  festivalStore.subscribe(() => void wear());
  let away = getPrefs().away;
  prefsStore.subscribe(() => {
    if (getPrefs().away === away) return;
    away = getPrefs().away;
    void wear();
  });
}
/** 會員在過節的時候自己切：on＝用節日的；false＝這一檔用回經典校園。下一檔照樣自動換。只記最近幾檔。 */
export function likeFest(run: Run, on: boolean): void {
  const rest = getPrefs().away.filter((k) => k !== run.key);
  setPrefs({ away: on ? rest : [...rest, run.key].slice(-8) });
}
