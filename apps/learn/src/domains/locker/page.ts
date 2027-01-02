/** 看：一位會員的整櫃、我的雲端現在的狀態、一個檔案的頁面、還在存的大檔、「自訂」條件的內容。 */
import { IdError, RosterDown } from "../../../../../packages/member-kit/src/types.ts";
import {
  DEPOT, type FileOrigin, LOCKER_TERMS, type LockerFilePage, type LockerMine, type LockerOptions, type LockerRule, type LockerView, type LockerWait, type LockerWho, MEMBER_CODE, type PlaySource, type RuleView, type DownloadGate, bonusRows, emptyRule, isSuper,
  ruleText,
} from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, parse, row, st } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { ranksOf, unitsList } from "../../kernel/org.ts";
import { reachOf } from "../catalog/access.ts";
import { bookOf, centersList, nameOf } from "../centers/data.ts";
import { canEditCenter } from "../centers/may.ts";
import { peer1, peerOf, peersOf } from "../chat/people.ts";
import { movedFile } from "../depot/at.ts";
import { isNas, nasUp } from "../media/nas.ts";
import { mine as myLine } from "../line/bind.ts";
import { fileHasCues } from "../speech/cues.ts";
import { mayRead } from "../speech/readers.ts";
import { type Owner, defaultOf, ownRow, ownerOf } from "./quota.ts";
import { rawUrl } from "./raw.ts";
import { FILES, type FileRow, type FolderRow, chatOnly, filesOf, pathTo, refOf, toFile, toFolder } from "./rows.ts";
import { isSph, linkOf } from "./save.ts";
import { eyesOf, mayEdit, mustSee, ruleOf } from "./see.ts";

/** 一次最多給幾個檔案：再多的，打開資料夾時另外問。 */
const MANY = 3000;
/** 會員中心沒回答：null（不可以當成「不能用」）。別的錯誤照樣丟出去。 */
export const orDown = (e: unknown): null => {
  if (e instanceof RosterDown || e instanceof IdError) return null;
  throw e;
};
/** 網址上寫的可以是會員編號（TW1234567，夫妻共用的有 -1、-2）。 */
export async function memberIn(c: Ctx, raw: string): Promise<string> {
  if (!MEMBER_CODE.test(raw)) return raw;
  return (await c.roster.byCode(raw)).members[0] ?? notFound("這位會員");
}

