/**
 * 同一個請求送給舊會員中心和新的，把兩邊的原始回答（狀態碼、標頭、內容、Cookie）逐欄比。
 * 不一樣的只能是 DIFFERENT 列出來的，而且都是兩款 App 沒有用到的；同一份清單寫在 docs/new/notes/會員中心舊接法.md。
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { codeOf } from "../dev/providers.ts";
import { sha256Hex } from "../src/lib/crypto.ts";
import { HOMEWORK_KEY, NO_OLD, type Phone, SITE } from "./old.ts";
import { oldMembers, type OldMembers } from "./old-members.ts";

type Shot = Record<string, unknown>;
type Side = { open: (path: string, init?: RequestInit) => Promise<Response>; on: (p: Phone) => Phone };

/** 每次都會不一樣的字（編號、憑證、時間）換成記號，才比得出真正的差別。 */
const steady = (s: string): string =>
  s.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, "<憑證>").replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.[\w-]{43}/g, "<編號.密碼>").replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, "<編號>")
    .replace(/(?<![\w-])[\w-]{43}(?![\w-])/g, "<密碼>").replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[.\d]*(\+08:00|Z)/g, "<時間>");
const HEADERS = ["cache-control", "www-authenticate", "retry-after", "location", "vary", "access-control-allow-origin", "access-control-allow-credentials", "access-control-allow-methods", "access-control-allow-headers", "access-control-max-age", "access-control-expose-headers"];
async function shot(res: Response): Promise<Shot> {
  const out: Shot = { status: res.status };
  for (const h of HEADERS) if (res.headers.get(h) !== null) out[h] = steady(res.headers.get(h)!).toLowerCase();
  // Cookie 的屬性寫的順序不重要
  for (const k of res.headers.getSetCookie()) out[`cookie ${k.split("=")[0]}`] = steady(k.slice(k.indexOf("=") + 1)).split("; ").sort().join("; ");
  const text = await res.text();
  const json = (res.headers.get("content-type") ?? "").includes("json");
  if (json) flat(out, "", JSON.parse(steady(text)));
  else if (text) out.page = /<h1[^>]*>([^<]*)/.exec(text)?.[1] ?? /<title>([^<]*)/.exec(text)?.[1] ?? "（沒有標題）";
  return out;
}
function flat(out: Shot, at: string, v: unknown): void {
  // 一串東西用它自己的代號當名字（欄位的 key、選項的 value、信箱…），順序不同不算不同
  if (Array.isArray(v) && v.length && typeof v[0] === "object") v.forEach((x: Record<string, unknown>, i) => flat(out, `${at}[${String(x.key ?? x.value ?? x.email ?? i)}]`, x));
  else if (v && typeof v === "object" && !Array.isArray(v)) for (const [k, x] of Object.entries(v)) flat(out, at ? `${at}.${k}` : k, x);
  else out[at || "內容"] = v;
}
const diff = (a: Shot, b: Shot): string[] => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !/updated_at$/.test(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => `${k}：${JSON.stringify(a[k])} → ${JSON.stringify(b[k])}`);

const json = (body: unknown, more: Record<string, string> = {}): RequestInit => ({ method: "POST", headers: { "content-type": "application/json", ...more }, body: JSON.stringify(body) });
const bearer = (t: string): Record<string, string> => ({ authorization: `Bearer ${t}` });

