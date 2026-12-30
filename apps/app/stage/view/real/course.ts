/**
 * 先畫的課程頁：和 App 的課程頁同一份資料、同一個順序（apps/app/src/features/play/course-page.tsx、course/*、player/slot.tsx）。
 * 上面是封面，下面是課名、四顆按鈕、教材；平板橫的和電腦教材在右邊。字的算法和 App 共用（packages/shared/src/watch）。
 */
import { hasPages } from "../../../../../packages/shared/src/docs.ts";
import { count } from "../../../../../packages/shared/src/text.ts";
import { fileKind } from "../../../../../packages/shared/src/links.ts";
import { fileIcon } from "../../../../../packages/shared/src/file-icon.ts";
import { hostLine } from "../../../../../packages/shared/src/title-block.ts";
import { shareNoOf } from "../../../../../packages/shared/src/share.ts";
import type { JoinPage } from "../../../../../packages/shared/src/walk/order.ts";
import type { CoursePage, PageLesson } from "../../../../../packages/shared/src/watch/course.ts";
import { canAsk, joinSteps, maskTerms, maskTitle } from "../../../../../packages/shared/src/watch/mask.ts";
import { aiOff, blockNote, blocksOf, factsOf, kindOf, MANY_LESSONS, noteOf, openAtFirst, type Shown, speakerLines } from "../../../../../packages/shared/src/watch/steps.ts";
import { infoRows, infoSay, PEEK } from "../../../../../packages/shared/src/watch/info.ts";
import { dayLine, placeLine } from "../../../../../packages/shared/src/watch/when.ts";
import { RING } from "../../../../../packages/kit/src/ui/sizes.ts";
import { esc } from "../text.ts";
import { titleBlock } from "./title.ts";
import { box, type Draw, ic, img, p, ring, tint } from "./parts.ts";

type Look = Draw & { /** 能不能報名、誰審核（要報名的課才有）。 */ join?: JoinPage; /** 沒登入（不是「還不知道是誰」）。 */ guest: boolean; unknown: boolean; /** 網址問號後面的：?3＝第 3 筆教材。 */ search: string };
/** 打開時最多先畫幾列教材：畫面放不下那麼多，其他的等 App。 */
const ROWS = 12;

