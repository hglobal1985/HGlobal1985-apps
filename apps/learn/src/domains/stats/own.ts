/**
 * 杜杜龍自己的操作不算進統計。三種情形算他本人：
 * ① 用超級管理員登入 ② 這個瀏覽器登入過超級管理員（手機裡留了記號，換成別的帳號、登出都還在）
 * ③ 沒登入（無痕模式），但裝置特徵和網路位置都和他用過的一樣。登入過的裝置自動記住；沒登入過的可以按「把這一台算成我的」。
 * 只對一半的不算：會場裡有很多同一款 iPhone，網路位置也一樣的只有他自己家裡、辦公室。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { fail, notFound, sha256 } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { audit } from "../../kernel/audit.ts";
import { type OwnDevice, fpText, isFp, iso } from "../../shared.ts";

type Row = { fp: string; net: string; label: string; fixed: number; at: string };
const KEPT = "stats.own";
/** 自動記住的，幾天沒用就不算。 */
const DAYS = 30;
/** 一台裝置最多記幾個網路，全部最多記幾筆。 */
const NETS = 8;
const MOST = 200;

/** 網路位置的比對碼：IPv6 只看前半（同一個家裡的裝置一樣）。算法照舊網站的，登記過的才對得上。 */
export async function netHash(ip: string): Promise<string> {
  return (await sha256(`learn-usage-net|${ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip}`)).slice(0, 24);
}
async function all(b: Base): Promise<Row[]> {
  const had = b.mem.note<Row[]>(KEPT);
  if (had) return had;
  const list = await rows<Row>(b.events, "SELECT fp, net, label, fixed, at FROM own_devices ORDER BY fp, net LIMIT ?", MOST);
  b.mem.keep(KEPT, list, 60_000);
  return list;
}
const live = (b: Base, r: Row): boolean => r.fixed === 1 || r.at >= iso(b.ms - DAYS * 86_400_000);
export async function isOwn(c: Ctx, fp: string): Promise<boolean> {
  const mine = (await all(c)).filter((r) => r.fp === fp && live(c, r));
  return mine.length > 0 && (await netHash(c.ip).then((net) => mine.some((r) => r.net === net)));
}
/** 超級管理員正在用這台：一天記一次就好。 */
export async function rememberOwn(c: Ctx, fp: string): Promise<void> {
  const net = await netHash(c.ip);
  const had = (await all(c)).find((r) => r.fp === fp && r.net === net);
  if (had && had.at.slice(0, 10) === c.now.slice(0, 10)) return;
  await save(c, fp, net, "", 0);
}
async function save(c: Ctx, fp: string, net: string, label: string, fixed: 0 | 1): Promise<void> {
  await write(c.events, [
    st(c.events, "INSERT INTO own_devices (fp, net, label, fixed, at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(fp, net) DO UPDATE SET at = excluded.at, fixed = MAX(fixed, excluded.fixed), label = CASE WHEN excluded.label <> '' THEN excluded.label ELSE label END", fp, net, label, fixed, c.now),
    st(c.events, "DELETE FROM own_devices WHERE fp = ?1 AND net NOT IN (SELECT net FROM own_devices WHERE fp = ?1 ORDER BY fixed DESC, at DESC LIMIT ?2)", fp, NETS),
  ]);
  c.mem.keep(KEPT, undefined, 0);
}

/** GET /admin/stats/own?fp=這台的特徵 */
export async function ownPage(c: Ctx): Promise<{ list: OwnDevice[] }> {
  const by = new Map<string, OwnDevice>();
  for (const r of await all(c)) {
    if (!live(c, r)) continue;
    const x = by.get(r.fp) ?? { fp: r.fp, label: "", at: r.at, nets: 0, fixed: false, here: r.fp === c.q("fp") };
    by.set(r.fp, { ...x, label: x.label || r.label, at: r.at > x.at ? r.at : x.at, nets: x.nets + 1, fixed: x.fixed || r.fixed === 1 });
  }
  return { list: [...by.values()].map((x) => ({ ...x, label: x.label || fpText(x.fp) })).sort((a, b) => Number(b.here) - Number(a.here) || b.at.localeCompare(a.at)) };
}
/** POST /admin/stats/own { fp, label }：把這一台（加上現在的網路）算成我的。 */
export async function addOwn(c: Ctx): Promise<{ list: OwnDevice[] }> {
  const { fp, label } = await c.body<{ fp?: unknown; label?: unknown }>();
  if (!isFp(fp)) return fail(400, "bad_device", "認不出這是哪一種裝置");
  await save(c, fp, await netHash(c.ip), typeof label === "string" ? label.trim().slice(0, 20) : "", 1);
  await write(c.db, [audit(c, "stats.own", "device", fp, `把${fpText(fp)}算成自己的，不列入統計`)]);
  return ownPage(c);
}
/** POST /admin/stats/own/off { fp }：這一台不是我的，之後照算。 */
export async function dropOwn(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { fp } = await c.body<{ fp?: unknown }>();
  const list = (await all(c)).filter((r) => r.fp === fp);
  if (!list.length) return notFound("這台裝置");
  const { stmt, undo } = undoable(c, "stats.own", "這一台之後會算進統計", { list });
  await write(c.events, [st(c.events, "DELETE FROM own_devices WHERE fp = ?", list[0]!.fp)]);
  await write(c.db, [stmt, audit(c, "stats.own", "device", list[0]!.fp, `${fpText(list[0]!.fp)}不再算自己的`)]);
  c.mem.keep(KEPT, undefined, 0);
  return { undo };
}
export async function undoOwn(c: Ctx, d: { list: Row[] }): Promise<void> {
  await write(c.events, d.list.map((r) => st(c.events, "INSERT OR IGNORE INTO own_devices (fp, net, label, fixed, at) VALUES (?, ?, ?, ?, ?)", r.fp, r.net, r.label, r.fixed, r.at)));
  c.mem.keep(KEPT, undefined, 0);
}
