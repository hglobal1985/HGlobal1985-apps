/**
 * 中心自己的附件（杜杜龍 2026-12-28）：不用開課程，檔案或連結直接放在中心頁的「附件」。
 * 誰可以放、刪和照片、海報一樣；誰打得開看上傳時選的那一格（gate.ts 的 gateCenterFile）。不寄任何通知。
 */
import { CENTER_FILE_SCOPES, type CenterFile, type CenterFileScope, type SqlValue, gateCenterFile, httpsUrl, kindOfFile, kindOfUrl } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { inserts, row, rows, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { type UndoInfo, type Undos, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import type { Reach } from "../catalog/access.ts";
import { uploadedBy } from "../files/upload.ts";
import { dropFiles, keepFiles } from "../media/store.ts";
import { mustSave, type OpenedFile, openFile } from "../media/dl.ts";
import { countUp } from "../depot/count.ts";
import { canAddPhoto, canEditCenter } from "./may.ts";
import { centerUnit } from "./page.ts";

type Row = { id: string; unit_id: string; name: string; kind: "file" | "link"; type: string; file_key: string | null; hash: string | null; url: string | null; bytes: number; mime: string; scope: CenterFileScope; by_id: string; created_at: string };
const COLS = ["id", "unit_id", "name", "kind", "type", "file_key", "hash", "url", "bytes", "mime", "scope", "by_id", "created_at"] as const;
/** 一次最多放幾個、一個中心最多幾個。 */
const AT_ONCE = 20;
const MAX = 500;

const scopeOf = (v: unknown): CenterFileScope => (CENTER_FILE_SCOPES.includes(v as CenterFileScope) ? (v as CenterFileScope) : "hglobal");
const nameOf = (v: unknown): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) : "");
/** 能改中心頁的人都可以動；只能傳的人（小編）動得了自己放的。 */
const mayTouch = (r: Reach, unit: string, by: string, me: string): boolean => canEditCenter(r, unit) || (by === me && canAddPhoto(r, unit));

export async function centerFiles(c: Ctx, unit: string): Promise<CenterFile[]> {
  const [list, reach] = await Promise.all([rows<Row>(c.db, `SELECT ${COLS.join(", ")} FROM center_files WHERE unit_id = ? ORDER BY created_at DESC, id LIMIT ${MAX}`, unit), c.reach()]);
  const staff = canAddPhoto(reach, unit);
  const save = list.some((f) => f.file_key) ? (await c.gate()).download(null, staff) : null;
  return list.map((f) => {
    const gate = gateCenterFile(c.viewer, f.scope, staff);
    return {
      id: f.id, name: f.name, kind: f.kind, type: f.type, size: f.bytes, at: f.created_at, scope: f.scope, open: gate.open, why: gate.text,
      ...(f.kind === "file" && save && !save.open ? { save } : {}),
      ...(f.kind === "link" && gate.open ? { url: f.url! } : {}),
      ...(c.viewer && mayTouch(reach, unit, f.by_id, c.viewer.id) ? { mine: true } : {}),
    };
  });
}

/** { files:[{hash,name}], links:[{url,name}], scope }＝一次放好幾個。檔案要是自己剛傳的。 */
export async function addCenterFiles(c: Ctx): Promise<{ undo: UndoInfo; n: number }> {
  const [u, reach] = await Promise.all([centerUnit(c), c.reach()]);
  if (!canAddPhoto(reach, u.id)) return fail(403, "forbidden", "只有這個中心的人（會長、主編、音控、小編）和總部可以放附件");
  const b = await c.body<{ files?: unknown; links?: unknown; scope?: unknown }>();
  const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? v.filter((x): x is T => !!x && typeof x === "object").slice(0, AT_ONCE) : []);
  const files = list<{ hash?: unknown; name?: unknown }>(b.files);
  const links = list<{ url?: unknown; name?: unknown }>(b.links);
  const had = (await row<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM center_files WHERE unit_id = ?", u.id))?.n ?? 0;
  if (had + files.length + links.length > MAX) return fail(400, "too_many", `一個中心的附件最多 ${MAX} 個，請先刪掉幾個`);
  const mine = await uploadedBy(c, c.me.id, files.map((f) => String(f.hash ?? "")));
  const scope = scopeOf(b.scope);
  const out: SqlValue[][] = [];
  for (const f of files) {
    const hash = String(f.hash ?? "");
    const blob = mine.get(hash) ?? fail(400, "not_yours", "這個檔案沒有傳成功，請再選一次");
    const name = nameOf(f.name) || "檔案";
    const { kind } = kindOfFile(name, blob.type);
    if (kind === "audio" || kind === "video") return fail(400, "no_media", "影片和聲音請放在「重播」，不能當附件");
    out.push([newId("cf"), u.id, name, "file", kind, blob.key, hash, null, blob.bytes, blob.type, scope, c.me.id, c.now]);
  }
  for (const l of links) {
    const url = httpsUrl(l.url) ?? fail(400, "bad_url", "網址要是 https 開頭的公開網址");
    out.push([newId("cf"), u.id, nameOf(l.name) || url.hostname.replace(/^www\./, ""), "link", kindOfUrl(url), null, null, url.toString(), 0, "", scope, c.me.id, c.now]);
  }
  if (!out.length) return fail(400, "empty", "請選檔案或貼網址");
  const ids = out.map((x) => x[0] as string);
  const back = undoable(c, "centers.file.add", out.length > 1 ? `已放上 ${out.length} 個附件` : "附件已放上", { ids });
  await write(c.db, [
    ...inserts(c.db, "center_files", [...COLS], out),
    keepFiles(c, out.map((x) => x[5] as string | null)), // 同一份檔案之前刪過、還在回收桶的拿出來
    audit(c, "center.file.add", "center", u.id, ids.join(",")),
    bump(c.db, "centers"),
    back.stmt,
  ]);
  c.fresh = true;
  return { undo: back.undo, n: out.length };
}

