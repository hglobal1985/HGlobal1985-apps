/** 「走過的頁面」紀錄的純計算（不碰瀏覽器，方便測試）；用法見 nav-trail.ts。 */
const pathOf = (u: string) => u.split("?")[0]!.replace(/\/+$/, "") || "/";

/** 記一筆：和最後一筆同一頁（只是網址參數變了）就更新那一筆；等於倒數第二筆＝使用者回上一頁，拿掉最後一筆。 */
export function trailPush(trail: string[], url: string): string[] {
  const t = [...trail];
  const last = t[t.length - 1];
  if (last === url) return t;
  if (t.length >= 2 && t[t.length - 2] === url) t.pop();
  else if (last !== undefined && pathOf(last) === pathOf(url)) t[t.length - 1] = url;
  else t.push(url);
  return t;
}
/** 找上一頁：把結尾和目前同一頁的紀錄拿掉，剩下的最後一筆就是實際走進來的那一頁。 */
export function trailPrev(trail: string[], current: string): { trail: string[]; prev: string | null } {
  const t = [...trail];
  while (t.length && pathOf(t[t.length - 1]!) === pathOf(current)) t.pop();
  return { trail: t, prev: t[t.length - 1] ?? null };
}