/** 一位會員的雲端檔案：看得到的一次給完，換資料夾、排序在畫面裡做，不用再問伺服器。 */
export async function viewOf(c: Ctx, id: string, folder = "", known?: Owner | null): Promise<LockerView> {
  const mine = c.viewer?.id === id;
  const edit = mayEdit(c.viewer, id);
  const [[files, all], owner, set, who] = await Promise.all([
    many<[FileRow, FolderRow]>(
      c.db,
      st(c.db, `${FILES} WHERE f.owner_id = ?1 AND f.deleted_at IS NULL${folder ? " AND f.folder_id = ?2" : ""} ORDER BY f.created_at DESC, f.id LIMIT ${MANY + 1}`, id, ...(folder ? [folder] : [])),
      st(c.db, "SELECT id, owner_id, parent_id, name, slug, level, rule_json, created_at FROM locker_folders WHERE owner_id = ? ORDER BY name", id),
    ),
    known === undefined && edit ? ownerOf(c, id).catch(orDown) : (known ?? null),
    c.settings("locker"),
    mine ? peerOf(c.viewer!) : peer1(c, id),
  ]);
  if (who.gone) return fail(410, "gone", "這位會員已經刪除帳號");
  const more = files.length > MANY;
  if (more) files.length = MANY;
  const eyes = await eyesOf(c, [...files, ...all]);
  // 上一層看不到、裡面看得到的：放到最上層，不然永遠走不進去。
  const has = new Set(all.filter((f) => eyes.can(f)).map((f) => f.id));
  const up = (x: string): string => (has.has(x) ? x : "");
  const folders = all.filter((f) => has.has(f.id)).map((f) => ({ ...f, parent_id: up(f.parent_id) }));
  const seen = files.filter((x) => eyes.can(x) && ((mine && !c.viewing) || !chatOnly(x)));
  const above = new Map(folders.map((f) => [f.id, pathTo(folders, f.id).map((x) => x.id)]));
  const n = new Map<string, number>();
  for (const x of seen) for (const f of above.get(x.folder_id) ?? []) n.set(f, (n.get(f) ?? 0) + 1);
  const [line, upload] = [defaultOf(owner?.own ?? null, "line"), defaultOf(owner?.own ?? null, "upload")];
  return {
    locker: {
      who, edit, mine, menu: set.menu, bytes: edit ? files.reduce((s, x) => s + x.bytes, 0) : 0,
      ...(edit ? { quota: owner?.quota ?? { from: "unknown" as const, gb: null }, defaults: { ...(line ? { line } : {}), ...(upload ? { upload } : {}) } } : {}),
      ...(owner?.card.founder ? { fixed: "platinum" as const } : {}),
    },
    // 裡面沒有一個他看得到的資料夾不列出來；可以整理的人才看得到空的。
    folders: folders.filter((f) => edit || n.has(f.id)).map((f) => toFolder(f, n.get(f.id))),
    files: await Promise.all(seen.map(async (x) => {
      const f = await toFile(c.env, x, edit);
      return f.folder && !has.has(f.folder) ? { ...f, folder: "" } : f;
    })),
    ...(more ? { more: true as const } : {}), ...(eyes.unsure ? { unsure: true as const } : {}),
  };
}
/** GET /locker/of/:member?folder= */
export async function lockerPage(c: Ctx): Promise<LockerView> {
  const v = await viewOf(c, await memberIn(c, c.params["member"]!), c.q("folder") ?? "");
  // 看不到半個檔案、名冊也沒有這個人：多半是網址打錯了。
  if (!v.files.length && !v.locker.mine && !v.unsure && !(await c.roster.card(v.locker.who.id).catch(() => v.locker.who))) return notFound("這位會員的雲端檔案");
  return v;
}
/** GET /locker/me：能不能用、綁了 LINE 沒、我的全部檔案，一次給完。 */
export async function myLocker(c: Ctx): Promise<LockerMine> {
  const me = c.me.id;
  const [o, own, line] = await Promise.all([ownerOf(c, me).catch(orDown), ownRow(c, me), myLine(c)]);
  const view = await viewOf(c, me, "", o);
  return {
    can: !o ? "unknown" : o.can ? "ok" : "no", minRank: o?.minRank ?? "", line, codeOk: own?.code_ok === 1, termsOk: (own?.terms ?? 0) >= LOCKER_TERMS, scope: own?.scope === "all" ? "all" : "mine",
    // 還不能用、也沒有以前存的東西：不給空的一櫃，畫面直接說明怎麼取得。
    view: o && !o.can && !view.files.length ? null : view,
  };
}

