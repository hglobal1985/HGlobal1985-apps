/**
 * 後台改鑰匙、改設定那幾件事，要先用指紋、臉部或螢幕鎖確認一次是超級管理員本人（十分鐘內有效）。
 * 一定要在會員中心自己的網頁做：通行金鑰認的是網域。App 叫 keys/start 拿到網址轉過來，做完再轉回去。
 * 第一次用：登入著就能登記第一把；之後要多登記一把，要先用現有的確認過。
 */
import type { Ctx } from "../env.ts";
import { base64url, newUuid, sha256 } from "../lib/crypto.ts";
import { both, note, row, rows, type Stmt, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { deviceName, fromSelf, safePath } from "../lib/http.ts";
import { esc, page, redirect, withQuery } from "../lib/page.ts";
import type { Mine } from "../route.ts";
import { peekCode, putCode, takeCode } from "./codes.ts";
import { checkCeremony, decode, ES256, importKey, RS256, verify } from "./webauthn.ts";

const MINUTES = 10;
type Key = { id: string; member_id: string; credential: string; public_key: string; alg: number; counter: number; name: string; created_at: string; last_at: string | null };
/** 正在確認：keys 用來分辨這是不是我們的題目；add＝要多登記一把。 */
type Asking = { keys: true; login: string; to: string; add: boolean };
const keysOf = (c: Ctx, member: string): Promise<Key[]> => rows<Key>(c.vault, "SELECT id, member_id, credential, public_key, alg, counter, name, created_at, last_at FROM admin_keys WHERE member_id = ? ORDER BY created_at", member);

const fresh = (c: Mine): boolean => !!c.me.login.stepup_at && c.now.getTime() - Date.parse(c.me.login.stepup_at) < MINUTES * 60_000;
/** 高度危險的後台動作第一句：十分鐘內確認過才往下做。App 看到 confirm_first 就叫 keys/start。 */
export const confirmed = (c: Mine): void => void (fresh(c) || fail(403, "confirm_first", "請先用指紋、臉部或螢幕鎖確認是你本人"));

/** 拿到確認頁的網址。back＝做完回到 App 的哪一頁。 */
export async function keysStart(c: Mine, back: string, add: boolean): Promise<{ url: string }> {
  if (add && (await keysOf(c, c.me.id)).length) confirmed(c);
  const home = c.app.url ?? fail(409, "no_url", "這款 App 還沒有登記網址");
  const to = `${new URL(home).origin}${safePath(back) ? back : "/admin"}`;
  return { url: `${c.issuer}/keys?k=${encodeURIComponent(await putCode(c, { kind: "challenge", seconds: 300, member: c.me.id, app: c.app.id, data: { keys: true, login: c.me.login.id, to, add } satisfies Asking }))}` };
}
export const keysList = async (c: Mine): Promise<{ list: { id: string; name: string; at: string; lastAt: string | null }[]; confirmed: boolean }> => ({
  confirmed: fresh(c), list: (await keysOf(c, c.me.id)).map((k) => ({ id: k.id, name: k.name, at: k.created_at, lastAt: k.last_at })),
});
export async function keysDrop(c: Mine, id: string): Promise<{ ok: true }> {
  confirmed(c);
  const k = (await keysOf(c, c.me.id)).find((x) => x.id === id) ?? fail(404, "not_found", "找不到這一把");
  await both(c, "key.drop", [st("DELETE FROM admin_keys WHERE id = ?", k.id)], [note(c, "key.drop", c.me.id, c.me.id, c.app.id, { name: k.name })]);
  return { ok: true };
}

/** 題目由一次性代碼算出來：代碼用掉，題目也就作廢。 */
const challengeOf = async (k: string): Promise<string> => base64url(await sha256(`keys:${k}`));
const gone = (): Response => page({ title: "請重新開始", status: 400, body: `<h1>這一頁已經過期</h1><p>請回到後台，再按一次剛才的按鈕。</p>` });

const SCRIPT = `
const f=document.getElementById("f"),o=JSON.parse(f.dataset.o),err=document.getElementById("err"),go=document.getElementById("go");
const b=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
const t=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");
const list=o.keys.map(id=>({type:"public-key",id:b(id)}));
go.onclick=async()=>{
  go.disabled=true;err.textContent="";
  try{
    if(!window.PublicKeyCredential)throw 0;
    const put=(k,v)=>{f.elements[k].value=v};
    if(o.add){
      const x=await navigator.credentials.create({publicKey:{challenge:b(o.challenge),rp:{id:o.site,name:"寰宇會員中心"},user:{id:new TextEncoder().encode(o.member),name:o.name,displayName:o.name},pubKeyCredParams:[{type:"public-key",alg:-7},{type:"public-key",alg:-257}],authenticatorSelection:{userVerification:"required",residentKey:"preferred"},excludeCredentials:list,timeout:120000}});
      put("id",t(x.rawId));put("client",t(x.response.clientDataJSON));put("auth",t(x.response.getAuthenticatorData()));put("pub",t(x.response.getPublicKey()));put("alg",x.response.getPublicKeyAlgorithm());
    }else{
      const x=await navigator.credentials.get({publicKey:{challenge:b(o.challenge),rpId:o.site,allowCredentials:list,userVerification:"required",timeout:120000}});
      put("id",t(x.rawId));put("client",t(x.response.clientDataJSON));put("auth",t(x.response.authenticatorData));put("sig",t(x.response.signature));
    }
    f.submit();
  }catch(e){go.disabled=false;err.textContent=window.PublicKeyCredential?"沒有完成，請再按一次":"這個瀏覽器不能用指紋或臉部確認，請換 Safari 或 Chrome"}
};`;

/** GET /keys?k=… */
export async function keysPage(c: Ctx, req: Request, _m: string[] = [], why = ""): Promise<Response> {
  const k = new URL(req.url).searchParams.get("k") ?? "";
  const ask = await peekCode<Asking>(c, "challenge", k);
  if (!ask?.member || ask.data.keys !== true) return gone();
  const [keys, who] = await Promise.all([keysOf(c, ask.member), row<{ name: string }>(c.roster, "SELECT display AS name FROM persons WHERE id = ?", ask.member)]);
  const add = ask.data.add || !keys.length;
  const o = { add, challenge: await challengeOf(k), site: new URL(c.issuer).hostname, member: ask.member, name: who?.name || "超級管理員", keys: keys.map((x) => x.credential) };
  const hidden = ["id", "client", "auth", "sig", "pub", "alg"].map((n) => `<input type="hidden" name="${n}">`).join("");
  return page({
    title: "確認是你本人", script: SCRIPT, status: why ? 400 : 200,
    body: `<h1>${add ? "登記指紋或臉部" : "確認是你本人"}</h1><p>${add ? "後台改鑰匙、改設定之前，用這個確認是你。只要登記一次，不會影響登入。" : "這個動作很重要，請用指紋、臉部或螢幕鎖確認一次。十分鐘內不用再確認。"}</p>
<form id="f" method="post" action="/keys?k=${esc(encodeURIComponent(k))}" data-o="${esc(JSON.stringify(o))}">${hidden}<button id="go" class="btn" type="button">${add ? "登記" : "確認"}</button></form><p id="err" class="err" role="alert">${esc(why)}</p><a class="link" href="${esc(ask.data.to)}">先不要，回後台</a>`,
  });
}

/** POST /keys?k=…：檢查瀏覽器送來的答案，對了才把這一次登入標成「剛確認過本人」。 */
export async function keysPost(c: Ctx, req: Request): Promise<Response> {
  if (!fromSelf(req, c.issuer)) return gone();
  const k = new URL(req.url).searchParams.get("k") ?? "";
  const ask = await peekCode<Asking>(c, "challenge", k);
  if (!ask?.member || ask.data.keys !== true) return gone();
  const q = new URLSearchParams((await req.text()).slice(0, 30_000));
  const [client, auth] = [decode(q.get("client")), decode(q.get("auth"))];
  const keys = await keysOf(c, ask.member);
  const add = ask.data.add || !keys.length;
  const no = (): Promise<Response> => keysPage(c, req, [], "確認沒有成功，請再按一次");
  if (!client?.length || !auth?.length) return no();
  const said = await checkCeremony({ type: add ? "webauthn.create" : "webauthn.get", client, auth, challenge: await challengeOf(k), origin: c.issuer });
  if (!said) return no();
  const work = add ? await register(c, ask.member, q, said.credential, keys, req) : await answer(c, q, said.count, keys, client, auth);
  // 題目最後才用掉：兩個一起送來也只有一個算數
  if (!work || !(await takeCode(c, "challenge", k))) return no();
  await both(c, "key", [...work.vault, st("UPDATE logins SET stepup_at = ? WHERE id = ? AND member_id = ? AND ended_at IS NULL", c.at, ask.data.login, ask.member)], work.name ? [note(c, "key.add", ask.member, ask.member, ask.app, { name: work.name })] : []);
  return redirect(withQuery(ask.data.to, { confirmed: "1" }), [], 303);
}
type Done = { vault: Stmt[]; name?: string } | null;
async function register(c: Ctx, member: string, q: URLSearchParams, credential: string | null, keys: Key[], req: Request): Promise<Done> {
  const alg = Number(q.get("alg"));
  const pub = decode(q.get("pub"));
  if (!credential || credential !== q.get("id") || (alg !== ES256 && alg !== RS256) || !pub?.length || !(await importKey(pub, alg)) || keys.some((x) => x.credential === credential) || keys.length >= 10) return null;
  const name = deviceName(null, req.headers.get("user-agent")) ?? "這台裝置";
  return { name, vault: [st("INSERT INTO admin_keys (id, member_id, credential, public_key, alg, counter, name, created_at) VALUES (?, ?, ?, ?, ?, 0, ?, ?)", newUuid(c.now.getTime()), member, credential, q.get("pub")!, alg, name, c.at)] };
}
async function answer(c: Ctx, q: URLSearchParams, count: number, keys: Key[], client: Uint8Array<ArrayBuffer>, auth: Uint8Array<ArrayBuffer>): Promise<Done> {
  const mine = keys.find((x) => x.credential === q.get("id"));
  const [pub, signature] = [decode(mine?.public_key), decode(q.get("sig"))];
  const key = mine && pub && signature?.length ? await importKey(pub, mine.alg) : null;
  if (!mine || !key || !(await verify({ key, alg: mine.alg, auth, client, signature: signature! }))) return null;
  // 計數器倒退＝這把鑰匙可能被複製過；手機的通行金鑰一直是 0，不算
  if ((count || mine.counter) && count <= mine.counter) return null;
  return { vault: [st("UPDATE admin_keys SET counter = ?, last_at = ? WHERE id = ?", count, c.at, mine.id)] };
}
