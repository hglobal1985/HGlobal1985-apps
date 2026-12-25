/** 部署腳本共用：叫 Cloudflare 做事（API、wrangler）、檔案桶的讀寫。金鑰由環境提供，這裡不會印出來。 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { die } from "../../../packages/server-shared/deploy/guard.mjs";

export const HERE = fileURLToPath(new URL("..", import.meta.url));
/** wrangler.jsonc 的內容（拿掉註解和結尾多的逗號）。 */
export function config(file = `${HERE}wrangler.jsonc`) {
  const text = readFileSync(file, "utf8").replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, s) => s ?? "");
  return JSON.parse(text.replace(/,(\s*[}\]])/g, "$1"));
}
export const account = () => {
  const id = process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
  return /^[0-9a-f]{32}$/.test(id) ? id : die("沒有設定環境變數 CLOUDFLARE_ACCOUNT_ID（寰宇 Cloudflare 帳號編號）。");
};
const token = () => ({ authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN || "dummy"}` });

/** 叫 Cloudflare 的 API；失敗會再試兩次。path 開頭是 /accounts/… 或 /zones/…。 */
export async function cf(path, { method = "GET", body, raw = false, type } = {}) {
  let last = "";
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1500 * i));
    try {
      const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
        method,
        headers: { ...token(), ...(body === undefined ? {} : { "content-type": type ?? "application/json" }) },
        ...(body === undefined ? {} : { body: typeof body === "string" || body instanceof Uint8Array ? body : JSON.stringify(body) }),
        signal: AbortSignal.timeout(120_000),
      });
      if (raw && res.ok) return res;
      const r = await res.json().catch(() => null);
      if (r?.success) return r;
      last = JSON.stringify(r?.errors ?? res.status);
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) {
      last = String(e?.cause?.message ?? e?.message ?? e);
    }
  }
  throw new Error(`Cloudflare 沒有做成（${method} ${path.replace(/[0-9a-f]{32}/g, "…")}）：${last}`);
}

/** 一次平行做很多件，最多同時 n 件；有一件失敗就停。 */
export async function each(list, n, run) {
  const queue = [...list.entries()];
  await Promise.all(Array.from({ length: Math.min(n, queue.length) }, async () => {
    for (let x = queue.shift(); x; x = queue.shift()) await run(x[1], x[0]);
  }));
}

/** 檔案桶。 */
export function bucket(name) {
  const base = () => `/accounts/${account()}/r2/buckets/${name}/objects`;
  const at = (key) => `${base()}/${encodeURIComponent(key)}`;
  return {
    name,
    async list(prefix) {
      const out = [];
      for (let cursor = "", i = 0; i < 200; i++) {
        const r = await cf(`${base()}?prefix=${encodeURIComponent(prefix)}&per_page=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
        for (const o of r.result) out.push({ key: o.key, size: Number(o.size), at: Date.parse(o.last_modified) });
        cursor = r.result_info?.is_truncated ? r.result_info.cursor : "";
        if (!cursor) return out;
      }
      throw new Error("檔案太多，清單讀不完");
    },
    put: (key, data, type = "application/octet-stream") => cf(at(key), { method: "PUT", body: data, type }),
    text: async (key) => (await cf(at(key), { raw: true })).text(),
    remove: (key) => cf(at(key), { method: "DELETE" }),
  };
}

/** 跑 wrangler；show＝把過程印出來，不然只回傳它說的話。 */
export function wrangler(args, { show = false, cwd = HERE } = {}) {
  const out = execFileSync("npx", ["wrangler", ...args], { cwd, encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", show ? "inherit" : "pipe", "inherit"], env: { ...process.env, CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN || "dummy", CI: "1", WRANGLER_SEND_METRICS: "false", NODE_NO_WARNINGS: "1" } });
  return out ?? "";
}
