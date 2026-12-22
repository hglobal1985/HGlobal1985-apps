// 短影音第一支加快（杜杜龍 2026-12-22：安卓進首頁還要等約 3 秒；規則見 docs/rules/reels-home.md）。
// 放在網頁裡、App 程式之前：打開首頁時先跟 YouTube 連好線，App 程式下載完就能立刻載入影片。
// 不在這裡先建播放器再搬進畫面：2026-12-22 實測搬動後 YouTube 有一半機會不播，反而要等更久。
(function () {
  if (location.pathname !== "/") return;
  ["https://www.youtube-nocookie.com", "https://www.google.com", "https://i.ytimg.com"].forEach(function (h) {
    var l = document.createElement("link");
    l.rel = "preconnect";
    l.href = h;
    document.head.appendChild(l);
  });
})();
