/**
 * 先畫的首頁：和 App 的首頁同一份資料、同一個順序（apps/app/src/features/home/page.tsx、packages/kit/src/skin/classic/home.tsx）。
 * 只畫打開時看得到的，下面的等 App 接手。改了首頁的長相，這裡跟著改；沒改到也不會壞，只是換手時會跳一下。
 */
import { hoursText } from "../../../../../packages/shared/src/walk/rank.ts";
import { GROVE_HOURS, type HomeGrove, type HomePage, type HomeResume, type HomeStep, type HomeTree } from "../../../../../packages/shared/src/walk/home.ts";
import { TREE_BOX, TREE_SOIL, TREE_TRUNK, treeGrow, treeParts } from "../../../../../packages/shared/src/walk/tree-shape.ts";
import { XMAS_SNOW, xmasGrow, xmasTree } from "../../../../../packages/shared/src/skins/xmas.ts";
import type { CourseCard } from "../../../../../packages/shared/src/content.ts";
import { courseLines, lockText, minutesText, whenTag } from "../../../../../packages/kit/src/content/say.ts";
import type { Tint } from "../../../../../packages/kit/src/theme/tokens.ts";
import { bar, box, cover, type Draw, ic, listRow, p, ring, tint } from "./parts.ts";

/** 過耶誕：首頁的小樹換成耶誕樹（packages/kit/src/skin/xmas/tree.tsx）。平常的那棵也留著，會員自己換回經典校園時看得到（view/skins.ts）。 */
const xmas = (stage: number): string =>
  `<svg class="xt" viewBox="${TREE_BOX}">${XMAS_SNOW.map((x) => `<ellipse cx="${x.cx}" cy="${x.cy}" rx="${x.rx}" ry="${x.ry}" fill="${x.fill}"/>`).join("")}<g transform="${xmasGrow(stage)}">${xmasTree(stage).map((x) => `<path d="${x.d}" fill="${x.fill ?? "none"}"${x.line ? ` stroke="${x.line}"` : ""}/>`).join("")}</g></svg>`;
const tree = (cls: string, stage: number, skin?: string): string =>
  `<div class="${cls}"><svg viewBox="${TREE_BOX}">${TREE_SOIL.map((x) => `<ellipse cx="${x.cx}" cy="${x.cy}" rx="${x.rx}" ry="${x.ry}" fill="${x.fill}"/>`).join("")}<g transform="${treeGrow(stage)}">${treeParts(stage).map((x) => `<path d="${x.d}" ${x.fill ? `fill="${x.fill}"` : `fill="none" stroke="${TREE_TRUNK}" stroke-width="4" stroke-linecap="round"`}/>`).join("")}</g></svg>${skin === "xmas" ? xmas(stage) : ""}</div>`;

function treeCard(t: HomeTree, d: Draw): string {
  const left = Math.max(0, t.goal - t.minutes);
  const water = `<div class="bn wt${t.watered ? " on" : ""}">${ic(d, t.watered ? "checkmark-circle" : "water", 20)}${p("t3", t.watered ? "今天澆過了" : "澆水簽到")}</div>`;
  const days = `<div class="gd"><b>${t.streak}</b>${p("t7", "天連續")}</div>`;
  return `<div class="cd f nt" style="flex-direction:row;gap:calc(12px*var(--sp,1))">${tree("tr", t.stage, d.skin)}<div class="g" style="display:flex;flex-direction:column;gap:calc(7px*var(--sp,1))">${p("t2", `今天看了 ${t.minutes} 分鐘`)}${bar(t.goal ? t.minutes / t.goal : 0)}${p("t6 m", left ? `再 ${left} 分鐘就達到今天的目標` : "今天的目標達成了")}<div class="f" style="align-items:stretch;justify-content:space-between;gap:calc(8px*var(--sp,1))">${water}${days}</div></div></div>`;
}
function resume(r: HomeResume, d: Draw): string {
  const left = Math.ceil((r.tile.seconds - r.pos) / 60);
  const sub = [r.tile.sub, r.tile.seconds && left > 0 ? `還剩 ${minutesText(left)}` : ""].filter(Boolean).join("・");
  const play = `<div class="go"><div>${ring(r.pct / 100, 66, 6, "var(--go)", ic(d, "play", 28))}</div></div>`;
  const pic = cover({ pic: r.tile.pic, title: r.tile.title, tint: r.tile.tint, w: 390 }, d).replace(/<\/div>$/, `${play}</div>`);
  return box("cd kw", `${pic}<div class="f" style="gap:calc(12px*var(--sp,1));padding:calc(14px*var(--sp,1))"><div class="g">${p("t2 c2", r.tile.title)}${p("t6 m c2", sub)}</div><div class="bn t2">繼續看</div></div>`, r.tile.path, "padding:0;gap:0;overflow:hidden");
}
const STEP_ICON: Record<HomeStep["key"], string> = { profile: "ph-identification-card-fill", video: "ph-play-circle-fill", friend: "ph-user-plus-fill" };
const steps = (list: HomeStep[], d: Draw): string =>
  `<div class="cd" style="gap:calc(4px*var(--sp,1))"><div class="f">${p("t2 g", "三步上手")}${p("t5 m", `${list.filter((s) => s.done).length} / ${list.length}`)}</div>${list.map((s, i) => listRow(d, { dense: true, icon: s.done ? "checkmark-circle" : STEP_ICON[s.key], color: s.done ? "var(--ok)" : undefined, title: s.title, href: s.done ? "" : s.href, line: i < list.length - 1 })).join("")}</div>`;
