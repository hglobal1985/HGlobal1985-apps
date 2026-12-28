/**
 * 先畫的課程頁：和 App 的課程頁同一份資料、同一個順序（apps/app/src/features/play/course-page.tsx、course/*、player/slot.tsx）。
 * 上面是封面和大按鈕，下面是課名、四顆按鈕、教材；平板橫的和電腦教材在右邊。字的算法和 App 共用（packages/shared/src/watch）。
 */
import { hasPages } from "../../../../../packages/shared/src/docs.ts";
import { count } from "../../../../../packages/shared/src/text.ts";
import { clock } from "../../../../../packages/shared/src/time.ts";
import { shareNoOf } from "../../../../../packages/shared/src/share.ts";
import type { JoinPage } from "../../../../../packages/shared/src/walk/order.ts";
import type { CoursePage, PageLesson } from "../../../../../packages/shared/src/watch/course.ts";
import { canAsk, maskTerms, maskTitle } from "../../../../../packages/shared/src/watch/mask.ts";
import { aiOff, blockNote, blocksOf, factsOf, kindOf, MANY_LESSONS, noteOf, numbersIn, openAtFirst, type Shown, speakersOf } from "../../../../../packages/shared/src/watch/steps.ts";
import { whenLine } from "../../../../../packages/shared/src/watch/when.ts";
import { BUG } from "../icons.ts";
import { esc } from "../text.ts";
import { box, type Draw, ic, img, p, ring } from "./parts.ts";

type Look = Draw & { /** 能不能報名、誰審核（要報名的課才有）。 */ join?: JoinPage; /** 沒登入（不是「還不知道是誰」）。 */ guest: boolean; unknown: boolean; /** 網址問號後面的：?3＝第 3 筆教材。 */ search: string };
/** 打開時最多先畫幾列教材：畫面放不下那麼多，其他的等 App。 */
const ROWS = 12;