const MEDIA = ["image", "video", "audio"];
/** GET /locker/files/:id：檔案頁。 */
export async function filePage(c: Ctx): Promise<LockerFilePage> {
  const id = c.params["id"]!;
  const me = c.viewer?.id ?? "";
  const [[r], [n], [liked], [more], [folder]] = await many<[FileRow, { likes: number; guest_likes: number; comments: number; views: number }, { x: 1 }, { origin_json: string | null; tags_json: string | null; text: string | null }, FolderRow]>(
    c.db,
    st(c.db, `${FILES} WHERE f.id = ? AND f.deleted_at IS NULL`, id),
    st(c.db, "SELECT likes, guest_likes, comments, views FROM counts WHERE kind = 'file' AND target_id = ?", id),
    st(c.db, "SELECT 1 AS x FROM likes WHERE kind = 'file' AND target_id = ? AND member_id = ?", id, me),
    st(c.db, "SELECT f.origin_json, f.tags_json, t.text FROM locker_files f LEFT JOIN image_texts t ON t.image = f.file_key WHERE f.id = ?", id),
    st(c.db, "SELECT id, owner_id, parent_id, name, slug, level, rule_json, created_at FROM locker_folders WHERE id = (SELECT folder_id FROM locker_files WHERE id = ?)", id),
  );
  if (!r) {
    // 以前檔案庫的檔案現在都在課程裡：帶他去那一筆教材。
    const to = await movedFile(c, id);
    return to ? fail(404, "moved", "這個檔案現在放在課程裡", { to }) : notFound("這個檔案");
  }
  await mustSee(c, r, true);
  const edit = mayEdit(c.viewer, r.owner_id);
  const own = !!me && (r.owner_id === me || r.by_id === me);
  const [file, who, eyes, url, down, play, words, captions, nas] = await Promise.all([
    toFile(c.env, r, edit), peer1(c, r.owner_id), folder ? eyesOf(c, [folder]) : null, rawUrl(c.env, r.file_key, { name: r.name }), rawUrl(c.env, r.file_key, { name: r.name, download: true }), playOf(c, r), mayRead(c, r.owner_id), fileHasCues(c, r), isNas(r.file_key) ? nasUp(c, true) : null,
  ]);
  const origin = parse<FileOrigin | null>(more?.origin_json, null);
  // 課程檔案下載的檔案：能不能下載照「誰可以下載」（自己設的 → NAS 影片的預設 → 全站預設）。
  const gate = r.owner_id === DEPOT && r.file_key ? await depotSave(c, r, edit) : null;
  const link = r.file_key ? null : linkOf(r.url);
  return {
    file, who, folder: folder && eyes?.can(folder) ? folder.name : "", edit, mine: r.owner_id === me, words, url, play, captions, mime: r.mime,
    // 照片、影片、聲音只有上傳的人可以下載；文件、課程檔案下載的檔案看得到就能下載。
    download: gate ? (gate.open ? down : null) : own || !MEDIA.includes(r.kind) ? down : null,
    ...(gate && !gate.open ? { save: gate } : {}), ...(isNas(r.file_key) && c.viewer && isSuper(c.viewer) ? { fromNas: true as const } : {}),
    ...(nas === null ? {} : { nas: nas ? "on" as const : "rest" as const }),
    ...(r.embed_url ? { embed: r.embed_url } : {}), ...(edit && r.grab_note ? { grabNote: r.grab_note } : {}), ...(edit && link && isSph(link) && r.grab !== "doing" && c.env.CATCHER_API_KEY ? { regrab: true as const } : {}),
    views: n?.views ?? 0, likes: (n?.likes ?? 0) + (n?.guest_likes ?? 0), liked: !!liked, comments: n?.comments ?? 0,
    ...(words && more?.text ? { text: more.text } : {}), ...(origin?.caption ? { caption: origin.caption } : {}), tags: parse<string[]>(more?.tags_json, []), hash: r.hash,
  };
}
async function depotSave(c: Ctx, r: FileRow, edit: boolean): Promise<DownloadGate> {
  const who = r.save_who || (isNas(r.file_key) ? (await c.settings("nas")).saveWho : "");
  return (await c.gate()).download(null, edit, who ? { save: who } : undefined);
}
/** 全站的播放器要用的來源。 */
async function playOf(b: Base, r: FileRow): Promise<PlaySource | null> {
  if (r.file_key && (r.kind === "video" || r.kind === "audio")) return { type: "file", url: (await rawUrl(b.env, r.file_key))!, sound: r.kind === "audio" };
  const ref = refOf(r);
  if (!ref) return null;
  if (r.kind === "youtube") return { type: "yt", id: ref };
  const m = await row<{ hls: string | null }>(b.db, "SELECT hls FROM media WHERE id = ?", `gj:${ref}`);
  return m?.hls ? { type: "hls", url: m.hls, zero: 0 } : null;
}