// class 有 gs 的：舊版網站的登入正要換成新的人（html.o）看不到，不可以叫他登入。
const login = (d: Draw): string =>
  `<div class="cd gs"><div class="em0"><span>${ic(d, "hg-seedling", 28)}</span>${p("t2", "登入後，這裡有你的小樹")}${p("t4 m", "看課就會長大，也會記得你看到哪裡、今天可以做哪三件小事。", "max-width:420px")}<a class="bn t2" href="/gate?back=%2Fhome">登入</a></div></div>`;
const tasks = (d: Draw, list: HomePage["tasks"]): string =>
  !list.length ? "" : `<div class="cd pc o1">${list.map((t, i) => listRow(d, { icon: t.done ? "checkmark-circle" : t.icon, color: t.done ? "var(--ok)" : undefined, title: t.title, sub: t.done ? "做到了" : t.n > 1 ? `還差 ${Math.max(1, t.n - t.now)} ${t.unit}` : "", href: t.href, line: i < list.length - 1 })).join("")}</div>`;
function grove(g: HomeGrove, d: Draw): string {
  const top = GROVE_HOURS[Math.min(g.stage + 1, GROVE_HOURS.length - 1)]! * 3600;
  const words = `${g.people ? `這個月 ${g.people} 位夥伴一起看了 ${hoursText(g.seconds)}` : "這個月還沒有人開始，看一支就會發芽"}${g.next && g.people ? `，再 ${hoursText(g.next)}就長大` : ""}${g.grown ? `。已經種成 ${g.grown} 棵` : ""}`;
  return box("cd o2 no f", `${tree("tg", g.stage, d.skin)}<div class="g" style="display:flex;flex-direction:column;gap:calc(5px*var(--sp,1))">${p("t2 c2", `${g.name}一起種的樹`)}${bar(g.next ? g.seconds / top : 1)}${p("t6 m", words)}</div>`, g.path, "flex-direction:row;gap:calc(12px*var(--sp,1))");
}
function shelf(d: Draw, o: { title: string; icon: string; tint: Tint; cls?: string }, list: CourseCard[]): string {
  if (!list.length) return "";
  const cards = list.slice(0, 5).map((x) => {
    const { sub, meta } = courseLines(x, d.today);
    const when = whenTag(x.starts, x.ends, d.today, d.tags);
    return box("", `${cover({ pic: x.pic, title: x.title, tint: x.tint, w: 230, when, time: x.lessons ? String(x.lessons) : "", lock: lockText(x.gate) }, d)}<div>${p(`t3 c3${when?.over ? " m" : ""}`, x.title)}${p("t5 m c1", sub)}${p("t6 m c1", meta)}</div>`, x.path);
  });
  return `<div class="${o.cls ?? ""}"><div class="hd" style="${tint(o.tint)}">${ic(d, o.icon, 27)}${p("t1 c2", o.title)}<a href="/find?head=courses">${p("t5 m", "看全部", "font-weight:700")}${ic(d, "chevron-forward", 16)}</a></div><div class="cr">${cards.join("")}</div></div>`;
}
/** guest＝沒登入（不是「還不知道是誰」）。 */
export function realHome(page: HomePage, d: Draw & { guest: boolean }): string {
  const [now, ...more] = page.resume;
  const extra = d.guest ? login(d) : page.steps.length ? steps(page.steps, d) : "";
  const quote = page.quote ? `<div class="f o2 no" style="align-items:flex-start;gap:calc(10px*var(--sp,1));padding:calc(4px*var(--sp,1)) calc(6px*var(--sp,1))">${ic(d, "ph-plant-fill", 24, "var(--go)")}${p("t3 ac g", page.quote)}</div>` : "";
  const rank = page.rank ? `<div class="cd pc o2 no">${listRow(d, { icon: "ph-trophy-fill", title: "排行榜", sub: "看看這個星期誰最用功", href: "/rank" })}</div>` : "";
  const small = quote + (page.grove ? grove(page.grove, d) : "") + rank;
  const say = `<div class="cd ev"><span>${ic(d, "mic", 48)}</span><div>${p("t1", "按一下，用說的")}${p("t3", "說錯字不用改，都能找得到")}${p("t4 m", "例如「王老師」「表揚大會」「淨水器」")}</div></div>`;
  // 還沒看完的那一排（好幾列小卡）排在活動前面：有的時候活動已經在畫面外了，留給 App 畫。
  const shelves = more.length ? "" : shelf(d, { title: "快要開始的活動", icon: "ph-calendar-dots-fill", tint: "red" }, page.soon) + shelf(d, { title: "新上架", icon: "ph-sparkle-fill", tint: "green", cls: "no" }, page.fresh);
  return `<div class="rl wd" data-real>${say}${extra}<div class="two"><div>${page.tree ? treeCard(page.tree, d) : ""}${now ? resume(now, d) : small}</div><div>${tasks(d, page.tasks)}${now ? small : ""}</div></div>${shelves}</div>`;
}
