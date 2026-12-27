/** 每週學習報告這封信的長相（純文字＋HTML）。內容怎麼算在 weekly.ts。格式杜杜龍 2026-12-26 看過說 ok，要改先給他看。 */
import { type Mail, esc, mailBox, mailButton, mailFrame, PAPER, siteUrl } from "./mail.ts";
import { addDays, PLAIN, SITES, type SkinId } from "../../shared.ts";

/** 個人這一週：來了幾天、看了幾支教材、幾分鐘、看完幾堂、幾支短影音、幾枚徽章。 */
export type Mine = { days: number; lessons: number; minutes: number; done: number; reels: number; badges: number };
export type Card = { title: string; from: string; img: string | null; link: string; why: string };
export type Site = { members: number; lessons: number; newLessons: number | null; hours: number; views: number; newCourses: { title: string; link: string }[]; newCourseN: number };
export type Report = {
  /** 這一週的第一天。 */
  week: string;
  name: string;
  mine: Mine;
  last: Mine | null;
  /** 比幾 % 的學員更認真；不到一半就不說（0）。 */
  beats: number;
  badgeNames: string[];
  resume: { title: string; /** 哪一門課：教材名稱常常只有日期，不寫看不出是什麼。 */ from: string; percent: number; link: string } | null;
  site: Site;
  picks: Card[];
  hot: Card[];
  quote: string;
};
const num = (n: number) => n.toLocaleString("en-US");

