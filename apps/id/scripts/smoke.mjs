/**
 * 上線前後的自動檢查：照會員、照各款 App 會打的網址，一個一個打打看。有一個不對就回報，部署腳本會換回上一版。
 * 新版還沒有流量時，用 Cloudflare 的指定版本檔頭（version）單獨試那一版，會員不受影響。
 * closed＝停機的那一版：除了版本網址全部要是 503。最怕的是 401：繳作業、點餐會把它當成登出。
 */
const APP = "learn";
const BACK = "https://learn.hglobal1985.com/api/v3/session/callback";

export async function smoke({ url, name, version, sha, closed = false, tries = 1, wait = 4000, fetch: go = fetch }) {
  const base = { "user-agent": "hg-deploy-check", ...(version ? { "Cloudflare-Workers-Version-Overrides": `${name}="${version}"` } : {}) };
  const ask = async (path, init = {}) => {
    const res = await go(new URL(path, url).href, { ...init, headers: { ...base, ...init.headers }, redirect: "manual", signal: AbortSignal.timeout(20_000) });
    const text = await res.text();
    return { status: res.status, to: res.headers.get("location") ?? "", text, json: () => JSON.parse(text) };
  };
  const post = (path, body) => ask(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const bad = [];
  const see = async (what, run) => {
    try {
      const say = await run();
      if (say) bad.push(`${what}：${say}`);
    } catch (e) {
      bad.push(`${what}：${e?.message ?? e}`);
    }
  };
  /** 應該回這個狀態碼。 */
  const is = (what, want, run) => see(what, async () => {
    const r = await run();
    return r.status === want ? "" : `回 ${r.status}，應該是 ${want}`;
  });
  const signIn = (p, host) => see(`按${p === "line" ? " LINE" : " Google"} 登入`, async () => {
    const r = await ask(`/go/${p}?${new URLSearchParams({ app: APP, state: "deploy-check-000000", back: BACK })}`);
    return r.status === 302 && r.to.startsWith(host) ? "" : `回 ${r.status}，轉去 ${r.to.slice(0, 60) || "（沒有）"}`;
  });
  const token = { app_id: "homework", refresh_token: `00000000-0000-7000-8000-000000000000.${"x".repeat(43)}` };
  const checks = closed
    ? [
        is("登入頁停機", 503, () => ask("/login", { headers: { accept: "text/html" } })),
        is("查會員停機", 503, () => ask("/v1/me/profile", { headers: { authorization: "Bearer x" } })),
        is("換憑證停機", 503, () => post("/v1/auth/refresh", token)),
        is("查資格停機", 503, () => ask("/v1/eligibility/context")),
        is("驗章的公鑰停機", 503, () => ask("/oauth/jwks")),
      ]
    : [
        see("登入頁", async () => {
          const r = await ask("/login", { headers: { accept: "text/html" } });
          return r.status === 200 && r.text.includes("LINE") ? "" : `回 ${r.status}`;
        }),
        signIn("line", "https://access.line.me/"),
        signIn("google", "https://accounts.google.com/"),
        see("登入方式", async () => ((await ask("/v1/auth/providers")).json().providers?.length ? "" : "一個都沒有")),
        is("沒登入查會員", 401, () => ask("/v1/me/profile")),
        is("過期的憑證", 401, () => post("/v1/auth/refresh", token)),
        see("驗章的公鑰", async () => ((await ask("/oauth/jwks")).json().keys?.length ? "" : "一把都沒有")),
        see("標準登入的說明", async () => ((await ask("/.well-known/openid-configuration")).json().issuer === url ? "" : "簽發者不對")),
        see("健康檢查", async () => ((await ask("/v1/health")).json().status === "ok" ? "" : "不是 ok")),
      ].flat();
  const version_ = () => see("版本", async () => {
    const v = (await ask("/version")).json();
    return v.sha !== sha ? `是 ${String(v.sha).slice(0, 7)}，不是這一版` : v.closed !== closed ? (closed ? "沒有停機" : "還在停機") : "";
  });
  await Promise.all([version_(), ...checks]);
  if (!bad.length || tries <= 1) return bad;
  await new Promise((r) => setTimeout(r, wait));
  return smoke({ url, name, version, sha, closed, tries: tries - 1, wait, fetch: go });
}
