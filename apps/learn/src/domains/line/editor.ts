/** 小編專區（下方選單第三格）：選「活動 EDM」或「哪個月的課表」，接著 30 分鐘內傳的照片直接上架到他管的中心。 */
import { iso, twDay } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { row, rows, run } from "../../kernel/db.ts";
import { shiftMonth } from "../notices/monthly.ts";
import { type LineMessage, say } from "./api.ts";
import { askCard } from "./cards.ts";
import { type Me, meOf, textFor } from "./me.ts";
import { type Kind, deskOf, newOffers } from "./poster.ts";
import { publish } from "./publish.ts";
import { editorPraise } from "./words.ts";

const MINUTES = 30;
const NO_DESK = "你目前沒有中心或團隊管理員身分，無法使用小編專區。";
/** 課表可以選的三個月：上個月、本月、下個月。 */
export const monthsAt = (ms: number): string[] => [-1, 0, 1].map((n) => shiftMonth(twDay(ms).slice(0, 7), n));
/** 「🏓 活動EDM」：第一個空格前面是圖示，後面是名稱（後台可以改）。 */
const named = (s: string): { icon: string; title: string } => {
  const m = /^(\S+)\s+(.+)$/s.exec(s.trim());
  return m ? { icon: m[1]!, title: m[2]!.trim() } : { icon: "", title: s.trim() };
};
const namesOf = async (b: Base) => ({ edm: named(await textFor(b, "edEdmBtn")), sch: named(await textFor(b, "edSchBtn")) });

/** 按了「小編專區」：問要上傳哪一種。 */
export async function editorStart(b: Base, me: Me): Promise<LineMessage[]> {
  const desk = await deskOf(b, me.id);
  if (!desk) return [say(NO_DESK)];
  const { edm, sch } = await namesOf(b);
  return [askCard(await textFor(b, "edStartTitle", { 中心: desk.name }), editorPraise(me.hello), `要上傳「${desk.name}」的？`, [
    { ...edm, data: "a=ed&k=edm", say: `小編專區：${edm.title}` },
    { ...sch, data: "a=ed&k=sch", say: `小編專區：${sch.title}` },
  ])];
}
/** 選了哪一種；課表再問哪個月。選好就開始等他傳照片。 */
export async function editorPick(b: Base, origin: string, line: string, q: URLSearchParams): Promise<LineMessage[]> {
  const me = await meOf(b, origin, line);
  const desk = me && (await deskOf(b, me.id));
  if (!me || !desk) return [say(NO_DESK)];
  const { edm, sch } = await namesOf(b);
  const kind: Kind = q.get("k") === "edm" ? "poster" : "schedule";
  const month = q.get("ym") ?? "";
  const months = monthsAt(b.ms);
  if (kind === "schedule" && !months.includes(month)) {
    const list = months.map((m) => ({ icon: sch.icon, title: `${Number(m.slice(5))}月`, data: `a=ed&k=sch&ym=${m}`, say: `${Number(m.slice(5))}月${sch.title}` }));
    return [askCard(await textFor(b, "edMonthTitle", { 中心: desk.name }), editorPraise(me.hello), "要覆蓋哪一個月？", list)];
  }
  await run(b.db, "INSERT OR REPLACE INTO line_editors (line_id, member_id, kind, unit_id, month, at) VALUES (?, ?, ?, ?, ?, ?)", line, me.id, kind, desk.unit, kind === "schedule" ? month : "", b.now);
  return [say(kind === "poster" ? `📸 好的！請傳${edm.title}照片給我` : `📸 好的！請傳 ${Number(month.slice(5))} 月${sch.title}照片給我`)];
}

/**
 * 剛存好的這一批是不是小編專區在等的：是就直接上架（EDM 最多 10 張；課表用第一張），上架完結束等待。
 * 沒有在等、這一批沒有照片回 null（照一般的回覆）。
 */
export async function editorTakes(b: Base, o: { origin: string; line: string; me: Me; files: { id: string; kind: string }[]; /** 這一批其他要說的（沒存成的、還在存的）。 */ more: string[] }): Promise<LineMessage[] | null> {
  const pics = o.files.filter((f) => f.kind === "image");
  if (!pics.length) return null;
  const mode = await row<{ kind: Kind; unit_id: string; month: string }>(
    b.db, "DELETE FROM line_editors WHERE line_id = ? AND member_id = ? AND at > ? RETURNING kind, unit_id, month", o.line, o.me.id, iso(Date.now() - MINUTES * 60_000),
  );
  if (!mode) return null;
  const desk = await deskOf(b, o.me.id);
  if (desk?.unit !== mode.unit_id) return [say(NO_DESK)];
  const take = pics.slice(0, mode.kind === "schedule" ? 1 : 10);
  const read = await rows<{ id: string; day: string | null }>(b.db, "SELECT f.id, t.happened_on AS day FROM locker_files f JOIN image_texts t ON t.image = f.file_key WHERE f.id IN (SELECT value FROM json_each(?))", JSON.stringify(take.map((x) => x.id)));
  const dayOf = (id: string): string | null => (mode.kind === "poster" ? (read.find((r) => r.id === id)?.day ?? null) : null);
  const offers = await newOffers(b, { line: o.line, member: o.me.id, unit: mode.unit_id }, take.map((x) => ({ file_id: x.id, kind: mode.kind, month: mode.month, happened_on: dayOf(x.id) })));
  const rest = o.files.length - take.length;
  return publish(b, { origin: o.origin, line: o.line, member: o.me.id, offers, greet: editorPraise(o.me.hello), more: [...(rest > 0 ? [`另外 ${rest} 個檔案存進雲端檔案`] : []), ...o.more] });
}
