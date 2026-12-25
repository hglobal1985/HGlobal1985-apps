/**
 * 上線的版本：程式自己登記「現在是哪一版」；新版壞了自己換回上一版，並通知一次。
 * 換版本要用雲端的權杖 CF_DEPLOY_TOKEN：沒有設定就只通知，不會假裝換好了。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import type { Env } from "../../kernel/env.ts";
import { audit, auditBy } from "../../kernel/audit.ts";
import { fail, notFound } from "../../kernel/http.ts";
import type { Job } from "../../kernel/jobs.ts";
import { net } from "../../kernel/net.ts";
import { notify } from "../../kernel/notify.ts";
import { holders } from "../../kernel/org.ts";
import { previewNow, said } from "../../kernel/preview.ts";
import { undoable } from "../../kernel/undo.ts";
import { iso, type Release, type VersionsPage } from "../../shared.ts";
import { dbWorks, selfTest } from "./apps.ts";

const LINK = "/admin/versions";
/** 上線後盯多久；這段時間新冒出來的錯誤超過幾次就算壞了。 */
const WATCH_MS = 90 * 60_000;
const TOO_MANY = 40;
type Row = { id: string; sha: string; note: string; at: string; live: number; prev_id: string; bad: string };
const canMove = (env: Env): boolean => !!env.CF_DEPLOY_TOKEN && !!env.CF_ACCOUNT_ID;

