// 預覽版上傳後「把正式版再放回最新」（杜杜龍 2026-12-13 同意）。
// 原因：在 Cloudflare 後台改金鑰或變數時，Cloudflare 會拿「最後一次上傳的版本」重新上線 100%。
// 預覽版上傳後，最後一次上傳的就是預覽版 → 2026-12-13 杜杜龍加 ANTHROPIC_API_KEY 時，正式站整個變成預覽版程式。
// 做法：直接從 Cloudflare 下載目前正式版的程式（不重新打包，約 10 秒），原封不動再上傳成一個新版本（金鑰沿用、一般變數照抄），
// 這樣「最後一次上傳的」永遠是正式版的複本；之後再部署「正式版複本 100%＋預覽版 0%」。
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = () => `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/workers/scripts/learn`;
const auth = () => ["-H", `Authorization: Bearer ${process.env.CLOUDFLARE_API_TOKEN ?? ""}`];
const curl = (args) => execFileSync("curl", ["-sS", "--fail-with-body", ...auth(), ...args], { encoding: "utf8", maxBuffer: 64 << 20 });

/** 把版本 prodId 的程式原封不動再上傳成新版本，回傳新版本編號。失敗會丟出錯誤（呼叫端決定怎麼處理）。 */
export function reuploadVersion(prodId, message) {
  const dir = mkdtempSync(join(tmpdir(), "learn-prod-copy-"));
  try {
    const ver = JSON.parse(curl([`${base()}/versions/${prodId}`])).result;
    // 下載程式本體（multipart：index.js、index.js.map…）
    const hdrFile = join(dir, "h.txt");
    const bodyFile = join(dir, "b.bin");
    curl(["-D", hdrFile, "-o", bodyFile, `${base()}/content/v2?version=${prodId}`]);
    const hdr = readFileSync(hdrFile, "utf8");
    const boundary = /boundary=([^\s;]+)/i.exec(hdr)?.[1];
    const entry = /^cf-entrypoint:\s*(\S+)/im.exec(hdr)?.[1];
    if (!boundary || !entry) throw new Error("讀不到正式版程式的格式");
    const raw = readFileSync(bodyFile);
    const sep = Buffer.from(`--${boundary}`);
    const parts = [];
    let at = raw.indexOf(sep);
    while (at >= 0) {
      const next = raw.indexOf(sep, at + sep.length);
      if (next < 0) break;
      const chunk = raw.subarray(at + sep.length + 2, next - 2); // 去掉前後的換行
      const split = chunk.indexOf("\r\n\r\n");
      const head = chunk.subarray(0, split).toString("utf8");
      const name = /filename="([^"]+)"/.exec(head)?.[1] ?? /name="([^"]+)"/.exec(head)?.[1];
      const type = /content-type:\s*([^\r\n]+)/i.exec(head)?.[1]?.trim() ?? "application/octet-stream";
      if (name) {
        const f = join(dir, `part-${parts.length}`);
        writeFileSync(f, chunk.subarray(split + 4));
        parts.push({ name, type, f });
      }
      at = next;
    }
    if (!parts.some((p) => p.name === entry)) throw new Error("正式版程式缺少主檔");
    const rt = ver.resources?.script_runtime ?? {};
    const metadata = {
      main_module: entry,
      compatibility_date: rt.compatibility_date,
      ...(rt.compatibility_flags?.length ? { compatibility_flags: rt.compatibility_flags } : {}),
      // 金鑰（secret_text）照舊沿用，其他綁定與一般變數照抄正式版。
      bindings: (ver.resources?.bindings ?? []).filter((b) => b.type !== "secret_text"),
      keep_bindings: ["secret_text"],
      ...(ver.resources?.script?.placement?.mode ? { placement: { mode: ver.resources.script.placement.mode } } : {}),
      annotations: { "workers/message": message.slice(0, 100), "workers/tag": "prod-copy" },
    };
    const metaFile = join(dir, "metadata.json");
    writeFileSync(metaFile, JSON.stringify(metadata));
    const form = ["-F", `metadata=@${metaFile};type=application/json`, ...parts.flatMap((p) => ["-F", `${p.name}=@${p.f};filename=${p.name};type=${p.type}`])];
    const up = JSON.parse(curl(["-X", "POST", ...form, `${base()}/versions`]));
    const id = up.result?.id;
    if (!id) throw new Error(`上傳正式版複本失敗：${JSON.stringify(up.errors ?? up).slice(0, 300)}`);
    return id;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