/** 網址指定的那一筆。 */
function askedOf(page: CoursePage, ask: URLSearchParams): PageLesson | null {
  const no = shareNoOf(ask);
  const id = ask.get("lesson");
  return page.lessons.find((x) => (no !== null && x.no === no) || x.id === id) ?? null;
}
/** 沒指定就是上次看到的、還沒看的第一筆。 */
const nowOf = (page: CoursePage, asked: PageLesson | null): PageLesson | null => asked ?? page.lessons.find((x) => x.id === page.now) ?? page.lessons[0] ?? null;
const key = (d: Draw, href: string, label: string, icon: string, up = false): string => `<a class="sb0" href="${esc(href)}"${up ? " data-up" : ""} aria-label="${label}">${ic(d, icon, 24)}</a>`;
/** 最上面那一格：課程的封面（沒有大按鈕、沒有時間；選了哪一堂才變成播放器），按了放大看海報；還不能看的蓋上原因（杜杜龍 2026-12-29）。 */
function stage(page: CoursePage, d: Look): string {
  const { card } = page;
  const pic = card.pic;
  const shut = !card.gate.open;
  const edit = page.can.edit || page.can.materials ? `<a class="ek" href="/studio/${esc(card.id)}" aria-label="編輯這門課"><span>${ic(d, "pencil", 17)}編輯</span></a>` : "";
  const bar = `<div class="pt rd">${key(d, page.up || "/find", "返回", "chevron-back", true)}${edit}</div>`;
  const face = pic ? `<div class="bl">${img({ src: pic.src }, 160)}</div>${img(pic, 390, pic.rect ? "" : ' class="in" fetchpriority="high"')}` : '<img class="fb" src="/mark.webp?v=1" alt="">';
  const zoom = shut || !(card.edm ?? pic) ? "" : box("zo", `<span>${ic(d, "expand", 16)}${card.edm ? "看海報" : "放大看"}</span>`, card.edm ? `/album/course/${card.id}/c-${card.id}-edm` : "");
  return `<div class="pv${shut ? " lo" : ""}"><div class="pi">${face}${shut ? mask(page, d) : zoom}${bar}</div></div>`;
}
/** 還不能看：鎖頭和原因 → 費用、資格 → 1、2、3 步 → 兩顆按鈕。真正的報名在 App 裡按；App 還沒好就先到報名頁。 */
function mask({ card, solve }: CoursePage, d: Look): string {
  const { why } = card.gate;
  const terms = maskTerms(card);
  const join = card.needsEnroll && (why === "pending" || canAsk(card));
  const login = `/gate?back=${encodeURIComponent(card.path)}`;
  const page = `/course/${card.id}/join`;
  const button = (cls: string, words: string, href: string) => `<a class="bn t2 ${cls}" href="${esc(href)}">${esc(words)}</a>`;
  const off = card.priceTba ? "尚未開放報名" : d.join?.can === false ? "目前不能報名" : "";
  const say = (words: string, cut = "c2") => p(`t6 ${cut}`, words, "text-align:center");
  const main = why === "pending" ? `<a class="bn wa" href="${page}">${ic(d, "time-outline", 20)}<span>${p("t2", "報名審核中", "line-height:20px")}${p("t7", "（點擊查看）", "font-weight:400")}</span></a>` : d.guest ? button("re", card.needsEnroll ? "登入後免費報名" : "登入後觀看", login) : off ? `<div class="bn t2 of">${off}</div>` : button("re", "免費報名", page);
  // 還不知道是誰（會員中心忙）的不畫按鈕：不可以叫他登入。
  const code = d.join?.code ? button("se", "輸入邀請碼", d.guest ? login : page) : `<div class="bn se of"><span>${p("t2", "輸入邀請碼", "line-height:20px")}${d.join ? p("t7", "這門課沒有邀請碼", "font-weight:400") : ""}</span></div>`;
  const second = why === "pending" ? (d.join?.order?.cancel ? button("se", "取消報名", page) : "") : join && card.codeOn ? code : "";
  // 三步以內怎麼做（kit 的 Steps）。
  const steps = (list: readonly string[]) => (list.length ? `<div class="sts${d.guest ? " gs" : ""}">${list.map((x, i) => `<div><b>${i + 1}</b>${p("t6 c2", x, "font-weight:700")}</div>`).join("")}</div>` : "");
  const how = steps(!join ? (solve?.steps ?? []) : d.guest || off || !d.join ? [] : joinSteps(card, d.join.desk));
  const note = join && !d.guest && off && d.join?.text && why === "enroll" && !card.priceTba ? say(d.join.text) : "";
  const two = !d.unknown && (join || why === "login") ? `${how}<div class="bs${d.guest ? " gs" : ""}">${main}${second}</div>${note}` : solve && !d.unknown ? `${how}${solve.say ? say(solve.say, "c3") : ""}${solve.key ? `<div class="bs">${button("re", solve.key.label, solve.key.href)}</div>` : ""}` : "";
  const ask = d.guest && why === "login" ? " gs" : ""; // 有 gs 的：舊版網站的登入正要換成新的人（html.o）看不到
  return `<div class="jm"><div class="jt${ask}">${ic(d, "lock-closed", 24)}${p("t2 c2", maskTitle(card))}</div>${terms.length ? `<div class="pr">${terms.map((t, i) => `<b class="t7 c1${i ? "" : " go2"}">${esc(t)}</b>`).join("")}</div>` : ""}${two}</div>`;
}
function head(page: CoursePage, d: Look): string {
  const { card } = page;
  // 沒有系列、中心辦的寫「教育中心・○○中心」，連到中心頁；系列只有這一門課的只寫名字（和 App 一樣）。
  const from = card.series ? { name: card.series.name, href: page.up === "/find" ? "" : `/series/${card.series.id}` } : card.place ? { name: card.place.name, href: card.place.path } : null;
  return titleBlock(d, { from, title: card.title, when: dayLine(card), host: hostLine(card.hosts.map((h) => h.name), placeLine(card)), facts: factsOf(page), follow: page.follow.on, side: `<span class="sb1 ey">${ic(d, "ellipsis-vertical", 24)}</span>` });
}
function acts(page: CoursePage, now: PageLesson | null, d: Look): string {
  const talks = page.comments + [...new Map(page.lessons.map((l) => [l.play, l.comments])).values()].reduce((a, b) => a + b, 0);
  const act = (icon: string, words: string, cls = "") => `<div class="ak${cls}">${ic(d, icon, 24)}<p class="t6 c1" style="font-weight:700">${words}</p></div>`;
  return `<div class="as">${now ? act(now.liked ? "ph-thumbs-up-fill" : "ph-thumbs-up", now.likes ? count(now.likes) : "讚", now.liked ? " on" : "") : ""}${act("ph-chat-circle", talks ? `${count(talks)}<span class="nb"> 留言</span>` : "留言")}${act("ph-bookmark-simple", "收藏", " no")}${act(d.ios ? "share-outline" : "share-social-outline", "分享")}</div>`;
}
const ICON = { play: "play", sound: "headset-outline", file: "document-text-outline", image: "image-outline" } as const;
/** 頭像：沒有照片用名字的第一個字（kit 的 Avatar）。 */
const face = (x: { name: string; avatar: string | null } | undefined, size: number): string => `<span class="av" style="--z:${size}">${esc([...(x?.name.trim() ?? "")][0] ?? "人")}${x?.avatar ? img({ src: x.avatar }, size) : ""}</span>`;
/** 附件一種一個圖示（App 的 rows.tsx 的 marksOf）。 */
const mark = (d: Look, type: string, size: number): string => {
  const [icon, hue] = fileIcon(type);
  return `<span class="fm" style="${tint(hue)}" role="img" aria-label="${esc(fileKind(type).label)}">${ic(d, icon, size)}</span>`;
};
/** 左邊的圓圈：上台的人和看到哪裡（kit 的 FaceRing；大小照它的 RING）。沒有人的畫三角形或檔案的圖示。 */
function faceRing(l: PageLesson, names: ReadonlyMap<string, CoursePage["people"][number]>, d: Look): string {
  const shut = !l.gate.open;
  const done = !!l.my?.done;
  const who = l.people[0];
  const badge = shut ? ["lock-closed", "var(--mu)"] : done ? ["checkmark", "var(--ok)"] : null;
  const at = shut ? 0 : done ? 1 : (l.my?.pct ?? 0) / 100;
  const inner = who
    ? face({ name: who.name, avatar: names.get(who.id)?.avatar ?? null }, RING.size - 2 * (RING.stroke + RING.gap))
    : badge ? ic(d, badge[0]!, 22, badge[1]) : l.media || !l.files.length ? ic(d, ICON[kindOf(l)], 22, "var(--ac)") : mark(d, l.files[0]!.type, 22);
  return `<div class="fcr">${ring(at, RING.size, RING.stroke, done ? "var(--ok)" : "var(--bt)", inner)}${who && badge ? `<i style="background:${badge[1]}">${ic(d, badge[0]!, 12)}</i>` : ""}</div>`;
}
function rows(page: CoursePage, list: readonly PageLesson[], now: string | null, d: Look): string {
  const names = new Map(page.people.map((x) => [x.id, x]));
  const one = (l: PageLesson) => {
    const shut = !l.gate.open;
    const small = shut && page.card.gate.open ? l.gate.text : noteOf(l, { date: page.dates });
    const kinds = [...new Set(l.files.map((f) => f.type))].slice(!l.media && !l.people.length ? 1 : 0).map((t) => mark(d, t, 20)).join("");
    const line = small || kinds ? `<div class="f fl">${p(`t6 m c2${shut && d.guest ? " gs" : ""}`, small)}${kinds}</div>` : "";
    return box(`rw${l.id === now ? " on" : ""}`, `${faceRing(l, names, d)}<div class="g">${p(`t3 c2${shut ? " m" : ""}`, l.title)}${speakerLines(l.people, names).map((x) => p(`t6 c1${shut ? " m" : ""}`, x)).join("")}${line}</div><span class="sb1">${ic(d, "ellipsis-vertical", 24)}</span>`, l.no ? `${page.card.path}?${l.no}` : "");
  };
  return `<div class="cd" style="gap:0;padding:calc(6px*var(--sp,1))">${list.map(one).join("")}</div>`;
}
function tabs(page: CoursePage, blocks: readonly Shown[], now: string | null, ask: { block: string | null; lesson: string | null }, d: Look): string {
  if (!page.lessons.length) return `<div class="em0"><span>${ic(d, "ph-book-open", 28)}</span>${p("t2", "敬請期待")}${p("t4 m", "這門課的教材還在準備")}</div>`;
  const files = page.lessons.reduce((n, l) => n + l.files.length, 0);
  const at = page.lessons.find((l) => l.id === now);
  const speech = page.can.words && !!at && at.gate.open && (!!at.media || at.files.some((f) => f.kind === "file" && hasPages(f.type)));
  // 逐字稿只有看得到的人才有那一格。
  const words = page.can.words ? `<b class="sp0${speech ? "" : " no0 no"}">逐字稿</b>` : "";
  // class 有 no 的：簡單畫面不顯示；ey＝簡單畫面才有。
  const ai = !aiOff(page, at);
  // 簡單畫面四個都有的時候排兩列（App 一列最多三個）。
  const seg = `<div class="sg0${files || speech || ai ? "" : " no"}${files && speech && ai ? " w2" : ""}"><b class="li">列表</b><b class="gi no">縮圖</b><b class="fi0${files ? "" : " no0 no"}">附件</b>${words}<b${ai ? "" : ' class="no0 no"'}>AI</b></div>`;
  const open = openAtFirst(blocks, ask);
  let left = ROWS;
  const out: string[] = [];
  for (const b of blocks) {
    if (left <= 0) break;
    const show = blocks.length === 1 && !b.title ? "bare" : open.has(b.id);
    const inner = show ? rows(page, b.rows.slice(0, left), now, d) : "";
    left -= show ? b.rows.length : 1;
    const note = [blockNote(b), b.from ? `來自「${b.from.title}」` : ""].filter(Boolean).join("・");
    out.push(show === "bare" ? inner : `<div class="fo"><div class="f fh">${ic(d, show ? "chevron-down" : "chevron-forward", 20, "var(--ac)")}<div class="g">${p("t2", b.title || "其他教材")}${p("t6 m", note)}</div></div>${inner}</div>`);
  }
  // 教材很多才有的「找教材」那一列，打字的框和按鈕先畫出來佔好位置。
  const find = page.lessons.length >= MANY_LESSONS ? `<div class="fz no"><div>${ic(d, "search", 22, "var(--mu)")}<span class="t4 m c1 g">找教材、找講過的話</span></div><b class="t4">${ic(d, "swap-vertical-outline", 20)}排序</b></div>` : "";
  return `${seg}${find}<div class="ls">${out.join("")}</div>`;
}
/** 課程介紹、上台的人、活動資訊（後面兩個平常是收起來的）：教材不多的課、左右分兩欄的時候，一打開就看得到。 */
function below(page: CoursePage, d: Look): string {
  const about = page.about.trim() ? `<div class="sn"><div class="f">${ic(d, "information-circle-outline", 22, "var(--ac)")}${p("t2", "課程介紹")}</div><div class="cd"><p class="t4 c5">${esc(page.about)}</p></div></div>` : "";
  const fold = (icon: string, title: string, more: { n?: number; sub?: string; right?: string }) => `<div class="cd f fc">${ic(d, icon, 24, "var(--ac)")}<div class="g"><div class="f">${p("t2 c1", title)}${more.n ? `<b class="cu t7">${count(more.n)}</b>` : ""}</div>${p("t6 m c1", more.sub ?? "")}</div>${more.right ?? ""}${ic(d, "chevron-down", 22, "var(--mu)")}</div>`;
  const people = page.people.length ? fold("ph-microphone-stage", "上台的人", { n: page.people.length, right: `<div class="f pk">${page.people.slice(0, PEEK.max).map((x) => face(x, PEEK.size)).join("")}</div>` }) : "";
  const list = infoRows(page);
  return `<div class="bz">${about}${people}${list.length ? fold("information-circle-outline", "活動資訊", { sub: infoSay(list) }) : ""}</div>`;
}
export function realCourse(page: CoursePage, d: Look): string {
  const ask = new URLSearchParams(d.search);
  const asked = askedOf(page, ask);
  const now = nowOf(page, asked);
  return `${stage(page, d)}<div class="rl" data-real><div class="hz">${head(page, d)}${acts(page, now, d)}</div><div class="lz">${tabs(page, blocksOf(page), now?.id ?? null, { block: ask.get("b"), lesson: asked?.id ?? null }, d)}</div>${below(page, d)}</div>`;
}
