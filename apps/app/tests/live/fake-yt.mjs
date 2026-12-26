/**
 * 假的 YouTube 外框：這台機器的 YouTube 常被機器人檢查擋住，測試不能靠它。長相、時間、回報照 2026-12-27 在真的 YouTube 上量到的：
 * - 上面 16～60 點是頭像和標題，下面 12～60 點是複製連結和標誌，正中間是 56 點的暫停鈕；外框多大都一樣大。
 * - 按播放、接著播、跳到別的地方，這些東西就出來，開始播以後 4 秒才收；停住時什麼都沒有；還沒播是一顆紅色大按鈕，播完是滿滿的「更多影片」。
 * - 影片永遠整支放在外框正中間。videoContentRect（影片在外框裡的位置）在真的動了以前一律先說 16:9，動了才是真的。
 */

/** shapes＝哪一支影片真正的比例（沒寫＝16:9）；ads＝哪幾支要先播廣告（只在自己的外框裡按得到「略過」，外面收不到任何通知）。 */
export async function fakeYoutube(ctx, { shapes = {}, ads = [] } = {}) {
  await ctx.route(/youtube(-nocookie)?\.com\/embed\//, (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><meta charset="utf-8">${LOOK}<script>(${frame})(${JSON.stringify(shapes)},${JSON.stringify(ads)})</script>` }));
}
const LOOK = `<style>
*{box-sizing:border-box}html,body{margin:0;height:100%;background:#000;overflow:hidden;font:700 14px sans-serif;color:#fff}
#v{position:absolute;background:repeating-conic-gradient(#3a6ea5 0 25%,#7fb2e5 0 50%) 0 0/40px 40px;border:3px solid #ff0}
#v b{position:absolute;width:26px;height:26px;background:#f0f}#v b:nth-child(1){left:0;top:0}#v b:nth-child(2){right:0;top:0}#v b:nth-child(3){left:0;bottom:0}#v b:nth-child(4){right:0;bottom:0}
.u{display:none}.on .u,.idle .u{display:block}
#t{position:absolute;left:0;top:16px;max-width:100%;height:36px;overflow:hidden;white-space:nowrap;padding-left:78px;line-height:36px}#t:before{content:"";position:absolute;left:30px;top:0;width:36px;height:36px;border-radius:50%;background:#e00}
#l{position:absolute;left:30px;bottom:12px;width:48px;height:48px;border-radius:50%;background:#0008;line-height:48px;text-align:center}
#y{position:absolute;right:24px;bottom:12px;height:48px;overflow:hidden;white-space:nowrap;line-height:48px}#m{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px;border-radius:50%;background:#0006;line-height:56px;text-align:center}
.idle #m{width:68px;height:48px;margin:-24px -34px;border-radius:12px;background:#f03;line-height:48px}
#w{display:none;position:absolute;left:50%;top:50%;width:34px;height:34px;margin:-17px;border:3px solid #fff;border-radius:50%}.wait #w{display:block}.wait #m{display:none!important}
#e{display:none;position:absolute;inset:0;background:#222;text-align:center;padding-top:30%}.end #e{display:block}
#a{display:none;position:absolute;inset:0;background:#642}#a button{position:absolute;right:0;bottom:24px;padding:12px 18px}.ad #a{display:block}
</style><div id="v"><b></b><b></b><b></b><b></b></div><div id="t" class="u">YouTube 的標題</div><div id="l" class="u">連結</div><div id="y" class="u">▶ YouTube</div><div id="m" class="u">❚❚</div><div id="w"></div><div id="e">更多影片</div><div id="a">廣告<button>略過</button></div>`;

function frame(shapes, ads) {
  const LONG = 3600;
  const q = new URLSearchParams(location.search);
  const $ = (id) => document.getElementById(id);
  const face = (name, on) => document.body.classList.toggle(name, on);
  let id = decodeURIComponent(location.pathname.split("/").pop());
  let [state, at, heard, hide, ad, moved] = [5, Number(q.get("start") ?? 0), false, 0, ads.includes(id), false];
  const post = (event, info) => heard && parent.postMessage(JSON.stringify({ event, info, id: 1, channel: "widget" }), "*");
  const place = () => {
    const r = shapes[id] ?? 16 / 9;
    const w = Math.min(innerWidth, innerHeight * r);
    Object.assign($("v").style, { width: `${w}px`, height: `${w / r}px`, left: `${(innerWidth - w) / 2}px`, top: `${(innerHeight - w / r) / 2}px` });
  };
  const rect = () => {
    const r = moved ? (shapes[id] ?? 16 / 9) : 16 / 9;
    const w = Math.min(innerWidth, innerHeight * r);
    return { left: (innerWidth - w) / 2, top: (innerHeight - w / r) / 2, width: w, height: w / r };
  };
  const info = (o) => post("infoDelivery", { currentTime: at, duration: LONG, videoLoadedFraction: 0.2, videoData: { video_id: id }, ...o });
  const set = (s) => {
    if (s === state) return;
    state = s;
    if (s === 1) moved = true;
    face("idle", s === 5);
    face("wait", s === 3 || s === -1);
    face("end", s === 0);
    if (s === 1 || s === 3) face("on", true), clearTimeout(hide), (hide = setTimeout(() => face("on", false), 4000));
    if (s === 2 || s === 0) face("on", false);
    info({ playerState: s, videoContentRect: rect() });
    post("onStateChange", s);
  };
  const run = () => (set(3), setTimeout(() => state === 3 && set(1), 150));
  const play = () => {
    if (state === 1) return;
    if (!ad) return run();
    face("ad", true);
    set(-1);
  };
  $("a").querySelector("button").onclick = () => ((ad = false), face("ad", false), run());
  const cmd = {
    playVideo: play,
    pauseVideo: () => state !== 5 && state !== -1 && set(2),
    stopVideo: () => set(5),
    seekTo: (s) => ((at = Math.min(s, LONG)), state === 1 ? run() : info({ playerState: state })),
    loadVideoById: (o) => (([id, at, moved, ad] = [o.videoId, o.startSeconds ?? 0, false, ads.includes(o.videoId)]), place(), set(-1), play()),
    cueVideoById: (o) => (([id, at, moved, ad] = [o.videoId, o.startSeconds ?? 0, false, ads.includes(o.videoId)]), place(), set(5)),
  };
  addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.event === "listening") return heard || ((heard = true), post("initialDelivery", { currentTime: at, playerState: state, duration: LONG, videoData: { video_id: id } }), post("onReady", null));
    cmd[m.func]?.(...(m.args ?? []));
  });
  addEventListener("resize", place);
  setInterval(() => {
    if (state !== 1) return;
    at += 0.25;
    if (at >= LONG) return set(0);
    info();
  }, 250);
  face("idle", true);
  place();
  if (q.get("autoplay") === "1") play();
}
