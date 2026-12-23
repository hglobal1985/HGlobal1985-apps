// 開站第一刻要先做的事（杜杜龍 2026-12-22、2026-12-23：第一次進短影音要更快；規則見 docs/rules/reels-home.md）。
// 放在網頁裡、App 程式之前，和 App 程式同時進行，不必等它下載完：
// ① 先抓版面的程式檔：以前要等主程式跑起來才一個接一個抓，中間整個畫面空白。
// ② 打開首頁（短影音）：先抓短影音頁的程式檔、跟 YouTube 連好線、先問第一批推薦（reel-early.ts 直接拿這一份來用）。
// ③ 打開別的頁面：等 5 秒空下來，再把短影音頁的程式檔抓下來放著，之後第一次按「短影音」不用等。
// 不在這裡先建播放器再搬進畫面：2026-12-22 實測搬動後 YouTube 有一半機會不播，反而要等更久。
// __HG_LAYOUT__、__HG_REELS__ 由 embed-static.mjs 換成實際的檔名。
/* global __HG_LAYOUT__, __HG_REELS__ */
(function () {
  function hint(rel, href, as) {
    var l = document.createElement("link");
    l.rel = rel;
    if (as) l.as = as;
    l.href = href;
    document.head.appendChild(l);
  }
  __HG_LAYOUT__.forEach(function (h) {
    hint("preload", h, "script");
  });
  var reels = __HG_REELS__;
  if (location.pathname !== "/") {
    addEventListener("load", function () {
      setTimeout(function () {
        hint("preload", reels, "script");
      }, 5000);
    });
    return;
  }
  hint("preload", reels, "script");
  ["https://www.youtube-nocookie.com", "https://www.google.com", "https://i.ytimg.com"].forEach(function (h) {
    hint("preconnect", h);
  });
  // 分享連結打開的那一支、加入主畫面的通行證（?t=，馬上會登入）都由 App 處理，不先問。
  if (/[?&](reel|lesson|rp|c|at|t)=/.test(location.search)) return;
  try {
    if (sessionStorage.getItem("hglobal:learn:view-as")) return; // 檢視身份：交給 App 自己問
    var ls = localStorage;
    var t = ls.getItem("hglobal:learn:session-token");
    if (!t && Number(ls.getItem("hglobal.learn.access-expiry")) > Date.now() + 5000) t = ls.getItem("hglobal.learn.access");
    // 登入過但憑證要換新：交給 App 換好再問，不可以先當成訪客問（會拿到訪客的推薦）。
    if (!t && (ls.getItem("hglobal:learn:last-member") || ls.getItem("hglobal.learn.refresh"))) return;
    var h = { "x-client-platform": "web" };
    if (t) h.authorization = "Bearer " + t;
    var p = fetch("/api/v2/reels/feed", { headers: h }).then(function (r) {
      return r.ok ? r.json() : null;
    });
    p.catch(function () {});
    window.__hgFeed = p;
  } catch {
    /* 讀不到就由 App 自己問 */
  }
})();
