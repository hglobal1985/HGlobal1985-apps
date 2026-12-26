/** 寫食譜：先有一筆草稿（照片才有地方放），按「送出」才給別人看；總部的人直接上線，會員的等審核。 */
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { type Job, queued } from "../../kernel/jobs.ts";
import { notify, unnotify } from "../../kernel/notify.ts";
import { hqMembers } from "../../kernel/org.ts";
import type { TodoSource } from "../../kernel/sources.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { RECIPE_PHOTOS_MAX, type RecipePhoto, cleanRecipeBody, cleanRecipeTitle, clip, videoLink } from "../../shared.ts";
import { newPhoto, orderPhotos, photoById, photoOf, photosOf, putBackPhotos, wholePhotos } from "../albums/photos.ts";
import { gjExpand } from "../media/ganjing.ts";
import { dropImages } from "../media/store.ts";
import { type RecipeRow, canEdit, canManage, putRecipe, recipesOn } from "./data.ts";

/** 晚幾秒才通知：馬上按復原的，就不會有人收到。 */
const TELL_AFTER = 8;
const WAIT = (id: string): string => `recipe:${id}:wait`;
const DONE = (id: string): string => `recipe:${id}`;

async function mine(c: Ctx): Promise<RecipeRow> {
  const [r] = await rows<RecipeRow>(c.db, "SELECT * FROM recipes WHERE id = ?", c.params.id!);
  if (!r || (!canEdit(c, r) && r.state !== "on")) return notFound("這道食譜");
  return canEdit(c, r) ? r : fail(403, "forbidden", "只有寫的人和總部可以改這道食譜");
}
const boss = (c: Ctx): void => void (canManage(c) || fail(403, "forbidden", "只有總部可以審核、整理食譜"));

/** 作法裡的乾淨世界短網址，存檔前先換成正式網址（之後就不用再問對方）。一次最多問 10 個，其他的照原樣留著。 */
async function longLinks(body: string): Promise<string> {
  let left = 10;
  const lines = await Promise.all(
    body.split("\n").map(async (line) => {
      const link = /^\S+\.\S+$/.test(line.trim()) ? videoLink(line) : null;
      return link?.type === "gj-short" && left-- > 0 ? ((await gjExpand(link.ref).catch(() => null)) ?? line) : line;
    }),
  );
  return lines.join("\n");
}

/** POST /recipes：開一筆草稿。上次開了沒寫的直接拿來用，不會越積越多。 */
export async function startRecipe(c: Ctx): Promise<{ id: string }> {
  const [old] = await rows<{ id: string }>(c.db, "SELECT id FROM recipes r WHERE by_id = ? AND state = 'draft' AND title = '' AND body = '' AND NOT EXISTS (SELECT 1 FROM photos p WHERE p.kind = 'recipe' AND p.target_id = r.id)", c.me.id);
  if (old) return old;
  const id = newId("rcp");
  await write(c.db, [st(c.db, "INSERT INTO recipes (id, title, by_id, created_at, updated_at) VALUES (?, '', ?, ?, ?)", id, c.me.id, c.now, c.now)]);
  return { id };
}

/** PUT /recipes/:id { title?, kind?, body?, send? }：送來哪幾項就改哪幾項；send＝給別人看。 */
export async function saveRecipe(c: Ctx): Promise<{ state: RecipeRow["state"]; undo: UndoInfo }> {
  const [r, b] = await Promise.all([mine(c), c.body<{ title?: unknown; kind?: unknown; body?: unknown; send?: unknown }>()]);
  const next: RecipeRow = { ...r, updated_at: c.now };
  if (b.title !== undefined) next.title = cleanRecipeTitle(b.title);
  if (typeof b.kind === "string") next.kind_id = b.kind.slice(0, 64);
  if (b.body !== undefined) next.body = await longLinks(cleanRecipeBody(b.body));
  const send = b.send === true && r.state === "draft";
  if ((send || r.state !== "draft") && !next.title) return fail(400, "need_title", "請寫食譜的名稱");
  if (send && !next.body && !(await photosOf(c, "recipe", [r.id])).length) return fail(400, "need_body", "請寫作法，或放一張照片");
  if (send) Object.assign(next, { state: canManage(c) ? "on" : "wait", why: "", told: "draft" });
  const back = undoable(c, "recipes.set", !send ? "已儲存" : next.state === "on" ? "食譜上線了" : "已送出，等總部審核", r);
  const job = send ? queued(c, { kind: "recipes.tell", key: `recipes.tell:${r.id}`, payload: { id: r.id }, delay: TELL_AFTER }) : null;
  await write(c.db, [
    putRecipe(c, next),
    // 第一次送出時領號碼，之後永遠不變（短網址用）。
    ...(send && !r.no ? [st(c.db, "UPDATE recipes SET no = (SELECT COALESCE(MAX(no), 0) + 1 FROM recipes) WHERE id = ? AND no IS NULL", r.id)] : []),
    audit(c, send ? "recipe.send" : "recipe.edit", "recipe", r.id, next.title),
    back.stmt,
    ...(job ? [job.stmt] : []),
  ]);
  if (job) c.after(job.wake(), "通知食譜投稿");
  return { state: next.state, undo: back.undo };
}