async function touchable(c: Ctx): Promise<Row> {
  const [u, reach] = await Promise.all([centerUnit(c), c.reach()]);
  const f = await row<Row>(c.db, `SELECT ${COLS.join(", ")} FROM center_files WHERE id = ? AND unit_id = ?`, c.params.fid ?? "", u.id);
  if (!f) return notFound("這個附件");
  return mayTouch(reach, u.id, f.by_id, c.me.id) ? f : fail(403, "forbidden", "只能改自己放的附件");
}
/** { name, scope }＝改名稱、改誰可以打開。 */
export async function fixCenterFile(c: Ctx): Promise<{ undo: UndoInfo }> {
  const f = await touchable(c);
  const b = await c.body<{ name?: unknown; scope?: unknown }>();
  const name = b.name === undefined ? f.name : nameOf(b.name);
  if (!name) return fail(400, "no_name", "請填名稱");
  const scope = b.scope === undefined ? f.scope : scopeOf(b.scope);
  const back = undoable(c, "centers.file.fix", "已儲存", { id: f.id, name: f.name, scope: f.scope });
  await write(c.db, [st(c.db, "UPDATE center_files SET name = ?, scope = ? WHERE id = ?", name, scope, f.id), audit(c, "center.file.fix", "center", f.unit_id, f.id), bump(c.db, "centers"), back.stmt]);
  c.fresh = true;
  return { undo: back.undo };
}
export async function removeCenterFile(c: Ctx): Promise<{ undo: UndoInfo }> {
  const f = await touchable(c);
  const back = undoable(c, "centers.file.remove", "已刪除", { list: [COLS.map((k) => f[k])] });
  await write(c.db, [st(c.db, "DELETE FROM center_files WHERE id = ?", f.id), audit(c, "center.file.remove", "center", f.unit_id, f.id), bump(c.db, "centers"), back.stmt]);
  c.fresh = true;
  // 別的地方還在用同一份就不動；沒人用的進回收桶 30 天。
  if (f.file_key) c.after(dropFiles(c, [f.file_key], "deleted", c.me.id), "收舊附件");
  return { undo: back.undo };
}
/** 打開或下載一個附件：{ play: true }＝在畫面裡看；不給＝下載。 */
export async function openCenterFile(c: Ctx): Promise<OpenedFile> {
  const [u, reach] = await Promise.all([centerUnit(c), c.reach()]);
  const f = await row<Row>(c.db, `SELECT ${COLS.join(", ")} FROM center_files WHERE id = ? AND unit_id = ?`, c.params.fid ?? "", u.id);
  if (!f?.file_key) return notFound("這個檔案");
  const gate = gateCenterFile(c.viewer, f.scope, canAddPhoto(reach, u.id));
  if (!gate.open) return fail(gate.why === "login" ? 401 : 403, "locked", gate.text || "你目前沒有打開這個檔案的權限");
  const { play } = await c.body<{ play?: boolean }>();
  if (play !== true) mustSave((await c.gate()).download(null, canAddPhoto(reach, u.id)));
  if (play === true) c.after(countUp(c.db, f.id, "views"), "看過次數");
  return openFile(c, { id: f.id, key: f.file_key, name: f.name, size: f.bytes, type: f.mime }, play === true);
}

export const centerFileUndos: Undos = {
  "centers.file.add": async (c, d: { ids: string[] }) => {
    const had = await rows<{ file_key: string | null }>(c.db, "SELECT file_key FROM center_files WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(d.ids));
    await write(c.db, [st(c.db, "DELETE FROM center_files WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(d.ids)), bump(c.db, "centers")]);
    const keys = had.map((x) => x.file_key).filter((k): k is string => !!k);
    if (keys.length) c.after(dropFiles(c, keys, "deleted", c.me.id), "收舊附件");
  },
  "centers.file.fix": async (c, d: { id: string; name: string; scope: string }) => {
    await write(c.db, [st(c.db, "UPDATE center_files SET name = ?, scope = ? WHERE id = ?", d.name, d.scope, d.id), bump(c.db, "centers")]);
  },
  "centers.file.remove": async (c, d: { list: (string | number | null)[][] }) => {
    await write(c.db, [...inserts(c.db, "center_files", [...COLS], d.list, "OR IGNORE"), keepFiles(c, d.list.map((x) => x[5] as string | null)), bump(c.db, "centers")]);
  },
};
