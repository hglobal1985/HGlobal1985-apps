// 底部主選單「人已經在這個分頁，再按一次同一顆」＝回到該分頁的首頁（杜杜龍 2026-11-25 首頁；2026-12-18 擴大到搜尋、聊天、我、設定，和「課程」一樣）。
// 按鈕呼叫 requestHomeReset(分頁代號)，各分頁畫面用 onHomeReset(做法, 分頁代號) 訂閱後自行回到預設狀態（清搜尋字、切回「全部」…）；
// 共用 Screen 也會訂閱：目前看得到的那一頁自動捲回最上面，每一頁不用自己寫。
type Fn = () => void;
const subs = new Map<string, Set<Fn>>();
const any = new Set<Fn>();
export const requestHomeReset = (key = "home") => {
  subs.get(key)?.forEach((f) => f());
  any.forEach((f) => f());
};
export function onHomeReset(f: Fn, key = "home") {
  let set = subs.get(key);
  if (!set) subs.set(key, (set = new Set()));
  set.add(f);
  return () => {
    set!.delete(f);
  };
}
/** 任何分頁再按一次都通知（共用 Screen 用來捲回最上面）。 */
export function onAnyTabReset(f: Fn) {
  any.add(f);
  return () => {
    any.delete(f);
  };
}