/** POST /recipes/:id/review { ok, why? } */
export async function reviewRecipe(c: Ctx): Promise<{ undo: UndoInfo }> {
  boss(c);
  const b = await c.body<{ ok?: unknown; why?: unknown }>();
  const why = b.ok === true ? "" : clip(String(b.why ?? "").trim(), 200);
  if (b.ok !== true && !why) return fail(400, "need_why", "退回要寫原因，他會看到");
  const r = await mine(c);
  if (r.state !== "wait") return fail(409, "done", "這道食譜已經處理過了");
  const back = undoable(c, "recipes.set", b.ok === true ? "食譜上線了" : "已退回", r);
  const job = queued(c, { kind: "recipes.tell", key: `recipes.tell:${r.id}`, payload: { id: r.id }, delay: TELL_AFTER });
  await write(c.db, [putRecipe(c, { ...r, state: b.ok === true ? "on" : "draft", why, updated_at: c.now }), unnotify(c, WAIT(r.id)), audit(c, b.ok === true ? "recipe.ok" : "recipe.back", "recipe", r.id, why ? `${r.title}：${why}` : r.title), back.stmt, job.stmt]);
  c.after(job.wake(), "通知投稿的人");
  return { undo: back.undo };
}
/** 告訴該知道的人：有新的投稿（總部）、上線了或退回了（寫的人）。told 記著已經說到哪裡，重做也只說一次。 */
export async function tellRecipe(j: Job, d: { id: string }): Promise<void> {
  const [r] = await rows<RecipeRow>(j.db, "SELECT * FROM recipes WHERE id = ? AND told <> state || why", d.id);
  if (!r) return;
  const [card] = await recipesOn(j, [r.id]);
  if (r.state === "wait") await notify(j, { type: "task", to: await hqMembers(j), group: WAIT(r.id), title: "有新的食譜待審核", body: `「${r.title}」${(await j.roster.card(r.by_id).catch(() => null))?.name ?? ""}`, link: `/recipes/${r.id}` });
  else if (r.state === "on" && r.told === "wait") await notify(j, { type: "recipe", to: r.by_id, group: DONE(r.id), title: "你的食譜上線了", body: `「${r.title}」`, link: card?.path ?? `/recipes/${r.id}` });
  else if (r.state === "draft" && r.why) await notify(j, { type: "recipe", to: r.by_id, group: DONE(r.id), title: "你的食譜要再改一下", body: `「${r.title}」\n原因：${r.why}`, link: `/recipes/${r.id}` });
  await write(j.db, [st(j.db, "UPDATE recipes SET told = state || why WHERE id = ? AND state = ?", r.id, r.state)]);
}

/** PUT /recipes/:id/author { member }：換成另一位會員的名字。 */
export async function setAuthor(c: Ctx): Promise<{ undo: UndoInfo }> {
  boss(c);
  const [r, b] = await Promise.all([mine(c), c.body<{ member?: unknown }>()]);
  const who = typeof b.member === "string" ? await c.roster.card(b.member) : null;
  if (!who) return fail(400, "no_member", "找不到這位會員");
  const back = undoable(c, "recipes.set", `上傳者改成${who.name}`, r);
  await write(c.db, [putRecipe(c, { ...r, by_id: who.id }), audit(c, "recipe.author", "recipe", r.id, `${r.title}：${who.name}`), back.stmt]);
  return { undo: back.undo };
}

type Whole = { recipe: Record<string, string | number | null>; photos: Record<string, string | number | null>[] };
/** DELETE /recipes/:id */
export async function removeRecipe(c: Ctx): Promise<{ undo: UndoInfo }> {
  const r = await mine(c);
  const photos = await wholePhotos(c, (await photosOf(c, "recipe", [r.id])).map((p) => p.id));
  const back = undoable(c, "recipes.remove", "已刪除食譜", { recipe: r, photos } satisfies Whole);
  await write(c.db, [st(c.db, "DELETE FROM photos WHERE kind = 'recipe' AND target_id = ?", r.id), st(c.db, "DELETE FROM recipes WHERE id = ?", r.id), unnotify(c, WAIT(r.id)), audit(c, "recipe.remove", "recipe", r.id, r.title), back.stmt]);
  c.after(dropImages(c, photos.map((p) => String(p.file_key)), "deleted", c.me.id), "收食譜照片");
  return { undo: back.undo };
}