/** 一整輪請求。兩邊用同一份程式送，順序也一樣。 */
async function round(o: OldMembers, s: Side): Promise<Record<string, Shot>> {
  const out: Record<string, Shot> = {};
  const { lin, wang, chen, lee, ho } = o.people;
  const go = async (name: string, path: string, init?: RequestInit): Promise<void> => void (out[name] = await shot(await s.open(path, init)));
  const web = async (name: string, p: Phone, path: string, init?: RequestInit): Promise<Response> => {
    const res = await p.browser.go(path, init);
    out[name] = await shot(res.clone());
    return res;
  };
  const fresh = async (p: Phone): Promise<string> => (await s.on(p).refresh()).access_token;

  // ---------- 查自己 ----------
  for (const [who, x] of Object.entries({ lin, wang, chen, lee, ho })) {
    const h = { headers: bearer(await fresh(x.homework)) };
    for (const path of ["/v1/me/profile", "/v1/me/amway", "/v1/eligibility/context"]) await go(`${path}（${who}）`, path, h);
    await go(`點餐查職務（${who}）`, "/v1/eligibility/context", { headers: bearer(await fresh(x.join)) });
    await go(`串接說明（${who}）`, "/v1/apps/homework/handoff?integrated=2026-12-09.11&standards=webhook,delete_copy", h);
  }
  const mine = { headers: bearer(await fresh(lin.homework)) };
  await go("欄位說明", "/v1/amway/field-definitions", mine);
  await go("中心清單", "/v1/vocab/suggestions?pool=education_center&q=", mine);
  await go("打字找中心", "/v1/vocab/suggestions?pool=education_center&q=%E7%A4%BA%E7%AF%84", mine);
  await go("沒有的詞庫", "/v1/vocab/suggestions?pool=nothing&q=a", mine);
  // ---------- 不能看的 ----------
  await go("沒帶憑證", "/v1/me/profile");
  await go("亂寫的憑證", "/v1/me/profile", { headers: bearer("a.b.c") });
  await go("點餐不能看基本資料", "/v1/me/profile", { headers: bearer(await fresh(lin.join)) });
  await go("別款 App 的串接說明", "/v1/apps/learn/handoff", mine);
  await go("沒登記的 App 的串接說明", "/v1/apps/nothing/handoff", mine);
  // ---------- App 自己的 ----------
  for (const id of ["learn", "homework", "hglobal-join", "nothing"]) await go(`設定（${id}）`, `/v1/apps/${id}/config`);
  const report = { kind: "network", page: "/courses/12345/a?x=1", app_version: "1.2.3", count: 2 };
  await go("錯誤統計", "/v1/apps/homework/error-reports", json({ reports: [report, { ...report, kind: "crash" }] }));
  await go("錯誤統計（App 沒登記）", "/v1/apps/nothing/error-reports", json({ reports: [report] }));
  for (const [name, bad] of Object.entries({ 種類: { kind: "boom" }, 頁面: { page: "courses" }, 頁面怪字: { page: "/課程" }, 版本: { app_version: "v1" }, 次數: { count: 0 } })) await go(`錯誤統計（${name}不對）`, "/v1/apps/homework/error-reports", json({ reports: [{ ...report, ...bad }] }));
  // ---------- App 的伺服器 ----------
  await go("服務憑證（鑰匙不對）", "/v1/service/token", json({ app_id: "homework", client_secret: "hgs_wrong" }));
  await go("服務憑證（少一欄）", "/v1/service/token", json({ app_id: "homework" }));
  const got = await s.open("/v1/service/token", json({ app_id: "homework", client_secret: HOMEWORK_KEY }));
  out["服務憑證"] = await shot(got.clone());
  const key = bearer(((await got.json()) as { access_token: string }).access_token);
  const ids = [lin.id, wang.id, chen.id, lee.id, ho.id, "01a00000-0000-7000-8000-000000000000"];
  const look = (name: string, body: unknown, app = "homework", h = key) => go(`查會員（${name}）`, `/v1/apps/${app}/members/lookup`, json(body, h));
  await look("獎銜中心編號", { member_ids: ids, fields: ["rank", "education_center", "member_number", "public_code", "display_name", "legal_name", "avatar"], use: "display" });
  await look("其他欄位", { member_ids: ids, fields: ["motto", "job_title", "locale", "birthday", "phone", "contact_email", "upline_platinum", "join_date", "education_system"], use: "process" });
  await look("沒帶憑證", { member_ids: ids, fields: ["rank"], use: "display" }, "homework", {});
  await look("別款 App", { member_ids: ids, fields: ["rank"], use: "display" }, "learn");
  await look("不認得的欄位", { member_ids: ids, fields: ["rank", "salary"], use: "display" });
  await look("沒授權的欄位", { member_ids: ids, fields: ["identity"], use: "display" });
  await look("沒有人", { member_ids: [], fields: ["rank"], use: "display" });
  await go("查信箱", "/v1/apps/homework/contacts/lookup", json({ member_ids: ids, purpose: "course_notice" }, key));
  await go("查信箱（沒登記的用途）", "/v1/apps/homework/contacts/lookup", json({ member_ids: ids, purpose: "marketing" }, key));
  // ---------- 登入 ----------
  await go("登入前的一次性字", "/v1/auth/nonce", json({ app_id: "homework" }));
  await go("登入前的一次性字（App 沒登記）", "/v1/auth/nonce", json({ app_id: "nothing" }));
  await go("登入前的一次性字（沒說哪款）", "/v1/auth/nonce", json({}));
  await go("登入（憑證是假的）", "/v1/auth/google", json({ app_id: "homework", id_token: "a.b.c", nonce: "n".repeat(43) }));
  await go("換憑證（憑證是假的）", "/v1/auth/refresh", json({ refresh_token: "nothing" }));
  await go("換憑證（少一欄）", "/v1/auth/refresh", json({}));
  await go("換憑證", "/v1/auth/refresh", json({ refresh_token: ho.homework.tokens!.refresh_token }));
  await go("可以用哪幾種登入", "/v1/auth/providers?app_id=homework");
  const pre = (origin: string) => ({ method: "OPTIONS", headers: { origin, "access-control-request-method": "POST" } });
  await go("瀏覽器先問（自己家）", "/v1/auth/refresh", pre(SITE.homework));
  await go("瀏覽器先問（查資料）", "/v1/me/profile", pre(SITE.homework));
  await go("瀏覽器先問（別人家）", "/v1/auth/refresh", pre("https://evil.example"));
  // ---------- 從頭登入一次：照兩款 App 的網頁帶的字，按登入、回來換憑證、讓會員中心記住這個瀏覽器、最後全部登出 ----------
  await go("驗憑證的公開鑰匙", "/oauth/jwks");
  const sent = async (name: string, res: Response): Promise<URLSearchParams> => {
    const to = new URL((/id="back"[^>]*href="([^"]+)"/.exec(await res.text())?.[1] ?? res.headers.get("location") ?? "https://nowhere").replaceAll("&amp;", "&"));
    const q = new URLSearchParams(to.hash.slice(1));
    out[`${name}：轉回去帶的字`] = { 網址: to.origin + to.pathname, ...Object.fromEntries([...q].map(([k, v]) => [k, steady(v)])) };
    return q;
  };
  for (const app of ["homework", "hglobal-join"] as const) {
    const b = s.on(o.phone(app));
    const at = (name: string) => `從頭登入（${app}）${name}`;
    const start = async (): Promise<[string, string]> => {
      const { nonce } = await b.ok<{ nonce: string }>("POST", "/v1/auth/nonce", { app_id: app }, null);
      return [nonce, `app_id=${app}&nonce=${await sha256Hex(nonce)}&return=${encodeURIComponent(`${SITE[app]}/auth/done`)}&state=0123456789abcdef0123456789abcdef`];
    };
    const say = async (name: string, path: string, body: unknown, token: string | null = null): Promise<any> => {
      const res = await b.ask("POST", path, body, token);
      out[at(name)] = await shot(res.clone());
      return JSON.parse((await res.text()) || "{}");
    };
    await sent(at("沒登入過先問一次"), await web(at("沒登入過先問一次"), b, `/auth/sso/check?${(await start())[1]}`));
    const [nonce, q] = await start();
    const away = new URL((await web(at("按 Google"), b, `/auth/google/start?${q}`)).headers.get("location") ?? "https://nowhere");
    // 帶去 Google 的字：一次性的 state、nonce 每次不同，順序也不重要
    out[at("按 Google")] = { 去: away.origin + away.pathname, ...Object.fromEntries([...away.searchParams].filter(([k]) => !["state", "nonce"].includes(k))) };
    const back = `/login/google/callback?${new URLSearchParams({ state: away.searchParams.get("state") ?? "", code: codeOf({ sub: "google-ho", name: "小何暱稱", email: "ho@example.com", nonce: away.searchParams.get("nonce") ?? "" }) })}`;
    const id_token = (await sent(at("Google 回來"), await web(at("Google 回來"), b, back))).get("id_token");
    await web(at("回來的網址再開一次"), b, back);
    const got = await say("換憑證", "/v1/auth/google", { app_id: app, id_token, nonce, device_label: "網頁版" });
    await say("同一個登入結果再換一次", "/v1/auth/google", { app_id: app, id_token, nonce, device_label: "網頁版" });
    const { sso_token } = await say("記住這支手機", "/v1/auth/sso/start", {}, got.access_token);
    const { code } = await say("給瀏覽器的代碼", "/v1/auth/sso/web-code", { sso_token });
    await sent(at("記住這個瀏覽器"), await web(at("記住這個瀏覽器"), b, `/auth/sso/adopt?c=${code}&app_id=${app}&return=${encodeURIComponent(`${SITE[app]}/auth/done`)}`));
    await sent(at("登入過再問一次"), await web(at("登入過再問一次"), b, `/auth/sso/check?${(await start())[1]}`));
    const no = await start();
    const off = new URL((await b.browser.go(`/auth/google/start?${no[1]}`)).headers.get("location") ?? "https://nowhere");
    await sent(at("在 Google 按取消"), await web(at("在 Google 按取消"), b, `/login/google/callback?${new URLSearchParams({ state: off.searchParams.get("state") ?? "", error: "access_denied" })}`));
    await say("登出這款 App", "/v1/auth/logout", {}, got.access_token);
    await sent(at("全部登出"), await web(at("全部登出"), b, `/auth/sso/logout?app_id=${app}&return=${encodeURIComponent(`${SITE[app]}/`)}`));
    await sent(at("登出以後再問一次"), await web(at("登出以後再問一次"), b, `/auth/sso/check?${(await start())[1]}`));
    await web(at("按登入，回去的網址沒登記"), b, `/auth/google/start?${q.replace(encodeURIComponent(SITE[app]), encodeURIComponent("https://evil.example"))}`);
  }
  // ---------- 同一支手機共用登入 ----------
  const p = s.on(ho.homework);
  await p.refresh();
  const asked = await p.ask("POST", "/v1/auth/sso/start", {});
  out["共用登入：開始"] = await shot(asked.clone());
  const { sso_token } = (await asked.json()) as { sso_token: string };
  await go("共用登入：換成別款 App 的登入", "/v1/auth/sso/exchange", json({ app_id: "hglobal-join", sso_token }));
  await go("共用登入：記號是假的", "/v1/auth/sso/exchange", json({ app_id: "hglobal-join", sso_token: "nothing" }));
  await go("共用登入：還在不在", "/v1/auth/sso/status", json({ sso_token }));
  const coded = await s.open("/v1/auth/sso/web-code", json({ sso_token }));
  out["共用登入：給網頁的代碼"] = await shot(coded.clone());
  const { code } = (await coded.json()) as { code: string };
  const back = `${SITE["hglobal-join"]}/login`;
  await web("共用登入：網頁收下", p, `/auth/sso/adopt?${new URLSearchParams({ c: code, app_id: "hglobal-join", return: back })}`);
  await web("共用登入：打開會員中心的舊網頁", p, `/auth/sso/adopt?${new URLSearchParams({ c: "bad", app_id: "homework", return: "https://id.hglobal1985.com/my/edit" })}`);
  const { nonce } = (await (await s.open("/v1/auth/nonce", json({ app_id: "hglobal-join" }))).json()) as { nonce: string };
  const seen = await web("共用登入：網頁來問", p, `/auth/sso/check?${new URLSearchParams({ app_id: "hglobal-join", return: back, state: "state-1234567890", nonce: await sha256Hex(nonce) })}`);
  const said = new URLSearchParams(((/id="back"[^>]*href="([^"]+)"/.exec(await seen.text())?.[1] ?? seen.headers.get("location") ?? "").replaceAll("&amp;", "&").split("#")[1] ?? ""));
  out["共用登入：網頁來問，轉回帶的字"] = Object.fromEntries([...said].map(([k, v]) => [k, steady(v)]));
  await go("共用登入：網頁換登入", "/v1/auth/sso/web-exchange", json({ app_id: "hglobal-join", code: said.get("sso_code"), nonce }));
  await go("共用登入：同一個代碼不能用兩次", "/v1/auth/sso/web-exchange", json({ app_id: "hglobal-join", code: said.get("sso_code"), nonce }));
  await web("共用登入：網頁來問（網址沒登記）", p, `/auth/sso/check?${new URLSearchParams({ app_id: "hglobal-join", return: "https://evil.example/", state: "state-1234567890", nonce: await sha256Hex(nonce) })}`);
  await go("換憑證（登出以前）", "/v1/auth/refresh", json({ refresh_token: ho.homework.tokens!.refresh_token }));
  await go("App 登出", "/v1/auth/logout", { method: "POST", headers: bearer((await p.refresh()).access_token) });
  await go("登出以後再換憑證", "/v1/auth/refresh", json({ refresh_token: ho.homework.tokens!.refresh_token }));
  await go("共用登入：登出", "/v1/auth/sso/logout", json({ sso_token }));
  await go("共用登入：登出以後", "/v1/auth/sso/exchange", json({ app_id: "homework", sso_token }));
  // ---------- 刪除帳號 ----------
  await go("最後一位超級管理員不能刪", "/v1/me/delete-account", { ...json({}, bearer(await fresh(lin.homework))) });
  await go("刪除帳號", "/v1/me/delete-account", json({}, bearer(await fresh(chen.homework))));
  await go("刪除以後換憑證", "/v1/auth/refresh", json({ refresh_token: chen.homework.tokens!.refresh_token }));
  return out;
}

/** [哪一個請求, 哪一欄, 為什麼可以不一樣]。多了、少了都會讓測試不過。 */
const DIFFERENT: [RegExp, RegExp, string][] = [
  [/./, /^cache-control：undefined → "no-store"$/, "錯誤的回答也寫明不要存起來（以前沒寫）"],
  [/me\/profile/, /^(info\.google_email|badges|fields\.member_number\.note)/, "沒有 App 在讀：登入的信箱（少給一樣個資）、小標籤、編號旁邊的提示"],
  [/me\/profile/, /^fields\.legal_name\.visibility/, "全站只用本名，本名固定公開"],
  [/me\/profile/, /^fields\.country\.value：null → "TW"$/, "沒填國家的，帶註冊時的國家"],
  [/me\/amway/, /^missing/, "必填的規則換新的（第一次先填少一點）；沒有 App 在讀"],
  [/欄位說明/, /^(?!fields\[rank\]\.options\[.*\]\.(value|label|short_label|label_en)：)/, "只給獎銜的選項（名稱、順序照舊）；獎章圖和其他欄位的說明沒有 App 在讀"],
  [/串接說明/, /^(version|updated|text)/, "串接說明改寫過"],
  [/沒有的詞庫/, /^error\.message/, "錯誤的說明改短"],
  [/錯誤統計（次數不對）/, /^error\.(message|details)/, "錯誤的說明改成中文"],
  [/查會員/, /^members\[\d\]\.(rank_badge|badge_set|award_synced_with)/, "獎章圖、和誰共用獎銜：沒有 App 在讀"],
  [/查會員（沒帶憑證）/, /^www-authenticate/, "401 都寫明是憑證的問題"],
  [/查信箱（沒登記的用途）/, /^(status|error)/, "沒登記的用途一律 403（以前不認得的用途是 422）"],
  [/共用登入|從頭登入/, /^cookie hg_was/, "多一個「這個瀏覽器登入過」的小記號，新的行動大學用；不是憑證"],
  [/從頭登入.*登出/, /^cookie __Host-hgid_sso："; Max-Age=0;/, "清掉記號時，屬性寫得比較完整"],
  [/從頭登入.*(回來|取消)$/, /^page/, "自動轉回 App 的那一頁，標題不同"],
  [/回來的網址再開一次/, /^(status|page)/, "登入回來的網址只能用一次：第二次直接說過期了、給一顆按鈕回那款 App（以前會再問 Google 一次，再帶著失敗回去）"],
  [/網址沒登記/, /^page/, "那一頁的標題不同"],
  [/刪除帳號/, /^cookie __Host-hgid_(session|sso)/, "刪除帳號時，瀏覽器共用登入的記號也一起清掉"],
];

test("同一個請求，新舊會員中心的回答逐欄一樣；不一樣的都列在清單上", { skip: NO_OLD }, async () => {
  const o = await oldMembers();
  // 先搬一份過去，再讓舊的繼續跑：兩邊是同一批人、同一個時間
  const w = await o.move();
  const next = await round(o, { open: w.open, on: (p) => p.on(w.open) });
  const first = await round(o, { open: o.open, on: (p) => p });
  const used = new Set<number>();
  const more: string[] = [];
  for (const k of Object.keys(first))
    for (const d of diff(first[k]!, next[k] ?? {})) {
      const at = DIFFERENT.findIndex(([name, what]) => name.test(k) && what.test(d));
      if (at < 0) more.push(`${k}｜${d}`);
      else used.add(at);
    }
  assert.deepEqual(more, [], "新的回答和舊的不一樣，而且不在清單上");
  assert.deepEqual(DIFFERENT.filter((_, i) => !used.has(i)).map((x) => x[2]), [], "清單上寫了不同，其實已經一樣（要刪掉）");
  assert.ok(Object.keys(first).length > 80, `真的問了一整輪（${Object.keys(first).length} 個請求）`);
  o.end();
});
