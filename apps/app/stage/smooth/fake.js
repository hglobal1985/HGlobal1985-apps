/**
 * 假的蘋果 YouTube（在播放器的小框裡跑）：快慢照 2026-12-27 在真的 iPad 上量到的分布，脾氣也照抄。
 *   從開頭播快、從中間播慢；剛開好的播放器更慢；播過的影片再來一次很快；偶爾九秒都不來；用滑的不能開聲音，只有真的點過才可以。
 * seed＝哪一輪：同一輪每次跑，每支影片的快慢都一樣，兩個版本才比得出來。
 */
export function fake(seed) {
  /** 每支影片第一次載要幾秒（從中間播）。 */
  const LATE = [0.98, 1.7, 1.6, 1.85, 1.65, 0.73, 1.42, 1.12, 1.61, 1.6, 1.59, 3.8, 4.2, 1.26, 1.37, 2.56, 0.82, 1.67, 1.59, 0.71, 1.75, 1.16, 1.99, 2.59, 0.79, 0.87, 1.19, 2.05, 0.6, 0.45];
  const AGAIN = [20, 42, 29, 8, 2, 2, 2]; // 再載一次：每 0.4 秒一格，各幾支
  const EARLY = [3, 8, 3, 3, 3]; // 從開頭播
  const rnd = (k) => {
    let h = 2166136261 ^ (seed * 2654435761);
    for (const c of k) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    for (const [a, b] of [[13, 0x5bd1e995], [15, 0x27d4eb2d]]) h = Math.imul(h ^ (h >>> a), b);
    return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
  };
  const pick = (bars, a, b) => {
    let left = a * bars.reduce((x, y) => x + y, 0);
    for (let i = 0; i < bars.length; i++) {
      if (left < bars[i]) return Math.max(180, (i + b) * 400);
      left -= bars[i];
    }
    return 3400;
  };
  const s = { id: decodeURIComponent(location.pathname.split("/").pop()), at: Number(new URLSearchParams(location.search).get("start") ?? 0), state: -1, muted: true, may: false, tap: -1e9, loaded: false, heard: false, fresh: true, gen: 0 };
  const post = (event, info) => s.heard && parent.postMessage(JSON.stringify({ event, info, id: 1, channel: "widget" }), "*");
  const tell = () => post("infoDelivery", { currentTime: s.at, playerState: s.state, duration: 6000, videoLoadedFraction: s.loaded ? Math.min(1, (s.at + 20) / 6000) : 0, videoData: { video_id: s.id } });
  const set = (x) => x !== s.state && ((s.state = x), post("onStateChange", x), tell());
  const later = (ms, f, g = s.gen) => setTimeout(() => g === s.gen && f(), ms);
  const play = () => {
    if (!s.loaded) return;
    if (!s.muted && !s.may) return set(1), void setTimeout(() => set(2), 20); // 沒拿到許可就出聲：說在播，馬上停
    later(300, () => s.state !== 2 && set(1));
    if (s.state !== 1) set(3);
  };
  const delay = () => {
    const n = Number(sessionStorage.getItem(s.id) ?? 0);
    const [a, b] = [rnd(`${s.id}-${n}`), rnd(`${s.id}b${n}`)];
    const early = s.at < 45;
    sessionStorage.setItem(s.id, n + 1);
    if (s.fresh) {
      s.fresh = false;
      if (early) return 600 + b * 700;
      sessionStorage.setItem(s.id, 0);
      return a < 0.5 ? 2300 + b * 600 : 4000 + b * 700;
    }
    if (n) return pick(AGAIN, a, b);
    if (a < 0.02) return 9000;
    return early ? pick(EARLY, a, b) : 1000 * LATE[Math.floor(a * LATE.length)];
  };
  const ready = () => ((s.loaded = true), tell(), play());
  const load = () => {
    s.gen++;
    Object.assign(s, { loaded: false, state: -1 });
    tell();
    later(delay(), ready);
  };
  const orders = {
    playVideo: play,
    pauseVideo: () => s.state !== -1 && set(2),
    mute: () => (s.muted = true),
    unMute() {
      s.muted = false;
      if (performance.now() - s.tap < 900) s.may = true;
      if (s.state === 1 && !s.may) set(2);
    },
    seekTo(to) {
      const far = Math.abs(to - s.at) > 20;
      s.at = to;
      if (!far) return tell();
      s.gen++;
      s.loaded = false;
      set(3);
      later(300 + rnd(`${s.id}s`) * 900, ready);
    },
    loadVideoById(o) {
      Object.assign(s, { id: o.videoId, at: o.startSeconds ?? 0 });
      load();
    },
  };
  addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.event === "點了") s.tap = performance.now();
    else if (m.event === "listening") {
      if (s.heard) return;
      s.heard = true;
      post("initialDelivery", { currentTime: 0, playerState: 3, duration: 6000, videoData: { video_id: s.id } });
      tell();
    } else orders[m.func]?.(...m.args);
  });
  setInterval(() => (s.state === 1 && (s.at += 0.1), tell()), 100);
  load();
}
