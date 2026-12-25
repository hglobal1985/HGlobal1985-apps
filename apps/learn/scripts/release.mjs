/** 一次上線要做的幾件事：上傳一版、把流量指過去、套用資料庫的改動、預覽版的分流。部署（deploy.mjs）和第一次搬家都用這一份。 */
import { readdirSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { HERE, account, cf, wrangler } from "./cloud.mjs";

const script = (t) => `/accounts/${account()}/workers/scripts/${t.name}`;
const one = (v) => String(v ?? "").replace(/[\r\n]+/g, " ").trim() || "-";
/** 現在的部署：[{ version_id, percentage }]，流量多的在前。 */
export async function running(t) {
  const list = (await cf(`${script(t)}/deployments`)).result.deployments ?? [];
  return [...(list[0]?.versions ?? [])].sort((a, b) => b.percentage - a.percentage);
}
/** 最近幾次部署裡，流量全部給它的那一版（新的在前，不重複）。 */
export async function pastVersions(t) {
  const list = (await cf(`${script(t)}/deployments`)).result.deployments ?? [];
  return [...new Set(list.map((d) => d.versions.find((v) => v.percentage === 100)?.version_id).filter(Boolean))];
}
/** 上傳一版，不給流量。vars 每次全部寫明：後台設定的變數會跟著上一版（keep_vars），沒寫明就會帶到預覽版或停機的值。 */
export function upload(t, vars, message, tag) {
  const out = wrangler(["versions", "upload", "-c", t.file, "--message", one(message).slice(0, 100), "--tag", tag, ...Object.entries(vars).flatMap(([k, v]) => ["--var", `${k}:${one(v)}`])]);
  const id = /Worker Version ID:\s*([0-9a-f-]{36})/.exec(out)?.[1];
  if (!id) throw new Error("上傳失敗：找不到版本編號");
  return id;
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

/** 目前的預覽版（KV「learn:preview」）；網站和部署腳本都看這一份。 */
const previewAt = (t) => `/accounts/${account()}/storage/kv/namespaces/${t.kv}/values/${encodeURIComponent("learn:preview")}`;
export const readPreview = async (t) => {
  const rec = await cf(previewAt(t), { raw: true }).then((r) => r.json(), () => null);
  return rec?.id ? rec : null;
};
export const savePreview = (t, rec) => cf(previewAt(t), { method: "PUT", body: JSON.stringify(rec ?? {}), type: "text/plain" });
/** 帶著 hg_preview 的請求一律交給預覽版：Cloudflare 的請求標頭規則（ref learn_preview_version）直接寫死版本編號，幾秒內全球生效。 */
export async function setPreviewRule(id) {
  const zone = (await cf("/zones?name=hglobal1985.com")).result[0].id;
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
