/** 在瀏覽器裡面跑：看這一頁有沒有跑版。回一句一句的中文。 */
export function check({ phone }) {
  const out = [];
  const W = innerWidth;
  const shown = (e) => {
    if (e.closest("[inert]")) return false;
    const s = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && Number(s.opacity) > 0.05;
  };
  const say = (e) => {
    const t = (e.getAttribute("aria-label") || e.innerText || e.tagName).replace(/\s+/g, " ").trim();
    return `「${t.slice(0, 24)}」`;
  };
  const some = (list, n = 4) => `${list.slice(0, n).join("、")}${list.length > n ? `…共 ${list.length} 個` : ""}`;
  /** 自己直接有字的那一層。 */
  const words = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
  /** 往上找：有沒有一層可以左右滑、或本來就會把多的裁掉。 */
  const clipped = (e) => {
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const x = getComputedStyle(p).overflowX;
      if (x === "auto" || x === "scroll") return p.dataset.scroll === "main" ? false : p.scrollWidth > p.clientWidth + 1 ? "滑" : false;
      if ((x === "hidden" || x === "clip") && p.getBoundingClientRect().right <= W + 1) return "裁";
    }
    return false;
  };
  const all = [...document.querySelectorAll("#root *")].filter(shown);

  const wide = all.filter((e) => {
    const r = e.getBoundingClientRect();
    return (r.right > W + 1.5 || r.left < -1.5) && r.width < W * 3 && (words(e) || e.matches("button,a,[role=button],input,img")) && !clipped(e);
  });
  if (wide.length) out.push(`超出畫面：${some(wide.map((e) => `${say(e)}到 ${Math.round(e.getBoundingClientRect().right)}`))}`);
  for (const m of document.querySelectorAll('[data-scroll="main"]')) if (shown(m) && m.scrollWidth > m.clientWidth + 1) out.push(`整頁可以左右滑（寬 ${m.scrollWidth}，畫面 ${m.clientWidth}）`);

  const cut = all.filter((e) => {
    if (!words(e)) return false;
    const s = getComputedStyle(e);
    if (s.overflow === "visible" && s.overflowX === "visible") return false;
    const clamp = s.webkitLineClamp !== "none" || s.textOverflow === "ellipsis";
    return (e.scrollWidth > e.clientWidth + 2 && !clamp) || (e.scrollHeight > e.clientHeight + 6 && !clamp);
  });
  if (cut.length) out.push(`字被切掉：${some(cut.map(say))}`);
  // 自己沒有裁，但被外面那一層裁掉一半的字。
  const half = all.filter((e) => {
    if (!words(e)) return false;
    const r = e.getBoundingClientRect();
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.overflowX === "auto" || s.overflowX === "scroll" || s.overflowY === "auto" || s.overflowY === "scroll") return false;
      if (s.overflowX === "hidden" || s.overflowX === "clip") {
        const q = p.getBoundingClientRect();
        return q.width > 0 && q.height > 0 && (r.right > q.right + 3 || r.bottom > q.bottom + 4) && r.left < q.right && r.top < q.bottom;
      }
    }
    return false;
  });
  if (half.length) out.push(`字被外框切掉：${some(half.map(say))}`);

  const press = all.filter((e) => e.matches('button,a[href],[role="button"],[role="tab"],[role="switch"],[role="checkbox"],[role="radio"],[role="menuitem"]') && !e.closest('[aria-hidden="true"]'));
  const nameless = press.filter((e) => !(e.getAttribute("aria-label") || e.innerText.trim() || e.querySelector("img[alt]:not([alt=''])")));
  if (nameless.length) out.push(`按鈕沒有名字：${nameless.length} 個`);
  const nested = press.filter((e) => e.parentElement?.closest('button,a[href],[role="button"],[role="switch"]'));
  if (nested.length) out.push(`按鈕裡面包著按鈕：${some(nested.map(say))}`);
  if (phone) {
    const small = press.filter((e) => {
      const r = e.getBoundingClientRect();
      // 圖表的長條：一根一根很細，但整條高度都按得到。
      return (r.width < 30 || r.height < 28) && !(r.width < 30 && r.height >= 100) && getComputedStyle(e).display !== "inline";
    });
    if (small.length) out.push(`按鈕太小：${some(small.map((e) => `${say(e)}${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`))}`);
  }

  // 上方工具列：最右邊一律是靜音鈕、只有一顆（@kit/ui 的 SoundKey），沒有鈴鐺。
  for (const bar of all.filter((e) => e.dataset.bar === "top")) {
    const keys = press.filter((e) => bar.contains(e)).sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right);
    const mute = keys.filter((e) => /^現在(是靜音|有聲音)/.test(e.getAttribute("aria-label") ?? ""));
    const gap = mute.length ? Math.round(W - mute[0].getBoundingClientRect().right) : 0;
    if (mute.length !== 1) out.push(`工具列上有 ${mute.length} 顆靜音鈕`);
    else if (mute[0] !== keys[0] || gap > 14) out.push(`工具列最右邊不是靜音鈕，是${say(keys[0])}（靜音鈕離右邊 ${gap}）`);
    if (keys.some((e) => e.matches('[href*="/chat"]:not([href*="as="])') && !/返回|回到/.test(e.getAttribute("aria-label") ?? ""))) out.push("工具列上有鈴鐺");
  }

  const text = document.getElementById("root")?.innerText ?? "";
  const odd = text.match(/undefined|\bNaN\b|\[object|Invalid Date|\bnull\b|Infinity/);
  if (odd) out.push(`奇怪的字：…${text.slice(Math.max(0, odd.index - 12), odd.index + 20).replace(/\s+/g, " ")}…`);
  const english = text.match(/\b(error|failed|loading|unknown|not found|submit|cancel|save|delete)\b/i);
  if (english) out.push(`畫面上有英文：…${text.slice(Math.max(0, english.index - 12), english.index + 24).replace(/\s+/g, " ")}…`);
  for (const w of ["這裡暫時打不開", "網站正在升級中", "正在做"]) if (text.includes(w)) out.push(`畫面寫著「${w}」`);

  // 捲到最下面：最後的按鈕不可以被底部分頁或浮著的鈕蓋住。
  const main = [...document.querySelectorAll('[data-scroll="main"]')].find((e) => shown(e) && e.clientHeight > 200);
  if (main) {
    // 元件自己換掉了 scrollTo（吃的是物件），直接改 scrollTop 才準。
    main.scrollTop = main.scrollHeight;
    const hid = press.filter((e) => {
      if (!main.contains(e)) return false;
      const r = e.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      if (y < innerHeight * 0.6 || y > innerHeight || x < 0 || x > W) return false;
      // 橫著滑的那一排，還沒滑出來的本來就看不到，不算被蓋住。
      for (let up = e.parentElement; up && up !== main; up = up.parentElement) {
        const box = up.getBoundingClientRect();
        if ((x < box.left || x > box.right) && getComputedStyle(up).overflowX !== "visible") return false;
      }
      const top = document.elementFromPoint(x, y);
      return top && !e.contains(top) && !top.contains(e);
    });
    if (hid.length) out.push(`捲到最下面被蓋住：${some(hid.map(say))}`);
    main.scrollTop = 0;
  }
  return out;
}