/** 請 Cloudflare 把全部的人換到這一版（預覽版照樣留在 0%）。 */
async function moveTo(env: Env, id: string, why: string): Promise<void> {
  if (!canMove(env)) return fail(409, "no_token", "還沒有設定換版本用的權杖，這裡不能直接換。請跟 Claude 說「換回上一版」。");
  const pre = await previewNow(env);
  const versions = [{ version_id: id, percentage: 100 }, ...(pre && pre.id !== id ? [{ version_id: pre.id, percentage: 0 }] : [])];
  const post = (list: typeof versions) =>
    net.fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/workers/scripts/learn/deployments`, {
      method: "POST", headers: { authorization: `Bearer ${env.CF_DEPLOY_TOKEN}`, "content-type": "application/json" },
      body: JSON.stringify({ strategy: "percentage", versions: list, annotations: { "workers/message": why.slice(0, 100) } }), signal: AbortSignal.timeout(15_000),
    });
  let res = await post(versions);
  // 預覽版太舊、已經不能放進來時，不要擋住換版本。
  if (!res.ok && versions.length > 1) res = await post(versions.slice(0, 1));
  if (!res.ok) {
    const j = (await res.json().catch(() => null)) as { errors?: { message?: string }[] } | null;
    throw new Error(`雲端不讓我換版本（${res.status}）：${j?.errors?.[0]?.message ?? "沒有說原因"}`);
  }
}
const setLive = (b: Base, id: string) => st(b.db, "UPDATE releases SET live = (id = ?)", id);

/** 每分鐘：登記現在是哪一版；剛上線的 90 分鐘內盯著，壞了就換回去。 */
export async function watchRelease(j: Job): Promise<{ note: string }> {
  const me = j.env.VERSION;
  // 停機那一版本來就打不開，不可以當成壞了自己換回去。
  if (!me?.id || j.env.PREVIEW === "1" || j.env.CLOSED === "1") return { note: "這裡不用看" };
  const mine = await row<Row>(j.db, "SELECT * FROM releases WHERE id = ?", me.id);
  if (!mine) {
    await write(j.db, [
      st(j.db, "INSERT OR IGNORE INTO releases (id, sha, note, at, live, prev_id) VALUES (?1, ?2, ?3, ?4, 0, COALESCE((SELECT id FROM releases WHERE live = 1), ''))", me.id, j.env.GIT_SHA ?? "", said(j.env.RELEASE_NOTE), iso()),
      setLive(j, me.id),
      st(j.db, "DELETE FROM releases WHERE id IN (SELECT id FROM releases ORDER BY at DESC LIMIT -1 OFFSET 30)"),
    ]);
    return { note: `新的一版上線了（${(j.env.GIT_SHA ?? "").slice(0, 7)}）` };
  }
  if (!mine.live) await write(j.db, [setLive(j, me.id)]);
  if (mine.bad || !mine.prev_id || Date.now() - Date.parse(mine.at) > WATCH_MS) return { note: "正常" };
  const why = await brokenBy(j, mine);
  return why ? { note: await goBack(j, mine, why) } : { note: "新版上線不久，正在看著" };
}
/** 這一版壞了嗎？回原因；沒有壞＝空白。 */
export async function brokenBy(b: Base, me: Pick<Row, "at">): Promise<string> {
  // 連續試三次都打不開才算（避開剛好慢一下）。
  for (let i = 0, bad: string[] = []; i < 3; i++) {
    bad = await selfTest(b);
    if (!bad.length) break;
    // 資料庫自己不通：不是新版的錯，換回去也沒有用。
    if (!(await dbWorks(b))) return "";
    if (i === 2) return `打不開 ${bad.slice(0, 3).join("、")}`;
    await new Promise((ok) => setTimeout(ok, RETRY.ms));
  }
  // 只算以前（前三天、今天上線以前）沒有出現過的錯誤。
  const r = await row<{ n: number; message: string }>(
    b.db,
    `SELECT COALESCE(SUM(e.n), 0) AS n, MAX(e.message) AS message FROM errors e
      WHERE e.day >= ?1 AND e.first_at >= ?2 AND NOT EXISTS (SELECT 1 FROM errors x WHERE x.sig = e.sig AND x.day >= ?3 AND x.day <= e.day AND x.first_at < ?2)`,
    me.at.slice(0, 10), me.at, iso(Date.parse(me.at) - 3 * 86_400_000).slice(0, 10),
  );
  return r && r.n >= TOO_MANY ? `上線後多了 ${r.n} 次以前沒有的錯誤，例如「${r.message.slice(0, 80)}」` : "";
}
/** 測試會改短。 */
export const RETRY = { ms: 5000 };

async function goBack(b: Base, me: Row, why: string): Promise<string> {
  // 先佔住：同一版只會換一次、只會講一次。
  if (!(await run(b.db, "UPDATE releases SET bad = ? WHERE id = ? AND bad = ''", why, me.id))) return "已經處理過了";
  let done = false;
  let note = "";
  try {
    await moveTo(b.env, me.prev_id, `自動換回上一版：${why}`);
    done = true;
    await write(b.db, [setLive(b, me.prev_id), auditBy(b, "", "release.back", "release", me.prev_id, `自動換回上一版：${why}`)]);
  } catch (e) {
    note = e instanceof Error ? e.message : String(e);
  }
  const to = await holders(b, ["super_admin"]);
  await notify(b, {
    type: "watch", to, once: true, group: `release:${me.id}`, link: LINK,
    title: done ? "新版有問題，已經自動換回上一版" : "新版可能有問題，要請你看一下",
    body: done ? `${why}。會員現在用的是上一版，照常使用。` : `${why}。沒有自動換回去：${note}`,
  });
  return done ? `壞了，已經換回上一版：${why}` : `壞了，但是沒有換回去：${note}`;
}

/** GET /admin/versions */
export async function versionsPage(c: Ctx): Promise<VersionsPage> {
  const [list, pre] = await Promise.all([rows<Row>(c.db, "SELECT * FROM releases ORDER BY at DESC LIMIT 15"), previewNow(c.env)]);
  return {
    list: list.map((r): Release => ({ id: r.id, sha: r.sha.slice(0, 7), note: r.note, at: r.at, live: r.live === 1, bad: r.bad })),
    can: canMove(c.env),
    preview: pre && { branch: pre.branch, note: pre.note, changes: [], at: pre.at },
  };
}
/** POST /admin/versions/:id/back：換到這一版（按了就換，可以復原）。 */
export async function backTo(c: Ctx) {
  const r = await row<Row>(c.db, "SELECT * FROM releases WHERE id = ?", c.params.id!);
  if (!r) return notFound("這一版");
  if (r.live) return fail(409, "same", "現在用的就是這一版");
  const now = await row<Row>(c.db, "SELECT * FROM releases WHERE live = 1");
  await moveTo(c.env, r.id, `在管理中心換版本`);
  const { stmt, undo } = undoable(c, "ops.release", "已經換版本", { id: now?.id ?? "" });
  // 人自己換的版本不用再盯；原本那一版寫上原因，下次才知道為什麼不用。
  await write(c.db, [setLive(c, r.id), now && !now.bad && st(c.db, "UPDATE releases SET bad = '手動換掉了' WHERE id = ?", now.id), stmt, audit(c, "release.back", "release", r.id, `換到 ${r.sha.slice(0, 7)}`)]);
  return { undo };
}
export async function undoRelease(c: Ctx, d: { id: string }): Promise<void> {
  if (!d.id) return fail(409, "no_version", "不知道原本是哪一版");
  await moveTo(c.env, d.id, "復原剛剛的換版本");
  await write(c.db, [setLive(c, d.id), st(c.db, "UPDATE releases SET bad = '' WHERE id = ? AND bad = '手動換掉了'", d.id), audit(c, "release.back", "release", d.id, "復原剛剛的換版本")]);
}
