/** 上線步驟的規則（純計算，不碰雲端）：這次要做哪幾步、可不可以從某一步重做、什麼時候停機最好。 */

/** 這次要做的步驟，照順序。to＝做到這一步為止：那一步早就做過了，也不可以往下做（不然會一路做到停機）。 */
export function todo(names, done, to) {
  const end = to ? names.indexOf(to) : names.length - 1;
  return names.filter((n, i) => i <= end && !done[n]);
}

/** 可不可以從這一步重做。回不可以的原因，空白＝可以。 */
export function whyNot(names, state, again) {
  const at = names.indexOf(again);
  const upTo = (n) => at <= names.indexOf(n);
  if (state.openAt && upTo("開行動大學")) return "新網站已經開放了，重做會把會員剛寫進去的資料拿掉。真的要從頭來，先加 --undo 換回舊網站";
  if (state.idOpen && at > names.indexOf("停會員中心") && upTo("放上去")) return "會員中心已經開過了，要重抄請從它開始：--again 停會員中心";
  return "";
}

/**
 * 還要等幾秒才適合停機。舊網站每 10 分鐘（整點、10 分、20 分…）開始一批背景工作，多半幾分鐘內做完：
 * 在第 7 分停，上一批差不多做完了、下一批還沒開始，抄資料時最不會有人還在寫。
 */
export function untilQuiet(now) {
  const at = (now.getUTCMinutes() % 10) * 60 + now.getUTCSeconds();
  return at >= 420 && at < 480 ? 0 : (420 - at + 600) % 600;
}