/** GET /locker/wait/:id：LINE 傳來的大檔存好了沒。原因只給傳的人看。 */
export async function waitPage(c: Ctx): Promise<LockerWait> {
  const id = c.params["id"]!.replace(/^L/, "");
  if (!/^\d{5,30}$/.test(id)) return { state: "missing" };
  const [[f], [x]] = await many<[{ id: string }, { state: string; note: string; files_json: string | null; member: string | null }]>(
    c.db,
    st(c.db, "SELECT id FROM locker_files WHERE src_ref = ? AND deleted_at IS NULL LIMIT 1", id),
    st(c.db, "SELECT i.state, i.note, i.files_json, b.member_id AS member FROM line_inbox i LEFT JOIN line_binds b ON b.line_id = i.line_id WHERE i.message_id = ?", id),
  );
  const file = f?.id ?? parse<string[]>(x?.files_json, [])[0];
  const note = x?.note && x.member === c.viewer?.id ? { note: x.note } : {};
  if (f || x?.state === "done") return file ? { state: "done", file } : { state: "missing" };
  if (x?.state === "same") return { state: "same", ...(file ? { file } : {}), ...note };
  if (x?.state === "fail" || x?.state === "skip") return { state: "fail", ...note };
  return x ? { state: "saving" } : { state: "missing" };
}

/** 條件寫成看得懂的樣子：獎銜、中心、會員的名字。 */
export async function readRule(b: Base, level: RuleView["level"], rule: LockerRule): Promise<RuleView> {
  const [steps, units, people] = await Promise.all([rule.rank ? ranksOf(b) : [], rule.units?.length ? unitsList(b) : [], rule.people?.length ? peersOf(b, rule.people) : null]);
  const rank = steps.find((s) => s.code === rule.rank)?.name ?? null;
  const named = (rule.units ?? []).map((id) => ({ id, name: units.find((u) => u.id === id)?.name ?? "（已移除的中心）" }));
  return { level, rule, rank, units: named, people: (rule.people ?? []).map((id) => people!.get(id)!), text: emptyRule(rule) ? ruleText(rule) : ruleText(rule, { ...(rank ? { rank } : {}), units: named.map((u) => u.name) }) };
}
/** GET /locker/rule?file=|folder=|new=line|upload：條件的內容只給可以整理的人看。 */
export async function rulePage(c: Ctx): Promise<RuleView> {
  const use = c.q("new");
  if (use === "line" || use === "upload") {
    const d = defaultOf(await ownRow(c, c.me.id), use);
    return readRule(c, d?.level ?? "public", d?.rule ?? {});
  }
  const x = (c.q("folder") ? await row<FolderRow>(c.db, "SELECT owner_id, level, rule_json FROM locker_folders WHERE id = ?", c.q("folder")!) : (await filesOf(c, [c.q("file") ?? ""]))[0]) ?? notFound("這個檔案");
  if (!mayEdit(c.viewer, x.owner_id)) return fail(403, "forbidden", "只有主人可以看設定的內容");
  return readRule(c, x.level, ruleOf(x));
}
/** GET /locker/options：各獎銜的容量、可以選的獎銜和中心、我管得到的中心。 */
export async function options(c: Ctx): Promise<LockerOptions> {
  const [set, steps, units, book, cat] = await Promise.all([c.settings("locker"), ranksOf(c), centersList(c), bookOf(c), c.catalog()]);
  const reach = reachOf(cat, c.viewer, c.now);
  const named = units.map((u) => ({ id: u.id, name: nameOf(book, u) }));
  const high = [...steps].filter((s) => s.level > 0).sort((a, z) => z.level - a.level);
  return {
    tiers: high.flatMap((s) => set.tiers.filter((t) => t.rank === s.code).map((t) => ({ name: s.name, gb: t.gb }))),
    bonus: bonusRows(set.bonus),
    ranks: high.map((s) => ({ code: s.code, name: s.name })),
    units: named,
    desks: named.filter((u) => canEditCenter(reach, u.id)),
  };
}
/** GET /locker/people?q=：「自訂」要指定哪幾位會員。可以用雲端檔案的人才能找。 */
export async function findPeople(c: Ctx): Promise<{ items: LockerWho[] }> {
  const text = (c.q("q") ?? "").trim().slice(0, 40);
  if (!text) return { items: [] };
  if (!isSuper(c.me) && !(await ownerOf(c, c.me.id)).can) return fail(403, "no_rank", "可以使用雲端檔案的會員才能指定對象");
  return { items: (await c.roster.people({ text, limit: 20 })).filter((x) => x.id !== c.me.id && x.registered).map(peerOf) };
}