/** POST /recipes/:id/photos?info=：內容就是照片本身。 */
export async function addRecipePhoto(c: Ctx): Promise<{ photo: RecipePhoto; undo: UndoInfo }> {
  const r = await mine(c);
  if ((await photosOf(c, "recipe", [r.id])).length >= RECIPE_PHOTOS_MAX) return fail(409, "photos_full", `一道食譜最多 ${RECIPE_PHOTOS_MAX} 張照片`);
  const p = await newPhoto(c, c.me.id, await c.bytes(25), { kind: "recipe", target: r.id, use: "photo", info: c.q("info") });
  const back = undoable(c, "recipes.photo", "已加照片", { drop: p.id, put: null });
  await write(c.db, [...p.stmts, back.stmt]);
  return { photo: { id: p.id, pic: photoOf((await photoById(c, p.id))!).pic }, undo: back.undo };
}
/** PUT /recipes/:id/photos/order { ids }：第一張就是封面。 */
export async function orderRecipePhotos(c: Ctx) {
  const r = await mine(c);
  const ids = (await c.body<{ ids?: unknown }>()).ids;
  await write(c.db, orderPhotos(c, "recipe", r.id, "photo", (Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === "string")));
  return { ok: true };
}
/** DELETE /recipes/:id/photos/:pid */
export async function removeRecipePhoto(c: Ctx): Promise<{ undo: UndoInfo }> {
  const r = await mine(c);
  const [p] = (await wholePhotos(c, [c.params.pid!])).filter((x) => x.kind === "recipe" && x.target_id === r.id);
  if (!p) return notFound("這張照片");
  const back = undoable(c, "recipes.photo", "已刪除照片", { drop: null, put: p });
  await write(c.db, [st(c.db, "DELETE FROM photos WHERE id = ?", String(p.id)), back.stmt]);
  c.after(dropImages(c, [String(p.file_key)], "deleted", c.me.id), "收舊照片");
  return { undo: back.undo };
}

export const undos = {
  "recipes.set": async (c: Ctx, r: RecipeRow) => void (await write(c.db, [putRecipe(c, r), ...(r.state === "wait" ? [] : [unnotify(c, WAIT(r.id))]), unnotify(c, DONE(r.id))])),
  "recipes.remove": async (c: Ctx, d: Whole) =>
    void (await write(c.db, [st(c.db, `INSERT OR IGNORE INTO recipes (${Object.keys(d.recipe).join(", ")}) VALUES (${Object.keys(d.recipe).map(() => "?").join(", ")})`, ...Object.values(d.recipe)), ...putBackPhotos(c, d.photos)])),
  "recipes.photo": async (c: Ctx, d: { drop: string | null; put: Record<string, string | number | null> | null }) => {
    const old = d.drop ? await wholePhotos(c, [d.drop]) : [];
    await write(c.db, d.put ? putBackPhotos(c, [d.put]) : [st(c.db, "DELETE FROM photos WHERE id = ?", d.drop ?? "")]);
    if (old.length) c.after(dropImages(c, old.map((p) => String(p.file_key)), "deleted", c.me.id), "收舊照片");
  },
};

/** 開了沒寫、超過兩天的草稿：每天清幾筆。寫到一半的不清。 */
export async function dropDrafts(b: Job): Promise<void> {
  await write(b.db, [st(b.db, "DELETE FROM recipes WHERE id IN (SELECT id FROM recipes r WHERE state = 'draft' AND title = '' AND body = '' AND created_at < ? AND NOT EXISTS (SELECT 1 FROM photos p WHERE p.kind = 'recipe' AND p.target_id = r.id) LIMIT 50)", new Date(b.ms - 2 * 86_400_000).toISOString())]);
}

/** 待辦「食譜待審核」。 */
export const recipeTodos: TodoSource = {
  kind: "recipe",
  label: "食譜待審核",
  unit: "道",
  icon: "ph-cooking-pot-fill",
  tint: "teal",
  mine: async (c) => {
    if (!canManage(c)) return { n: 0, items: [] };
    const list = await rows<RecipeRow>(c.db, "SELECT * FROM recipes WHERE state = 'wait' ORDER BY updated_at LIMIT 50");
    const cards = await c.roster.cards(list.map((r) => r.by_id));
    return {
      n: list.length,
      items: list.map((r) => {
        const who = cards.get(r.by_id);
        return {
          id: `recipe:${r.id}`, kind: "recipe", title: r.title, lines: [[who?.name, who?.center?.name].filter(Boolean).join("・")].filter(Boolean), at: r.updated_at, link: `/recipes/${r.id}`,
          buttons: [
            { label: "上線", path: `/recipes/${r.id}/review`, body: { ok: true }, tone: "main" as const },
            { label: "退回", path: `/recipes/${r.id}/review`, body: { ok: false }, tone: "no" as const, ask: { field: "why", hint: "哪裡要再改？他會看到這段話" } },
          ],
        };
      }),
    };
  },
  waiting: async (b) => {
    const [list, to] = await Promise.all([rows<{ id: string; at: string }>(b.db, "SELECT id, updated_at AS at FROM recipes WHERE state = 'wait'"), hqMembers(b)]);
    return list.map((r) => ({ id: `recipe:${r.id}`, at: r.at, to }));
  },
};
