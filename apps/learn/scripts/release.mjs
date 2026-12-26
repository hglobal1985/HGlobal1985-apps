/** 一次上線要做的幾件事：上傳一版、把流量指過去、換回上一版、套用資料庫的改動、收路由、預覽版的分流。部署（deploy.mjs）和第一次搬家都用這一份。 */
import { readdirSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { die } from "../../../packages/server-shared/deploy/guard.mjs";
import { HERE, account, cf, wrangler } from "./cloud.mjs";

const script = (t) => `/accounts/${account()}/workers/scripts/${t.name}`;
const one = (v) => String(v ?? "").replace(/[\r\n]+/g, " ").trim() || "-";
/** 現在的部署：[{ version_id, percentage }]，流量多的在前。 */
export async function running(t) {
  const list = (await cf(`${script(t)}/deployments`)).result.deployments ?? [];
  return [...(list[0]?.versions ?? [])].sort((a, b) => b.percentage - a.percentage);
}
/** 停機的那一次部署，說明一律這樣寫：換回上一版時靠開頭兩個字認出來。 */
export const SHUT = "停機：網站正在升級中";
/** 最近幾次部署裡，流量全部給它的那一版（新的在前，不重複）；shut＝停機的那一版。 */
export async function pastVersions(t) {
  const list = (await cf(`${script(t)}/deployments`)).result.deployments ?? [];
  const out = new Map();
  for (const d of list) {
    const id = d.versions.find((v) => v.percentage === 100)?.version_id;
    const shut = String(d.annotations?.["workers/message"] ?? "").startsWith("停機");
    if (id) out.set(id, { id, shut: shut || !!out.get(id)?.shut });
  }
  return [...out.values()];
}
/**
 * 「馬上換回上一版」（--back）。剛從停機打開的時候，上一版就是停機的那一版：換過去整個網站會關掉，所以停下來。
 * 也不可以自動跳過它去找更早的：剛搬完家時，更早的是用舊資料庫的舊網站，要連會員中心、排程一起換回去才對得上。
 */
export async function goBack(t, what) {
  const [now, before] = await pastVersions(t);
  if (!before) die("找不到上一版。");
  if (before.shut && !now.shut) die("上一版是停機的那一版，換過去整個網站會關掉，所以沒有換。\n剛搬完家，要換回舊網站：tools/move/launch.mjs <工作資料夾> --undo\n平常停機更新以後：到 Cloudflare 後台的部署紀錄，自己挑停機以前的那一版。");
  await point(t, [[before.id, 100]], "換回上一版");
  console.log(`${what}已換回上一版（原本是 ${now.id.slice(0, 7)}，現在是 ${before.id.slice(0, 7)}）`);
}
/** 上傳一版，不給流量。vars 每次全部寫明：後台設定的變數會跟著上一版（keep_vars），沒寫明就會帶到預覽版或停機的值。 */
export function upload(t, vars, message, tag) {
  const out = wrangler(["versions", "upload", "-c", t.file, "--message", one(message).slice(0, 100), "--tag", tag, ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${one(v)}`])]);
  const id = /Worker Version ID:\s*([0-9a-f-]{36})/.exec(out)?.[1];
  if (!id) throw new Error("上傳失敗：找不到版本編號");
  return id;
}
/** 這一版接了哪些「值」：機密和後台設定的變數的名字（讀不到內容）。看不懂 Cloudflare 的回答就回 null。 */
export async function valuesOf(t, id) {
  const list = (await cf(`${script(t)}/versions/${id}`)).result?.resources?.bindings;
  return Array.isArray(list) ? new Set(list.filter((b) => /^(?:secret|plain_text|json)/.test(b.type)).map((b) => b.name)) : null;
}
/** 把流量指到這幾版：[[編號, 百分比]]。Cloudflare 一次最多放兩版。 */
export const point = (t, list, message) =>
  cf(`${script(t)}/deployments`, { method: "POST", body: { strategy: "percentage", versions: list.map(([version_id, percentage]) => ({ version_id, percentage })), annotations: { "workers/message": one(message).slice(0, 100) } } });

/** 四個資料庫還沒做過的改動檔。先用一次查詢看有沒有，沒有就不用叫 wrangler（一個要好幾秒）。 */
export async function migrate(t, log = console.log) {
  const left = await Promise.all(t.dbs.map(async (d) => {
    const dir = isAbsolute(d.migrations_dir) ? d.migrations_dir : join(HERE, d.migrations_dir);
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    const done = await cf(`/accounts/${account()}/d1/database/${d.database_id}/query`, { method: "POST", body: { sql: "SELECT name FROM d1_migrations" } }).then((r) => new Set(r.result[0].results.map((x) => x.name)), () => new Set());
    return { d, files: files.filter((f) => !done.has(f)) };
  }));
  for (const { d, files } of left) {
    if (!files.length) continue;
    log(`資料庫 ${d.database_name}：套用 ${files.join("、")}`);
    wrangler(["d1", "migrations", "apply", d.database_name, "--remote", "-c", t.file]);
  }
}

const zoneId = async () => (await cf("/zones?name=hglobal1985.com")).result[0].id;
/** 某一支小程式接在網域上的路由：全部收掉，那些網址就回到由網站自己回答。回收了幾條。 */
export async function dropRoutes(name) {
  const at = `/zones/${await zoneId()}/workers/routes`;
  const mine = (await cf(at)).result.filter((r) => r.script === name);
  for (const r of mine) await cf(`${at}/${r.id}`, { method: "DELETE" });
  return mine.length;
}
/** 目前的預覽版（KV「learn:preview」）；網站和部署腳本都看這一份。 */
const previewAt = (t) => `/accounts/${account()}/storage/kv/namespaces/${t.kv}/values/${encodeURIComponent("learn:preview")}`;
export const readPreview = async (t) => {
  const rec = await cf(previewAt(t), { raw: true }).then((r) => r.json(), () => null);
  return rec?.id ? rec : null;
};
export const savePreview = (t, rec) => cf(previewAt(t), { method: "PUT", body: JSON.stringify(rec ?? {}), type: "text/plain" });
/** 帶著 hg_preview 的請求一律交給預覽版：Cloudflare 的請求標頭規則（ref learn_preview_version）直接寫死版本編號，幾秒內全球生效。 */
export async function setPreviewRule(id) {
  const zone = await zoneId();
  const rs = (await cf(`/zones/${zone}/rulesets/phases/http_request_late_transform/entrypoint`)).result;
  const rule = rs.rules?.find((r) => r.ref === "learn_preview_version");
  if (!rule) throw new Error("找不到預覽版的分流規則（learn_preview_version）");
  await cf(`/zones/${zone}/rulesets/${rs.id}/rules/${rule.id}`, {
    method: "PATCH",
    body: {
      ref: rule.ref, description: rule.description, enabled: true, action: "rewrite",
      expression: 'http.host eq "learn.hglobal1985.com" and len(http.request.cookies["hg_preview"][0]) gt 0',
      action_parameters: { headers: { "Cloudflare-Workers-Version-Overrides": { operation: "set", value: `learn="${id}"` } } },
    },
  });
}
