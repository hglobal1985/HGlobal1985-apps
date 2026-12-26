/**
 * 緊急頁 /emergency：後台平常在行動大學裡，行動大學整個壞掉時，超級管理員還是要能停用帳號、強制登出、補救職務。
 * 只有這三件事，都是馬上可以改回來的。整頁不用網頁程式；要先用指紋或臉部確認是本人（和後台改鑰匙同一套）。
 */
import { ROLE_LABEL, type RoleCode } from "../../../packages/shared/src/member.ts";
import { browserLogin } from "./auth/browser.ts";
import { putCode } from "./auth/codes.ts";
import type { Login } from "./auth/logins.ts";
import type { Ctx } from "./env.ts";
import { row } from "./lib/db.ts";
import { Fail } from "./lib/errors.ts";
import { fromSelf } from "./lib/http.ts";
import { esc, page, redirect, withQuery } from "./lib/page.ts";
import { type Cond, filters, listPeople } from "./members/people-list.ts";
import { roleSet } from "./members/roles.ts";
import { signOutAll, turnOff, turnOn } from "./members/state.ts";

const HERE = "/emergency";
const MINUTES = 10;
/** 這裡只補救進得了後台的這兩種；審核員、會長等行動大學好了再設定。 */
const ROLES: readonly RoleCode[] = ["super_admin", "secretary"];

/** 是超級管理員、十分鐘內確認過本人才往下；不是的話回要給他看的那一頁。 */
async function boss(c: Ctx, req: Request, back: string): Promise<Login | Response> {
  const x = await browserLogin(c, req);
  if (!x) return redirect(withQuery("/login", { return_to: back }));
  const ok = await row(c.roster, "SELECT 1 AS ok FROM roles r JOIN persons p ON p.id = r.member_id WHERE r.member_id = ? AND r.role = 'super_admin' AND p.state = 'ok'", x.member_id);
  if (!ok) return page({ title: "緊急頁", status: 403, body: "<h1>只有超級管理員可以用這一頁</h1>" });
  if (x.stepup_at && c.now.getTime() - Date.parse(x.stepup_at) < MINUTES * 60_000) return x;
  const k = await putCode(c, { kind: "challenge", seconds: 300, member: x.member_id, app: null, data: { keys: true, login: x.id, to: `${c.issuer}${back}`, add: false } });
  return redirect(`/keys?k=${encodeURIComponent(k)}`);
}

/** GET /emergency[?q=名字或編號][&done=做了什麼] */
export async function emergencyPage(c: Ctx, req: Request): Promise<Response> {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 40);
  const me = await boss(c, req, q ? withQuery(HERE, { q }) : HERE);
  if (me instanceof Response) return me;
  const number = /^[A-Za-z]{0,3}(\d{3,15})(-\d)?$/.exec(q)?.[1];
  const cond: Cond[] = [...filters({ state: "all", ...(number ? {} : { text: q }) }), ...(number ? [{ sql: "p.dist IN (SELECT n.dist FROM dist_numbers n WHERE n.number = ?)", args: [number] }] : [])];
  const list = q ? (await listPeople(c, cond, { limit: 10 })).list : [];
  const button = (id: string, act: string, label: string, look = "plain") => `<button class="btn ${look}" name="do" value="${esc(`${act}|${id}`)}">${esc(label)}</button>`;
  const one = (x: (typeof list)[number]): string => {
    const has = new Set(x.roles.map((r) => r.role));
    const self = x.id === me.member_id;
    return `<div class="card"><div><b>${esc(x.name)}</b>${x.code ? `　${esc(x.code)}` : ""}<div class="dim">${esc([x.state === "off" ? "已停用" : null, x.rank, x.center, ...x.roles.map((r) => ROLE_LABEL[r.role])].filter(Boolean).join("・") || "沒有職務")}</div></div>
      ${button(x.id, "signout", "每一台都登出")}${self ? "" : x.state === "off" ? button(x.id, "on", "恢復帳號") : button(x.id, "off", "停用帳號", "red")}
      ${x.registered ? ROLES.map((r) => (has.has(r) ? (self ? "" : button(x.id, `drop:${r}`, `拿掉${ROLE_LABEL[r]}`)) : button(x.id, `give:${r}`, `設成${ROLE_LABEL[r]}`))).join("") : ""}</div>`;
  };
  const done = DONE[url.searchParams.get("done") ?? ""];
  const err = url.searchParams.get("err");
  return page({
    title: "緊急頁", wide: true, status: 200,
    body: `<h1>緊急頁</h1><p class="dim">行動大學打不開時才用。平常請用行動大學的「管理中心」。</p>${done ? `<p><b>${done}</b></p>` : ""}${err ? `<p class="err">${esc(err.slice(0, 100))}</p>` : ""}
      <form method="get" action="${HERE}"><label>找會員<input name="q" value="${esc(q)}" placeholder="名字或會員編號" autocomplete="off"></label><button class="btn">找</button></form>
      <form method="post" action="${HERE}"><input type="hidden" name="q" value="${esc(q)}">${list.map(one).join("") || (q ? "<p>找不到這個人。</p>" : "")}</form>`,
  });
}
const DONE: Record<string, string> = { signout: "已經把他每一台裝置都登出了。", off: "已經停用。", on: "已經恢復。", give: "職務設好了。", drop: "職務拿掉了。" };

/** POST /emergency：按了就做，做完回到同一個搜尋結果。 */
export async function emergencyPost(c: Ctx, req: Request): Promise<Response> {
  if (!fromSelf(req, c.issuer)) return redirect(HERE, [], 303);
  const form = new URLSearchParams((await req.text()).slice(0, 2000));
  const q = (form.get("q") ?? "").slice(0, 40);
  const me = await boss(c, req, q ? withQuery(HERE, { q }) : HERE);
  if (me instanceof Response) return me;
  const [said = "", id = ""] = (form.get("do") ?? "").split("|");
  const [act = "", role = ""] = said.split(":");
  const who = { by: me.member_id, app: "id", name: "超級管理員" };
  const back = (more: Record<string, string>): Response => redirect(withQuery(HERE, { q, ...more }), [], 303);
  try {
    if (act === "signout") await signOutAll(c, id, who);
    else if (act === "off") await turnOff(c, id, "緊急頁", who);
    else if (act === "on") await turnOn(c, id, who);
    else if ((act === "give" || act === "drop") && ROLES.includes(role as RoleCode)) await roleSet(c, { super: true }, { member: id, role, unit: null, on: act === "give" }, who);
    else return back({});
    return back({ done: act });
  } catch (e) {
    if (e instanceof Fail && e.status < 500) return back({ err: e.message });
    throw e;
  }
}