/** token 空白＝後台預覽：連結不記「從信裡回來」。skin＝寄的這一天是哪一款佈景。 */
export function weeklyMail(r: Report, token: string, skin: SkinId = "classic"): Mail {
  const look = PLAIN[skin];
  const md = (d: string) => `${Number(d.slice(5, 7))} 月 ${Number(d.slice(8))} 日`;
  const span = `${md(r.week)}～${md(addDays(r.week, 6))}`;
  const go = (to: string) => (token ? `${SITES.learn}/api/v2/mail/go?t=${token}&w=${r.week}&to=${encodeURIComponent(to)}` : siteUrl(to));
  const unsub = token ? `${SITES.learn}/api/v2/mail/unsub?t=${token}` : `${SITES.learn}/me/settings`;
  const x = r.mine;
  const active = x.lessons > 0 || x.reels > 0 || x.days >= 2;
  const hi = r.name ? `${r.name}，` : "";
  const head = active ? `${hi}這是你上週的學習報告` : `${hi}來看看大家上週在學什麼`;
  const diff = (a: number, b: number | undefined, unit: string) => (b === undefined ? "" : a > b ? `比前一週多 ${a - b} ${unit}` : a === b && a > 0 ? "和前一週一樣" : "");
  const tiles = active
    ? [
        { n: num(x.days), label: "天有來學習", sub: diff(x.days, r.last?.days, "天") },
        x.lessons || !x.reels ? { n: num(x.lessons), label: "支教材看過", sub: diff(x.lessons, r.last?.lessons, "支") } : { n: num(x.reels), label: "支短影音看過", sub: diff(x.reels, r.last?.reels, "支") },
        x.badges ? { n: num(x.badges), label: "枚新徽章", sub: "" } : x.minutes >= 5 ? { n: num(x.minutes), label: "分鐘學習時間", sub: "" } : { n: num(x.reels), label: "支短影音看過", sub: "" },
      ]
    : [];
  const cheer = r.beats ? `你比 ${r.beats}% 的學員更認真，繼續保持！` : active ? "每天看一點，累積起來就很可觀。" : `上週比較忙嗎？沒關係，現在花 3 分鐘看一支，就重新開始了。`;
  const s = r.site;
  const grow = [
    `全站現在有 ${num(s.lessons)} 堂教材、約 ${num(s.hours)} 小時${s.newLessons ? `（上週新增 ${num(s.newLessons)} 堂）` : ""}`,
    s.newCourseN ? `上週上架 ${num(s.newCourseN)} 門新課程` : "",
    `一共 ${num(s.members)} 位學員`,
    s.views ? `上週大家一共看了 ${num(s.views)} 支` : "",
  ].filter(Boolean);

  const h2 = (t: string) => `<div style="font-size:19px;line-height:1.4;font-weight:800;color:${PAPER.ink};margin:0 0 12px">${esc(t)}</div>`;
  const table = (rows: string) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0"><tr>${rows}</tr></table>`;
  const tileHtml = tiles.length
    ? `<div style="margin:16px 0 4px">${table(tiles.map((t) => `<td width="${Math.floor(100 / tiles.length)}%" align="center" valign="top" style="padding:0 4px"><div style="font-size:34px;line-height:1.1;font-weight:800;color:${look.main}">${esc(t.n)}</div><div style="font-size:14px;line-height:1.5;color:${PAPER.soft}">${esc(t.label)}</div>${t.sub ? `<div style="font-size:12px;line-height:1.5;color:${PAPER.note}">${esc(t.sub)}</div>` : ""}</td>`).join(""))}</div>`
    : "";
  // 推薦的第一支放大圖，其餘一列一支（左邊小圖、右邊標題），信才不會太長。
  const words = (c: Card, rank: number) => `<div style="font-size:17px;line-height:1.45;font-weight:700">${rank ? `${rank}. ` : ""}${esc(c.title)}</div><div style="font-size:14px;line-height:1.5;color:${PAPER.dim}">${esc(c.from)}</div>${c.why ? `<div style="font-size:14px;line-height:1.5;color:${PAPER.note}">${esc(c.why)}</div>` : ""}`;
  const pic = `display:block;height:auto;background:${PAPER.line}`;
  const big = (c: Card) => `<a href="${esc(go(c.link))}" style="display:block;text-decoration:none;color:${PAPER.ink};margin:0 0 6px"><img src="${esc(c.img!)}" width="534" alt="" style="${pic};width:100%;max-width:534px;border-radius:12px;margin:0 0 8px">${words(c, 0)}</a>`;
  const line = (c: Card, rank = 0) =>
    table(`${c.img ? `<td width="128" valign="top" style="padding:8px 12px 8px 0"><a href="${esc(go(c.link))}"><img src="${esc(c.img)}" width="128" alt="" style="${pic};width:128px;border-radius:10px"></a></td>` : ""}<td valign="top" style="padding:8px 0"><a href="${esc(go(c.link))}" style="display:block;text-decoration:none;color:${PAPER.ink}">${words(c, rank)}</a></td>`);
  const badges = r.badgeNames.length ? `新徽章：${r.badgeNames.join("、")}${x.badges > r.badgeNames.length ? `…等 ${x.badges} 枚` : ""}` : "";
  const html = mailFrame(
    `${mailBox(
      `<div style="font-size:23px;line-height:1.4;font-weight:800">${esc(head)}</div><div style="font-size:14px;line-height:1.6;color:${PAPER.dim}">${esc(span)}</div>${tileHtml}<div style="font-size:16px;line-height:1.7;color:${PAPER.text};margin:12px 0 0">${esc(cheer)}</div>${badges ? `<div style="font-size:15px;line-height:1.7;color:${PAPER.soft}">${esc(badges)}</div>` : ""}${
        r.resume
          ? `<div style="border-top:1px solid ${PAPER.line};margin:16px 0 0;padding:14px 0 0"><div style="font-size:14px;color:${PAPER.dim}">看到一半的（${r.resume.percent}%）</div><div style="font-size:17px;line-height:1.5;font-weight:700;margin:2px 0">${esc(r.resume.title)}</div><div style="font-size:14px;line-height:1.4;color:${PAPER.dim};margin:0 0 12px">${esc(r.resume.from)}</div>${mailButton("接著看", go(r.resume.link), look)}</div>`
          : `<div style="margin:16px 0 0">${mailButton("打開行動大學", go("/"), look)}</div>`
      }`,
    )}
${r.picks.length ? mailBox(`${h2("為你推薦")}${r.picks.map((c, i) => (i || !c.img ? line(c) : big(c))).join("")}`) : ""}
${r.hot.length ? mailBox(`${h2("上週熱門")}${r.hot.map((c, i) => line(c, i + 1)).join("")}`) : ""}
${mailBox(
  `${h2("行動大學上週的成長")}${grow.map((g) => `<div style="font-size:16px;line-height:1.7;color:${PAPER.text}">・${esc(g)}</div>`).join("")}${
    s.newCourses.length ? `<div style="border-top:1px solid ${PAPER.line};margin:12px 0 0;padding:12px 0 0"><div style="font-size:14px;color:${PAPER.dim};margin:0 0 4px">最新上架</div>${s.newCourses.map((c) => `<a href="${esc(go(c.link))}" style="display:block;font-size:16px;line-height:1.5;font-weight:700;color:${look.main};text-decoration:none;padding:5px 0">${esc(c.title)}</a>`).join("")}</div>` : ""
  }`,
)}
${r.quote ? `<div style="font-size:16px;line-height:1.8;color:${PAPER.soft};text-align:center;padding:6px 14px 14px">「${esc(r.quote)}」</div>` : ""}`,
    `<p style="margin:0">這封信一週只寄一次。不想收到：<a href="${esc(unsub)}" style="color:${PAPER.dim}">按這裡取消每週學習報告</a></p>`,
    skin,
  );
  const listOf = (title: string, list: Card[], dot: (i: number) => string) => (list.length ? `【${title}】\n${list.map((c, i) => `${dot(i)}${c.title}（${c.from}）\n  ${go(c.link)}`).join("\n")}` : "");
  const text = [
    `${head}（${span}）`,
    tiles.map((t) => `${t.n} ${t.label}${t.sub ? `（${t.sub}）` : ""}`).join("、"),
    cheer,
    badges,
    r.resume ? `看到一半的：${r.resume.title}（${r.resume.from}）\n接著看：${go(r.resume.link)}` : "",
    listOf("為你推薦", r.picks, () => "・"),
    listOf("上週熱門", r.hot, (i) => `${i + 1}. `),
    `【行動大學上週的成長】\n${grow.map((g) => `・${g}`).join("\n")}`,
    r.quote ? `「${r.quote}」` : "",
    `——\n這封信一週只寄一次。不想收到，按這裡取消：${unsub}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    subject: active ? `${hi}你的每週學習報告：${x.lessons ? `看了 ${x.lessons} 支教材、` : ""}學習 ${x.days} 天` : `${hi}上週大家都在看這幾支影片`,
    text, html,
    // 信箱軟體上方的「取消訂閱」按鈕。
    ...(token ? { headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
  };
}
