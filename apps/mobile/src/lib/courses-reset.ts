// 點底部選單「課程」＝一律回到寰宇大學「所有系列」檢視（杜杜龍 2026-11-21）：按鈕呼叫 requestCoursesReset()，
// 寰宇大學畫面（CoursesView）訂閱後把自己的狀態全部還原；畫面還沒建立時（從課程內頁等回來）由 consumeCoursesReset 補做。
type Fn = () => void;
const subs = new Set<Fn>();
let pending = false;
export function requestCoursesReset() {
  pending = true;
  subs.forEach((f) => f());
}
export function onCoursesReset(f: Fn) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}
/** 畫面剛建立時呼叫：有還沒處理的要求就回傳 true 並清掉。 */
export function consumeCoursesReset() {
  const p = pending;
  pending = false;
  return p;
}
export function clearCoursesReset() {
  pending = false;
}

/**
 * 課程主畫面現在是不是「主頁」（所有系列、沒有中心、沒有搜尋、沒有分類／品牌／獎銜篩選；杜杜龍 2026-12-08）。
 * 給底部選單「再按一次返回主頁」提示用：key＝目前畫面狀態，換模式、換篩選都會變，提示就再出現一次。
 */
let homeState = { home: true, key: "" };
const homeSubs = new Set<(s: typeof homeState) => void>();
export function setCoursesHome(home: boolean, key: string) {
  if (homeState.home === home && homeState.key === key) return;
  homeState = { home, key };
  homeSubs.forEach((f) => f(homeState));
}
export function getCoursesHome() {
  return homeState;
}
export function onCoursesHome(f: (s: typeof homeState) => void) {
  homeSubs.add(f);
  return () => {
    homeSubs.delete(f);
  };
}
