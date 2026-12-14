import { execFileSync } from "node:child_process";
// 套件齊全檢查（杜杜龍 2026-11-21：邀請按鈕壞掉，因為雲端環境沒裝到新加的 qrcode-generator，打包照樣成功、到使用者手機才當掉）。
// package.json 列的每個套件都要真的裝在 node_modules；缺了就先自動 npm install，還缺就停下來，不可以帶著缺的套件部署。
// 正式部署（safe-deploy.mjs）與預覽版（preview-deploy.mjs）共用。
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { die, run } from "../../../packages/server-shared/deploy/guard.mjs";
const missingDeps = () => {
  const out = [];
  for (const pkg of ["../../mobile/package.json", "../package.json", "../../../package.json"]) {
    const url = new URL(pkg, import.meta.url);
    if (!existsSync(url)) continue;
    const j = JSON.parse(readFileSync(url, "utf8"));
    for (const name of Object.keys({ ...j.dependencies, ...j.devDependencies })) {
      if (name.startsWith("@learn/")) continue;
      const found = [`../../../node_modules/${name}/package.json`, `../../mobile/node_modules/${name}/package.json`, `../node_modules/${name}/package.json`].some((p) => existsSync(new URL(p, import.meta.url)));
      if (!found) out.push(name);
    }
  }
  return out;
};
export function ensureDeps() {
  if (!missingDeps().length) return;
  console.warn(`⚠️ 缺少套件：${missingDeps().join("、")}，自動執行 npm install…`);
  run("npm install");
  const still = missingDeps();
  if (still.length) die(`套件還是缺：${still.join("、")}。不可以帶著缺的套件部署，請檢查 package.json 與網路。`);
}

/** 打包：至尊／超派模式同步檢查（杜杜龍 2026-11-24）→ 網頁打包 → 嵌入 Worker。 */
// 套件資料夾不可以是「捷徑」（杜杜龍 2026-12-15：從另開的工作區部署時把 node_modules 做成捷徑指回原本的資料夾，
// 網頁打包照樣成功，但頁面清單找不到，整站變成空白頁「No routes found」約 25 分鐘）。是捷徑就停下來不打包。
const noLinkedModules = () => {
  for (const rel of ["../../../node_modules", "../../mobile/node_modules"]) {
    const p = new URL(rel, import.meta.url).pathname;
    if (existsSync(p) && lstatSync(p).isSymbolicLink()) die(`${p} 是捷徑（symlink）。打包會找不到頁面、整站空白。請在這個資料夾直接 npm install（或用 cp -al 複製），不要用捷徑。`);
  }
};

export function buildAll() {
  noLinkedModules();
  ensureDeps();
  run(`node ${new URL("../../mobile/scripts/check-mode-parity.mjs", import.meta.url).pathname}`);
  run("npm run build:web -w @learn/mobile");
  run("npm run embed");
}

/** 共用 KV（SHARED）的命名空間與「目前的預覽版」鍵（preview.ts）。 */
export const SHARED_KV = "0287ee74946943298b5a7b7885930829";
export const PREVIEW_KEY = "learn:preview";

/**
 * 預覽版的分流規則（杜杜龍 2026-12-13「按進入預覽版沒反應」修正）：Cloudflare 區域 hglobal1985.com 的請求標頭規則（ref learn_preview_version）
 * 直接寫死目前預覽版的版本編號；帶 hg_preview cookie（任何值）的請求一律交給這個版本。
 * 以前是「cookie 存版本編號、正式版從 KV 讀現在是哪一版」：KV 在各地機房最多舊 60 秒，剛換預覽版時會把舊編號（已不在部署裡）寫進 cookie → 看到的還是正式版。
 * 規則改了幾秒內全球生效。id 給 null＝不改（找不到規則時只警告，不擋部署）。
 */
export function setPreviewRule(id) {
  const api = (path, method = "GET", body) => {
    const args = ["-s", "-H", `Authorization: Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? ""}`, `https://api.cloudflare.com/client/v4${path}`, "-X", method];
    if (body) args.push("-H", "content-type: application/json", "--data", JSON.stringify(body));
    return JSON.parse(execFileSync("curl", args, { encoding: "utf8" }));
  };
  try {
    const zone = api("/zones?name=hglobal1985.com").result?.[0]?.id;
    const rs = api(`/zones/${zone}/rulesets/phases/http_request_late_transform/entrypoint`).result;
    const rule = rs?.rules?.find((r) => r.ref === "learn_preview_version");
    if (!rule) return console.warn("⚠️ 找不到預覽版分流規則（learn_preview_version），請檢查 Cloudflare 設定。");
    const r = api(`/zones/${zone}/rulesets/${rs.id}/rules/${rule.id}`, "PATCH", {
      ref: rule.ref,
      description: rule.description ?? "行動大學預覽版：帶 hg_preview cookie 的請求改由預覽版本處理",
      enabled: true,
      action: "rewrite",
      expression: 'http.host eq "learn.hglobal1985.com" and len(http.request.cookies["hg_preview"][0]) gt 0',
      action_parameters: { headers: { "Cloudflare-Workers-Version-Overrides": { operation: "set", value: `learn="${id}"` } } },
    });
    if (!r.success) console.warn("⚠️ 更新預覽版分流規則失敗：", JSON.stringify(r.errors));
    else console.log(`✓ 預覽版分流規則已指向 ${id}`);
  } catch (e) {
    console.warn("⚠️ 更新預覽版分流規則失敗：", e.message);
  }
}