/** 網址指定的那一筆；沒指定就是上次看到的、還沒看的第一筆。 */
function nowOf(page: CoursePage, ask: URLSearchParams): PageLesson | null {
  const no = shareNoOf(ask);
  const id = ask.get("lesson");
  return page.lessons.find((x) => (no !== null && x.no === no) || x.id === id) ?? page.lessons.find((x) => x.id === page.now) ?? page.lessons[0] ?? null;
}
const key = (d: Draw, href: string, label: string, icon: string, up = false): string => `<a class="sb0" href="${esc(href)}"${up ? " data-up" : ""} aria-label="${label}">${ic(d, icon, 24)}</a>`;
/** 最上面那一格：封面、大按鈕、時間；還不能看的蓋上原因。 */
function stage(page: CoursePage, now: PageLesson | null, d: Look): string {
  const { card } = page;
  const pic = now?.pic ?? card.pic;
  const ratio = now?.media ? (now.pic?.ratio ?? null) : null;
  const shut = !card.gate.open;
  const ready = !shut && now?.gate.open && now.media ? now : null;
  const part = ready && !ready.my?.done ? Math.min(99, ready.my?.pct ?? 0) / 100 : 0;
  const at = ready ? ready.seconds * part : 0;
  const bar = `<div class="pt${ready ? "" : " rd"}">${key(d, page.up || "/find", "返回", "chevron-back", true)}${page.can.edit || page.can.materials ? key(d, `/studio/${card.id}`, "編輯這門課", "create-outline") : ""}</div>`;
  const face = pic ? `<div class="bl">${img({ src: pic.src }, 160)}</div>${img(pic, 390, pic.rect ? "" : ' class="in" fetchpriority="high"')}` : '<img class="fb" src="/mark.webp?v=1" alt="">';
  const mid = ready
    ? `<div class="sd"></div><div class="pl">${ring(part, 70, 5, "var(--go)", `<div>${ic(d, "play", 32)}</div>`)}</div><div class="tm"><div><b>${at >= 1 ? clock(at) : ""}</b><b>${ready.seconds ? clock(ready.seconds) : ""}</b></div><div class="ln"><i style="width:${part * 100}%"></i><u style="left:${part * 100}%">${BUG}</u></div></div>`
    : "";
  const tall = ratio !== null && ratio < 1 ? ` style="--v:calc(var(--pw)/${ratio});--m:62"` : "";
  return `<div class="pv${shut ? " lo" : ""}"${tall}><div class="pi">${face}${mid}${shut ? mask(page, d) : ""}${bar}</div></div>`;
}
/** 還不能看：鎖頭和原因 → 費用、資格 → 兩顆按鈕。真正的報名在 App 裡按；App 還沒好就先到報名頁。 */
function mask({ card }: CoursePage, d: Look): string {
  const { why } = card.gate;
  const terms = maskTerms(card);
  const join = card.needsEnroll && (why === "pending" || canAsk(card));
  const login = `/gate?back=${encodeURIComponent(card.path)}`;
  const page = `/course/${card.id}/join`;
  const button = (cls: string, words: string, href: string) => `<a class="bn t2 ${cls}" href="${esc(href)}">${esc(words)}</a>`;
  const off = card.priceTba ? "尚未開放報名" : d.join?.can === false ? "目前不能報名" : "";
  const say = (words: string) => p("t6 c2", words, "text-align:center");
  const main = why === "pending" ? `<a class="bn wa" href="${page}">${ic(d, "time-outline", 20)}<span>${p("t2", "報名審核中", "line-height:20px")}${p("t7", "（點擊查看）", "font-weight:400")}</span></a>` : d.guest ? button("re", card.needsEnroll ? "登入後免費報名" : "登入後觀看", login) : off ? `<div class="bn t2 of">${off}</div>` : button("re", "免費報名", page);
  // 還不知道是誰（會員中心忙）的不畫按鈕：不可以叫他登入。
  const code = d.join?.code ? button("se", "輸入邀請碼", d.guest ? login : page) : `<div class="bn se of"><span>${p("t2", "輸入邀請碼", "line-height:20px")}${d.join ? p("t7", "這門課沒有邀請碼", "font-weight:400") : ""}</span></div>`;
  const second = why === "pending" ? (d.join?.order?.cancel ? button("se", "取消報名", page) : "") : join && card.codeOn ? code : "";
  const desk = join && why !== "pending" && card.needsReview && d.join && !d.guest && !off ? say(`審核窗口：${d.join.desk.join("、") || "寰宇總部"}`) : "";
  const note = join && !d.guest && off && d.join?.text && why === "enroll" && !card.priceTba ? say(d.join.text) : "";
  const two = !d.unknown && (join || why === "login") ? `${desk}<div class="bs${d.guest ? " gs" : ""}">${main}${second}</div>${note}` : "";
  const ask = d.guest && why === "login" ? " gs" : ""; // 有 gs 的：舊版網站的登入正要換成新的人（html.o）看不到
  return `<div class="jm"><div class="jt${ask}">${ic(d, "lock-closed", 24)}${p("t2 c2", maskTitle(card))}</div>${terms.length ? `<div class="pr">${terms.map((t, i) => `<b class="t7 c1${i ? "" : " go2"}">${esc(t)}</b>`).join("")}</div>` : ""}${two}</div>`;
}
function head(page: CoursePage, d: Look): string {
  const { card } = page;
  const facts = factsOf(page).map((x) => `<span>${numbersIn(x).map((t, i) => (i % 2 ? `<b>${esc(t)}</b>` : esc(t))).join("")}</span>`).join("");
  const when = whenLine(card);
  // 沒有系列、中心辦的寫「教育中心・○○中心」，連到中心頁。
  const from = card.series ? { name: card.series.name, path: `/series/${card.series.id}` } : card.place;
  const series = from ? `<a class="ac" style="display:inline-block;margin:-13px -8px;padding:13px 8px;font-weight:700" href="${esc(from.path)}">${esc(from.name)}</a>` : "";
  return `<div style="display:flex;flex-direction:column;gap:calc(6px*var(--sp,1))"><div class="f" style="align-items:flex-start;gap:4px"><div class="g" style="display:flex;flex-direction:column;gap:calc(4px*var(--sp,1))"><h1 class="t0">${esc(card.title)}</h1>${series ? `<div class="t5 fw">${series}</div>` : ""}${when ? `<div class="f" style="gap:6px">${ic(d, "calendar-outline", 18, "var(--ac)")}${p("t5", when)}</div>` : ""}</div><span class="sb1 no">${ic(d, page.follow.on ? "notifications" : "notifications-outline", 24, page.follow.on ? "var(--ac)" : "var(--mu)")}</span><span class="sb1 ey">${ic(d, "ellipsis-vertical", 24)}</span></div>${facts ? `<div class="ft"><div class="t5 m">${facts}</div></div>` : ""}</div>`;
}
function acts(page: CoursePage, now: PageLesson | null, d: Look): string {
  const talks = page.comments + [...new Map(page.lessons.map((l) => [l.play, l.comments])).values()].reduce((a, b) => a + b, 0);
  const act = (icon: string, words: string, cls = "") => `<div class="ak${cls}">${ic(d, icon, 24)}<p class="t6 c1" style="font-weight:700">${words}</p></div>`;
  return `<div class="as">${now ? act(now.liked ? "ph-thumbs-up-fill" : "ph-thumbs-up", now.likes ? count(now.likes) : "讚", now.liked ? " on" : "") : ""}${act("ph-chat-circle", talks ? `${count(talks)}<span class="nb"> 留言</span>` : "留言")}${act("ph-bookmark-simple-bold", "收藏", " no")}${act(d.ios ? "share-outline" : "share-social-outline", "分享")}</div>`;
}
const ICON = { play: "play", sound: "headset-outline", file: "document-text-outline", image: "image-outline" } as const;
function rows(page: CoursePage, list: readonly PageLesson[], now: string | null, d: Look): string {
  const names = new Map(page.people.map((x) => [x.id, x]));
  const one = (l: PageLesson) => {
    const shut = !l.gate.open;
    const done = !!l.my?.done;
    const icon = ic(d, shut ? "lock-closed" : done ? "checkmark" : ICON[kindOf(l)], 22, shut ? "var(--mu)" : done ? "var(--ok)" : "var(--ac)");
    const small = shut && page.card.gate.open ? l.gate.text : noteOf(l, { date: page.dates });
    return box(`rw${l.id === now ? " on" : ""}`, `${ring(done ? 1 : (l.my?.pct ?? 0) / 100, 52, 5, done ? "var(--ok)" : "var(--bt)", icon)}<div class="g">${p(`t3 c2${shut ? " m" : ""}`, l.title)}${p(`t6 c1${shut ? " m" : ""}`, speakersOf(l.people, names))}${p(`t6 m c2${shut && d.guest ? " gs" : ""}`, small)}</div><span class="sb1">${ic(d, "ellipsis-vertical", 24)}</span>`, l.no ? `${page.card.path}?${l.no}` : "");
  };
  return `<div class="cd" style="gap:0;padding:calc(6px*var(--sp,1))">${list.map(one).join("")}</div>`;
}
function tabs(page: CoursePage, blocks: readonly Shown[], now: string | null, ask: string | null, d: Look): string {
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
  const open = openAtFirst(blocks, now, ask);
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
/** 課程介紹、上台的人：教材不多的課、左右分兩欄的時候，一打開就看得到。 */
function below(page: CoursePage, d: Look): string {
  const block = (icon: string, title: string, inner: string, n = 0) => `<div class="sn"><div class="f">${ic(d, icon, 22, "var(--ac)")}${p("t2", title)}${n ? `<b class="cu t7">${count(n)}</b>` : ""}</div><div class="cd${n ? " pc" : ""}">${inner}</div></div>`;
  const face = (x: CoursePage["people"][number]) => `<span class="av">${esc([...x.name.trim()][0] ?? "")}${x.avatar ? img({ src: x.avatar }, 48) : ""}</span>`;
  const people = page.people.slice(0, 4).map((x) => box("f pe", `${face(x)}<div class="g">${p("t3 c1", x.name)}${p("t6 m c2", [x.rank, x.title, x.center].filter(Boolean).join("・"))}</div>${ic(d, "chevron-forward", 18, "var(--mu)")}`, x.href)).join("");
  return `<div class="bz">${page.about.trim() ? block("information-circle-outline", "課程介紹", `<p class="t4 c5">${esc(page.about)}</p>`) : ""}${people ? block("ph-microphone-stage", "上台的人", people, page.people.length) : ""}</div>`;
}
export function realCourse(page: CoursePage, d: Look): string {
  const ask = new URLSearchParams(d.search);
  const now = nowOf(page, ask);
  return `${stage(page, now, d)}<div class="rl" data-real><div class="hz">${head(page, d)}${acts(page, now, d)}</div><div class="lz">${tabs(page, blocksOf(page), now?.id ?? null, ask.get("b"), d)}</div>${below(page, d)}</div>`;
}
