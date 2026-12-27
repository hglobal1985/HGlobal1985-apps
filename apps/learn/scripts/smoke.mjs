/**
 * 上線前後的自動檢查：照會員打開網站的方式，一個一個打開看。有一個不對就回報，部署腳本會換回上一版。
 * 新版還沒有流量時，用 Cloudflare 的指定版本檔頭（version）單獨試那一版，會員不受影響。
 */
const JS = /\/_expo\/static\/js\/web\/entry-[0-9a-f]+\.js/;

export async function smoke({ url, name, version, sha, paths = [], roster = true, tries = 1, wait = 4000 }) {
  const base = { "user-agent": "hg-deploy-check", ...(version ? { "Cloudflare-Workers-Version-Overrides": `${name}="${version}"` } : {}) };
  /** 剛換版的幾十秒，有的機器還是停機的那一版（回 503）：多問幾次，一直都是 503 才算不對。 */
  const get = async (path, headers = {}, left = 4) => {
    const res = await fetch(new URL(path, url), { headers: { ...base, ...headers }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
    if (res.status === 503 && left && tries > 1) return await new Promise((r) => setTimeout(r, wait / 3)), get(path, headers, left - 1);
    return { status: res.status, type: res.headers.get("content-type") ?? "", to: res.headers.get("location") ?? "", page: res.headers.get("x-hg-page") === "1", text: /image|font|audio|video/.test(res.headers.get("content-type") ?? "") ? "" : await res.text() };
  };
  const bad = [];
  const see = async (what, run) => {
    try {
      const say = await run();
      if (say) bad.push(`${what}：${say}`);
    } catch (e) {
      bad.push(`${what}：${e?.message ?? e}`);
    }
  };
  const json = async (path) => {
    const r = await get(path);
    if (r.status !== 200) throw new Error(`回 ${r.status} ${r.text.slice(0, 120)}`);
    return JSON.parse(r.text);
  };
  /** 一般頁面：打得開（「網站正在升級中」是 503）、有帶 App 的程式檔。 */
  const pageOk = (path) => see(`打開 ${path}`, async () => {
    let r = await get(path, { accept: "text/html" });
    // 課程、系列用代號打開會轉到自己的網址：跟著走一次。
    if ((r.status === 301 || r.status === 302) && new URL(r.to, url).origin === new URL(url).origin) r = await get(r.to, { accept: "text/html" });
    if (r.status !== 200) return `回 ${r.status}${r.to ? `，轉去 ${r.to}` : ""}`;
    return r.page && JS.test(r.text) ? "" : "沒有帶 App 的程式檔";
  });
  for (let i = 0; i < tries; i++) {
    if (i) await new Promise((r) => setTimeout(r, wait));
    bad.length = 0;
    await Promise.all([
      see("版本", async () => {
        const v = await json("/api/v2/version");
        return v.sha !== sha ? `是 ${String(v.sha).slice(0, 7)}，不是這一版` : v.closed ? "還在停機" : "";
      }),
      ...["/", "/home", "/find", "/chat", "/me", ...paths].map(pageOk),
      see("登入方式", async () => ((await json("/api/v3/session/ways")).ways?.length || !roster ? "" : "一個都沒有")),
      see("短影音", async () => ((await json("/api/v3/reels/feed?tab=for")).items?.length ? "" : "一支都沒有")),
      see("舊網址", async () => {
        const r = await get("/learning?tab=badges");
        return r.status === 302 && r.to.startsWith("/me") ? "" : `回 ${r.status}，轉去 ${r.to || "（沒有）"}`;
      }),
      see("程式檔", async () => {
        const js = JS.exec((await get("/home", { accept: "text/html" })).text)?.[0];
        if (!js) return "首頁沒有寫程式檔的網址";
        const r = await get(js);
        return r.status === 200 && r.type.includes("javascript") ? "" : `${js} 回 ${r.status}`;
      }),
      see("離線程式", async () => {
        const r = await get("/sw.js");
        return r.status === 200 && r.type.includes("javascript") ? "" : `回 ${r.status}`;
      }),
      see("圖示", async () => {
        const r = await get("/icon-192.png");
        return r.status === 200 && r.type === "image/png" ? "" : `回 ${r.status}`;
      }),
    ]);
    if (!bad.length) return [];
  }
  return [...bad];
}

/**
 * 停機的那一版是不是真的全部換上了：連續三輪、每一輪好幾個網址都是這一版、而且都關著才算。回「哪裡不對」，空白＝關好了。
 * 換版要幾秒才會傳到每個機房；還沒全部換好就往下抄舊資料，會抄到一半還有會員在寫。
 */
export async function shutOk({ url, sha, tries = 25, wait = 2000, fetch: go = fetch }) {
  const ask = async (path, want) => {
    const res = await go(new URL(path, url).href, { headers: { "user-agent": "hg-deploy-check", accept: "text/html,application/json" }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
    const text = await res.text();
    return want(res.status, text);
  };
  const version = (status, text) => {
    const v = status === 200 ? JSON.parse(text) : null;
    return v?.sha === sha && v.closed ? "" : `還有地方不是停機的那一版（${v ? `${String(v.sha).slice(0, 7)}${v.closed ? "" : "，開著"}` : `回 ${status}`}）`;
  };
  const shut = (path) => (status) => (status === 503 ? "" : `${path} 回 ${status}，應該是 503`);
  let why = "";
  for (let i = 0, good = 0; i < tries && good < 3; i++) {
    if (i) await new Promise((r) => setTimeout(r, wait));
    const all = await Promise.all([
      ...[1, 2, 3].map((n) => ask(`/api/v2/version?look=${i}-${n}`, version)),
      ...["/", "/api/v2/courses", "/api/v3/reels/feed?tab=for"].map((p) => ask(p, shut(p))),
    ].map((p) => p.catch((e) => `連不上：${e?.message ?? e}`)));
    const bad = all.find(Boolean) ?? "";
    good = bad ? 0 : good + 1;
    why = good >= 3 ? "" : bad || "還沒有連續三次都關著";
  }
  return why;
}
