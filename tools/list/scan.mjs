// 掃舊網站的程式，數出「有哪些東西」。給 tools/check-list.mjs 比對清單有沒有漏。
// 舊網站凍結以後結果不會變；萬一有人改了舊網站，這裡會多出新的一筆，核對就會失敗，提醒把它補進清單。
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

/** 把舊伺服器的網址樣式（正規表示式）寫成看得懂的樣子：/courses/:id。直線在表格裡會切欄，換成全形斜線。 */
export function pretty(re) {
  const s = re.replace(/^\^/, "").replace(/\$$/, "").replace(/\\([/.-])/g, "$1");
  let out = "";
  for (let i = 0; i < s.length;) {
    if (s[i] !== "(") { out += s[i++]; continue; }
    let depth = 0, inClass = false, j = i;
    for (; j < s.length; j++) {
      const c = s[j];
      if (c === "\\") j++;
      else if (inClass) inClass = c !== "]";
      else if (c === "[") inClass = true;
      else if (c === "(") depth++;
      else if (c === ")" && --depth === 0) break;
    }
    let body = s.slice(i + 1, j);
    const opt = s[j + 1] === "?" ? "?" : "";
    i = j + 1 + opt.length;
    const plain = body.startsWith("?:");
    if (plain) body = body.slice(2);
    if (/^[\w-]+(\|[\w-]+)+$/.test(body)) out += `{${body}}${opt}`;
    else out += plain ? `(${pretty(body)})${opt}` : `:id${opt}`;
  }
  return out.replace(/\|/g, "／");
}

/** 舊伺服器的全部網址：照 api.ts 的順序把每個 routes 檔載入，直接讀它們的網址表。 */
async function routes(root) {
  const dir = path.join(root, "apps/launch/src");
  const order = [...fs.readFileSync(path.join(dir, "api.ts"), "utf8").matchAll(/^import \{ (\w+) \} from "(\.\/routes\/[\w-]+\.ts)";/gm)];
  const out = [];
  for (const [, name, file] of order) {
    const mod = await import(pathToFileURL(path.join(dir, file)).href);
    for (const [method, re] of mod[name]) out.push(`${method} ${pretty(re.source)}`);
  }
  return [...new Set(out)];
}

/** 舊前台的全部頁面（app 資料夾裡的檔名就是網址）。 */
function pages(root) {
  const top = path.join(root, "apps/mobile/app");
  const out = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
      const p = path.join(dir, f);
      if (fs.statSync(p).isDirectory()) walk(p);
      else if (f.endsWith(".tsx")) out.push(path.relative(top, p).replace(/\.tsx$/, ""));
    }
  };
  walk(top);
  return out.sort();
}

/** 排程：worker.ts 每十分鐘那一段，每一件都有名字（heavy("名字") 或 console.error("名字")）。 */
function crons(root) {
  const src = fs.readFileSync(path.join(root, "apps/launch/src/worker.ts"), "utf8");
  const part = src.slice(src.indexOf("revokeLegacyDriveLink(env.DB)"));
  const names = [...part.matchAll(/(?:heavy|console\.error)\("([^"]+)"/g)].map((m) => m[1]);
  return ["每分鐘通知 notify tick", ...new Set(names)];
}

const keysOf = (src, name) => {
  const i = src.indexOf(`export type ${name} = {`);
  return [...src.slice(i, src.indexOf("\n};", i)).matchAll(/^ {2}([a-zA-Z]+)\??:/gm)].map((m) => m[1]);
};

/** 後台設定的每一格（ui-config 的三大塊）；存在 ui_settings 表裡的單獨鍵名由快照補。 */
function settings(root) {
  const src = fs.readFileSync(path.join(root, "apps/launch/src/contract/ui-config.ts"), "utf8");
  return [
    ...keysOf(src, "UiConfig").filter((k) => k !== "app" && k !== "share").map((k) => `ui.${k}`),
    ...keysOf(src, "AppSettings").map((k) => `app.${k}`),
    ...keysOf(src, "ShareSettings").map((k) => `share.${k}`),
  ];
}

const between = (src, from, to) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));

export async function scan(root) {
  const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
  const notices = between(read("apps/launch/src/contract/notices.ts"), "NOTICE_TYPES", "\n};");
  const replies = read("apps/launch/src/contract/line-replies.ts");
  return {
    網址: await routes(root),
    頁: pages(root),
    排程: crons(root),
    通知: [...notices.matchAll(/^ {2}([a-z_]+): \{ label:/gm)].map((m) => m[1]),
    設定: settings(root),
    LINE: [...replies.matchAll(/^ {4}key: "([a-zA-Z]+)"/gm)].map((m) => `回覆:${m[1]}`),
  };
}

/** 規則檔的編號：每個 ##／### 標題一條；標題以外最外層的「- 」也各一條。清單裡寫的「檔名#號碼」就是這個順序。 */
export function rulesOf(text) {
  const lines = text.split("\n");
  const list = [];
  let titled = false, code = false;
  lines.forEach((line, i) => {
    if (line.startsWith("```")) code = !code;
    if (code) return;
    const h = line.match(/^#{2,3} (.+)/);
    if (h) { titled = true; list.push({ line: i, title: h[1].trim() }); }
    else if (line.startsWith("# ")) titled = false;
    else if (!titled && /^[-*] /.test(line)) list.push({ line: i, title: line.slice(2).replace(/\*\*/g, "") });
  });
  return list.map((r, i) => ({ no: i + 1, title: r.title, body: lines.slice(r.line, list[i + 1]?.line ?? lines.length).join("\n").trim() }));
}
