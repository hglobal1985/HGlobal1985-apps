/**
 * 第一次看到的登入帳號：先問一句「你以前來過嗎」。
 * 以前用 Google 的人第一次改按 LINE，不問就會變成一個空的新帳號，課程紀錄都不見。
 * 認不認得只看他自己再用以前的方式確認一次；信箱一樣只拿來提示，不會自動接。
 */
import { SITES } from "../../../../packages/shared/src/sites.ts";
import type { Ctx } from "../env.ts";
import { newUuid } from "../lib/crypto.ts";
import { batch, both, event, row, rows, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { fromSelf } from "../lib/http.ts";
import { esc, page, redirect, withQuery } from "../lib/page.ts";
import { cleanName } from "../members/create.ts";
import { browserLogin, browserMark, sameBrowser } from "./browser.ts";
import { peekCode, putCode, takeCode } from "./codes.ts";
import { againUrl, brokenPage, finish, firstTime, leave, providerButton, type Target, toApp } from "./door.ts";
import { emailNorm, link, ownerOf, sameEmail, touch } from "./identity.ts";
import { type Identity, isProvider, openProviders, type Provider, PROVIDER_NAME } from "./providers.ts";

const MINUTES = 60;
type Newcomer = { who: Identity; t: Target; mark: string; /** 信箱一樣的那位會員平常用哪一種登入（只是提示）。 */ hint: Provider | null; /** 要按的是「加到這個帳號」，不是登入。 */ link?: boolean };

/** 記下這個新的登入，請他回答。 */
export async function askNewcomer(c: Ctx, req: Request, who: Identity, t: Target): Promise<Response> {
  const [b, same] = await Promise.all([browserMark(c, req), sameEmail(c, who)]);
  const hint = same?.providers.find((p) => p !== who.provider) ?? same?.providers[0] ?? null;
  const k = await putCode(c, { kind: "newcomer", seconds: 30 * MINUTES, data: { who, t, mark: b.mark, hint } satisfies Newcomer });
  return redirect(withQuery("/go/new", { k }), [b.cookie], 303);
}
/** 登入的結果跑到另一個瀏覽器來了（LINE 常常這樣），或要把登入方式加到不是這個瀏覽器在用的帳號（link）：先給他看是哪個帳號，按了才算。 */
export async function askConfirm(c: Ctx, req: Request, who: Identity, member: string, t: Target, link = false): Promise<Response> {
  const b = await browserMark(c, req);
  const k = await putCode(c, { kind: "confirm", seconds: 10 * MINUTES, member, data: { who, t, mark: b.mark, hint: null, ...(link ? { link } : {}) } satisfies Newcomer });
  return redirect(withQuery("/go/confirm", { k }), [b.cookie], 303);
}
/** 把這個登入方式接到他的帳號，帶結果回 App。已經接好的再按一次也算好了。 */
export async function linkTo(c: Ctx, member: string, who: Identity, t: Target): Promise<Response> {
  return leave(t, (await link(c, member, who, "self", member)) === "in_use" ? { error: "in_use" } : { linked: who.provider });
}

const face = (who: Identity): string => {
  const name = cleanName(who.name);
  return `<div class="who">${who.picture ? `<img src="${esc(who.picture)}" alt="" referrerpolicy="no-referrer">` : `<span aria-hidden="true">${esc([...(name || PROVIDER_NAME[who.provider])][0])}</span>`}${esc(name || `你的 ${PROVIDER_NAME[who.provider]} 帳號`)}</div>`;
};
const form = (action: string, k: string, label: string, plain = false, more = ""): string => `<form method="post" action="${action}"><input type="hidden" name="k" value="${esc(k)}">${more}<button class="btn${plain ? " plain" : ""}">${esc(label)}</button></form>`;
const expired = (): Response => brokenPage("等太久了，這一頁已經過期。請回到 App 再按一次登入。", SITES.learn, "回到寰宇行動大學");

/** 這一頁是這個瀏覽器自己的，才給看、才給按。 */
async function mine(c: Ctx, req: Request, k: string | null): Promise<Newcomer | null> {
  const n = await peekCode<Newcomer>(c, "newcomer", k ?? "");
  return n && (await sameBrowser(c, req, n.data.mark)) ? n.data : null;
}
/** GET /go/new：k＝代碼；how=back 是「我來過」那一頁；no＝剛才那一種也沒來過。 */
export async function newcomerPage(c: Ctx, req: Request): Promise<Response> {
  const q = new URL(req.url).searchParams;
  const k = q.get("k") ?? "";
  const n = await mine(c, req, k);
  if (!n) return expired();
  const app = n.who.provider;
  const waiting = await row<{ at: string }>(c.vault, "SELECT at FROM claims WHERE provider = ? AND subject = ? AND state = 'waiting'", app, n.who.sub);
  if (waiting && q.get("how") !== "back")
    return page({ title: "還在幫你接回來", body: `${face(n.who)}<h1>還在幫你接回原本的帳號</h1><p>我們收到了，接好以後你再按一次 ${PROVIDER_NAME[app]} 登入，就會進到原本的帳號。</p><a class="btn" href="${esc(withQuery("/go/new", { k, how: "back" }))}">我想自己用別的方式確認</a>${form("/go/first", k, "不等了，先用新帳號", true)}` });
  const no = isProvider(q.get("no")) ? (q.get("no") as Provider) : null;
  if (q.get("how") !== "back" && !n.hint && !no)
    return page({ title: "你以前來過嗎", body: `${face(n.who)}<h1>你以前來過嗎？</h1><p>第一次看到這個 ${PROVIDER_NAME[app]} 帳號。以前用別的方式登入過的話，接回來，原本的課程和紀錄都在。</p>${form("/go/first", k, "我第一次來")}<a class="btn plain" href="${esc(withQuery("/go/new", { k, how: "back" }))}">我來過，接回原本的帳號</a>` });
  // 「我來過」：用以前的方式確認一次。信箱對得上的那一種排第一
  const open = openProviders(c.env).filter((p) => p !== "line" || app !== "line");
  const list = [...open.filter((p) => p === n.hint), ...open.filter((p) => p !== n.hint)];
  const say = no ? `<p class="err">這個 ${PROVIDER_NAME[no]} 帳號也是第一次看到，換一種試試看。</p>` : n.hint ? `<p>看起來你以前是用 ${PROVIDER_NAME[n.hint]} 登入的。按一下確認是你，以後用 ${PROVIDER_NAME[app]} 也進得來。</p>` : `<p>以前用哪一種登入？按一下確認是你，以後用 ${PROVIDER_NAME[app]} 也進得來。</p>`;
  return page({
    title: "接回原本的帳號",
    body: `${face(n.who)}<h1>接回原本的帳號</h1>${say}${list.map((p) => providerButton(p, againUrl(p, n.t, { claim: k }), p === app ? `用另一個 ${PROVIDER_NAME[p]} 帳號` : `用 ${PROVIDER_NAME[p]} 確認`)).join("")}<a class="btn plain" href="${esc(withQuery("/go/help", { k }))}">都不行，請人幫我接回來</a>${form("/go/first", k, "其實我是第一次來", true)}`,
  });
}

/** 按鈕送出來的：一定是這一頁自己按的。 */
async function posted(c: Ctx, req: Request): Promise<{ k: string; form: URLSearchParams }> {
  if (!fromSelf(req, c.issuer)) fail(403, "bad_origin", "請從登入頁操作");
  const form = new URLSearchParams(await req.text());
  return { k: form.get("k") ?? "", form };
}
/** POST /go/first：我第一次來。按了兩下時，第二下接著第一下走。 */
export async function postFirst(c: Ctx, req: Request): Promise<Response> {
  const { k } = await posted(c, req);
  if (!(await mine(c, req, k))) {
    const old = await peekCode<Newcomer>(c, "newcomer", k, true);
    const owner = old && (await sameBrowser(c, req, old.data.mark)) ? await ownerOf(c, old.data.who) : null;
    return owner ? finish(c, req, owner, old!.data.t, old!.data.who.provider) : expired();
  }
  const n = await takeCode<Newcomer>(c, "newcomer", k);
  if (!n) return expired();
  // 不等人幫忙接了：那一件就收起來
  c.after(batch(c.vault, [st("UPDATE claims SET state = 'no', decided_at = ? WHERE provider = ? AND subject = ? AND state = 'waiting'", c.at, n.data.who.provider, n.data.who.sub)]));
  return firstTime(c, req, n.data.who, n.data.t);
}

/** GET /go/confirm、POST /go/confirm：換了瀏覽器才回來的登入。 */
export async function confirmPage(c: Ctx, req: Request): Promise<Response> {
  const k = new URL(req.url).searchParams.get("k") ?? "";
  const n = await peekCode<Newcomer>(c, "confirm", k);
  if (!n || !(await sameBrowser(c, req, n.data.mark))) return expired();
  if (n.data.link) return linkPage(c, n.member ?? "", n.data, k);
  return page({ title: "確認登入", body: `${face(n.data.who)}<h1>要用這個帳號登入嗎？</h1><p>剛才的登入換到這個瀏覽器來了，按一下就完成。</p>${form("/go/confirm", k, "是我，登入")}<a class="link" href="${esc(againUrl(n.data.who.provider, n.data.t))}">不是我，換一個帳號</a>` });
}
/** 要加到誰的帳號：寫出他的名字，不是自己的帳號就不要按。 */
async function linkPage(c: Ctx, member: string, n: Newcomer, k: string): Promise<Response> {
  const app = PROVIDER_NAME[n.who.provider];
  const name = (await row<{ display: string }>(c.roster, "SELECT display FROM persons WHERE id = ?", member))?.display ?? "這位會員";
  return page({ title: `加上 ${app} 登入`, body: `${face(n.who)}<h1>要加到「${esc(name)}」的帳號嗎？</h1><p>加好以後，用這個 ${app} 登入，就會進到「${esc(name)}」的帳號。</p>${form("/go/confirm", k, "是我的帳號，加上")}<a class="btn plain" href="${esc(n.t.way === "app" ? toApp(n.t, { error: "cancelled" }) : "/")}">不是我的帳號，不要加</a>` });
}
export async function postConfirm(c: Ctx, req: Request): Promise<Response> {
  const { k } = await posted(c, req);
  const look = await peekCode<Newcomer>(c, "confirm", k, true);
  if (!look?.member || !(await sameBrowser(c, req, look.data.mark))) return expired();
  if (look.data.link) return linkTo(c, look.member, look.data.who, look.data.t);
  const n = await takeCode<Newcomer>(c, "confirm", k);
  if (!n?.member) {
    const cur = await browserLogin(c, req);
    return cur && cur.member_id === look.member ? finish(c, req, look.member, look.data.t, look.data.who.provider) : expired();
  }
  touch(c, n.member, n.data.who);
  return finish(c, req, n.member, n.data.t, n.data.who.provider);
}

/** 「請人幫我接回來」：寫下名字，送到後台的「今天」。 */
export async function helpPage(c: Ctx, req: Request, error = ""): Promise<Response> {
  const k = new URL(req.url).searchParams.get("k") ?? "";
  const n = await mine(c, req, k);
  if (!n) return expired();
  return page({
    title: "請人幫我接回來",
    body: `<h1>請人幫你接回來</h1><p>寫下以前用的名字，我們看過以後幫你接好。</p>${error ? `<p class="err">${esc(error)}</p>` : ""}${form("/go/help", k, "送出", false, `<label>你的名字<input name="name" required maxlength="50" autocomplete="name" value="${esc(cleanName(n.who.name))}"></label><label>你的中心、上手，或以前怎麼登入的<textarea name="note" maxlength="300"></textarea></label>`)}<a class="link" href="${esc(withQuery("/go/new", { k, how: "back" }))}">回上一步</a>`,
  });
}
const CLAIM_NOTICE = JSON.stringify({ title: "有人想接回原本的帳號", body: "打開看是誰，再接到他原本的帳號。", link: "/admin/claims" });
export async function postHelp(c: Ctx, req: Request): Promise<Response> {
  const { k, form: f } = await posted(c, req);
  const n = await mine(c, req, k);
  if (!n) return expired();
  const name = cleanName(f.get("name"));
  if (!name) return helpPage(c, new Request(`${c.issuer}/go/help?k=${encodeURIComponent(k)}`, { headers: { cookie: req.headers.get("cookie") ?? "" } }), "請寫下你的名字");
  const text = (f.get("note") ?? "").replace(/\p{Cc}/gu, " ").trim().slice(0, 300) || null;
  const id = newUuid(c.now.getTime());
  const admins = await rows<{ member_id: string }>(c.roster, "SELECT member_id FROM roles WHERE role = 'super_admin' AND unit = ''");
  // 通知只說「有人要接回帳號」；他是誰、寫了什麼，進後台才看得到
  await both(
    c, "claim",
    [st("INSERT INTO claims (id, provider, subject, email, name, note, at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (provider, subject) WHERE state = 'waiting' DO UPDATE SET name = excluded.name, note = excluded.note", id, n.who.provider, n.who.sub, emailNorm(n.who.email), name, text, c.at)],
    admins.flatMap((a) => [st("INSERT INTO notices (member_id, type, payload_json, same, at) VALUES (?, 'claim.new', ?, ?, ?) ON CONFLICT DO NOTHING", a.member_id, CLAIM_NOTICE, `claim:${n.who.provider}:${c.at.slice(0, 10)}`, c.at), event(c, "notice", a.member_id)]),
  );
  const home = n.t.way === "app" ? toApp(n.t, { error: "claimed" }) : "/";
  return page({ title: "已經送出", body: `<h1>已經送出</h1><p>接好以後，你再按一次 ${PROVIDER_NAME[n.who.provider]} 登入，就會進到原本的帳號。</p><a class="btn" href="${esc(home)}">先逛逛</a>` });
}
