// 把 Expo Web 輸出（apps/mobile/dist）打包成 Worker 模組，部署時不需另外上傳靜態資源。
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { brotliCompressSync, constants as zlibConstants } from "node:zlib";
import { createHash } from "node:crypto";
import { extname, join, relative } from "node:path";
import { createRequire } from "node:module";
import { buildSync } from "esbuild";
import { subsetFont, usedIconNames } from "./subset-icons.mjs";
import { TELEGRAM_BOOT } from "../../../packages/server-shared/src/in-app-ua.ts";

const root = new URL("../../mobile/dist/", import.meta.url).pathname;
const out = new URL("../.generated/static-files.js", import.meta.url).pathname;
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".mp4": "video/mp4",
  ".txt": "text/plain; charset=utf-8",
};

const walk = (dir) => readdirSync(dir).flatMap((name) => (statSync(join(dir, name)).isDirectory() ? walk(join(dir, name)) : [join(dir, name)]));
const files = {};
let bytes = 0;
// 圖示字型瘦身（見 subset-icons.mjs）：只保留 App 原始碼用到的圖示，失敗就用完整字型。
const mobile = new URL("../../mobile/", import.meta.url).pathname;
function slimIcons(path, data) {
  if (!/\/Ionicons\.[0-9a-f]+\.ttf$/.test(path)) return data;
  try {
    const map = JSON.parse(readFileSync(new URL("../../../node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json", import.meta.url), "utf8"));
    const used = usedIconNames([join(mobile, "src"), join(mobile, "app"), join(mobile, "../../packages/ui/src")], map); // 共用元件（packages/ui）用到的圖示也要留
    const r = subsetFont(data, [...used].map((n) => map[n]));
    console.log(`icon font: kept ${r.kept}/${r.total} glyphs, ${(data.length / 1024).toFixed(0)} → ${(r.font.length / 1024).toFixed(0)} KiB`);
    return r.font;
  } catch (e) {
    console.warn("icon font subset skipped:", e instanceof Error ? e.message : e);
    return data;
  }
}
/** 共用的瓢蟲動畫（packages/ui 的 LoadingLadybug）畫成一段靜態網頁碼，給開站等待畫面用；改動畫只要改那個元件。 */
function ladybugHtml() {
  const r = buildSync({
    stdin: {
      contents: 'import{createElement}from"react";import{renderToStaticMarkup}from"react-dom/server";import{LoadingLadybug}from"./loading-ladybug.web.tsx";module.exports=renderToStaticMarkup(createElement(LoadingLadybug,{size:52}))',
      resolveDir: join(mobile, "../../packages/ui/src/ui"),
      loader: "js",
    },
    bundle: true,
    write: false,
    platform: "node",
    format: "cjs",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const m = { exports: "" };
  new Function("module", "exports", "require", r.outputFiles[0].text)(m, m.exports, createRequire(import.meta.url));
  if (!/^<svg class="hgll"/.test(m.exports)) throw Error("開站等待畫面的瓢蟲畫不出來");
  return m.exports;
}
for (const file of walk(root)) {
  const path = "/" + relative(root, file).split("\\").join("/");
  const data = slimIcons(path, readFileSync(file));
  bytes += data.length;
  files[path] = { type: types[extname(file).toLowerCase()] ?? "application/octet-stream", data: data.toString("base64") };
}
// 瘦身後的圖示字型改用「內容」決定檔名（杜杜龍 2026-12-09 回報完整版影片的箱子圖示出不來）：
// Expo 的檔名編號是依原始完整字型算的，新增圖示後瘦身結果變了、檔名卻不變；/assets 一律「一年不重抓」（site.ts），
// 看過舊版的手機就一直用舊字型，新圖示變空白。這裡把檔名加上瘦身後內容的編號，並把網頁程式裡的舊檔名一起換掉。
for (const path of Object.keys(files)) {
  const m = /\/(Ionicons\.[0-9a-f]+)\.ttf$/.exec(path);
  if (!m) continue;
  const oldName = `${m[1]}.ttf`;
  const newName = `${m[1]}.${createHash("sha256").update(files[path].data).digest("hex").slice(0, 10)}.ttf`;
  files[path.slice(0, -oldName.length) + newName] = files[path];
  delete files[path];
  let refs = 0;
  for (const [p, f] of Object.entries(files)) {
    if (!/\.(js|html|css|json)$/.test(p)) continue;
    const text = Buffer.from(f.data, "base64").toString("utf8");
    if (!text.includes(oldName)) continue;
    f.data = Buffer.from(text.split(oldName).join(newName), "utf8").toString("base64");
    refs++;
  }
  if (!refs) throw Error(`圖示字型改名後找不到引用它的程式（${oldName}），停止部署以免圖示全部消失`);
  console.log(`icon font renamed: ${oldName} → ${newName} (${refs} files)`);
}
// 桌面／主畫面圖示：Expo 單頁輸出不會自動加這些標籤，這裡統一補上（網頁「加到主畫面」與瀏覽器分頁都用同一個圖案）。
if (files["/index.html"]) {
  const tags = [
    // Telegram 的內建瀏覽器只有網頁裡認得出來：記下來並重新整理一次，伺服器就會送「花園大門」引導頁（in-app-ua.ts）。
    `<script id="hg-tg">${TELEGRAM_BOOT}</script>`,
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png?v=2"/>',
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=2"/>',
    // manifest 由開頭小程式產生（杜杜龍 2026-12-19 iPhone 主畫面一直要重新登入）：iPhone 只在載入當下讀 manifest，
    // 所以已登入的網頁要在這一刻就帶上上次存好的「加入主畫面」通行證（api/central.ts 的 refreshInstallPass，20 小時內的才用），
    // 主畫面 App 第一次打開就兌換成登入。主畫面 App 自己不帶。通行證只放在 manifest 網址，不寫進其他地方。
    '<script id="hg-mf">(function(){var h="/manifest.webmanifest";try{var n=navigator,s=n.standalone===true||(window.matchMedia&&matchMedia("(display-mode: standalone)").matches);var c=JSON.parse(localStorage.getItem("hglobal.learn.install-pass")||"null");if(!s&&c&&typeof c.code==="string"&&/^[\\w.-]{8,200}$/.test(c.code)&&Date.now()-c.at<72e6)h+="?t="+encodeURIComponent(c.code)}catch(e){}var l=document.createElement("link");l.rel="manifest";l.href=h;document.head.appendChild(l)})()</script>',
    // 縮小再回來的長期記憶（杜杜龍 2026-12-20）：主畫面 App 從首頁全新開啟時，在路由讀網址「之前」就換到縮小時那一頁（首頁留在上一頁）。
    // 一定要放在網頁最開頭：等 App 程式載入後才換，路由已經照首頁畫好了、會把網址改回去。位置與播放器由 lib/resume-snapshot.web.ts 放回。
    '<script id="hg-resume-go">(function(){try{var s=navigator.standalone===true||(window.matchMedia&&matchMedia("(display-mode: standalone)").matches);if(!s||location.pathname!=="/"||(location.search&&!/^\\?t=[^&]*$/.test(location.search)))return;var n=performance.getEntriesByType&&performance.getEntriesByType("navigation")[0];if(n&&n.type!=="navigate")return;var j=JSON.parse(localStorage.getItem("hg-resume-app")||"null");var h=j&&j.href;if(typeof h!=="string"||h==="/"||h.charAt(0)!=="/"||h.charAt(1)==="/"||h.indexOf("\\\\")>=0)return;history.replaceState(null,"","/");history.pushState(null,"",h);window.__hgResumed=h}catch(e){}})()</script>',
    '<meta name="theme-color" content="#2F5D3A"/>',
    '<meta name="apple-mobile-web-app-capable" content="yes"/>',
    '<meta name="apple-mobile-web-app-title" content="寰宇大學"/>',
    // 一般網址分享到 LINE 等的預設預覽（短網址的預覽由 Worker 依內容替換，見 src/og.ts）。
    '<meta name="description" content="寰宇行動大學"/>',
    '<meta property="og:site_name" content="寰宇行動大學"/>',
    '<meta property="og:type" content="website"/>',
    '<meta property="og:title" content="寰宇行動大學"/>',
    '<meta property="og:description" content="寰宇行動大學"/>',
    '<meta property="og:image" content="https://learn.hglobal1985.com/share-card.jpg?v=1"/>',
  ].join("");
  const html = Buffer.from(files["/index.html"].data, "base64").toString("utf8");
  let out = html;
  if (!out.includes("apple-touch-icon")) out = out.replace("</head>", `${tags}</head>`);
  // iPhone 的瀏海／狀態列／底部橫條「安全區」：viewport-fit=cover 才能讓 App 內量到安全區；狀態列用半透明樣式，畫面延伸到狀態列底下，
  // 由 App 自己（app/_layout.tsx）把標題列與狀態列底色處理好。
  // 鎖定 1 倍、不可縮放（杜杜龍永久指示：不開放頁面雙指縮放；與 App 的 lib/no-page-zoom.ts 的 VIEWPORT 相同），網頁一開啟就生效。
  out = out.replace(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"/>');
  if (!out.includes("apple-mobile-web-app-status-bar-style")) out = out.replace("</head>", '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent"/></head>');
  // 整個畫面釘死在可視範圍（position:fixed）：Chrome 網址列伸縮、安裝到桌面的捷徑，底部選單都不會被推出畫面；也不讓整頁被拖動。
  if (!out.includes("hg-fixed")) out = out.replace("</head>", '<style id="hg-fixed">html,body{position:fixed;top:0;left:0;right:0;bottom:0;width:100%;overflow:hidden;overscroll-behavior:none}#root{position:absolute;top:0;left:0;right:0;bottom:0;height:auto}</style></head>');
  // 暗色模式重新整理不閃白（杜杜龍 2026-12-07 回報）：瀏覽器在任何樣式載入前預設白底；放在 <head> 最前面，
  // 宣告支援深淺色（color-scheme）＋整頁底色跟著手機深淺色（色碼＝tokens 的 background），第一格畫面就是正確底色。
  if (!out.includes("hg-bg")) out = out.replace(/<meta charset="utf-8"\s*\/?>/, (m) => `${m}<meta name="color-scheme" content="light dark"/><style id="hg-bg">html,body,#root{background:#F8F6EF}@media (prefers-color-scheme:dark){html,body,#root{background:#121515}}</style>`);
  // 網頁一開啟、程式還沒載入完時的「灌溉小樹苗」開機畫面（杜杜龍 2026-11-17：還沒讀取完成以前一律用灌溉動畫）：放在 #root 裡，App 一掛載就被取代。
  if (!out.includes("hg-boot")) {
    const css = "@media (min-width:600px){#hg-boot svg{width:450px;height:337px}#hg-boot{font-size:26px!important}}#hg-boot{width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;background:#F8F6EF;color:#0C603C;font:700 15px -apple-system,'PingFang TC','Noto Sans TC',sans-serif}@media (prefers-color-scheme:dark){#hg-boot{background:#121515;color:#5DB383}}#hg-boot .g{transform-box:fill-box;transform-origin:50% 100%;animation:hgb-g 1.2s ease-in-out infinite}@keyframes hgb-g{0%,12%{transform:scale(.28)}78%,100%{transform:scale(1.12)}}#hg-boot .d span{display:inline-block;width:5px;height:5px;border-radius:50%;margin-left:3px;background:currentColor;animation:hgb-d .8s infinite}#hg-boot .d span:nth-child(2){animation-delay:.15s}#hg-boot .d span:nth-child(3){animation-delay:.3s}@keyframes hgb-d{0%,60%,100%{transform:translateY(0);opacity:.35}30%{transform:translateY(-4px);opacity:1}}";
    const svg = '<svg viewBox="40 60 120 90" width="150" height="112" aria-hidden="true"><g class="g"><path d="M96 128 V92" stroke="#0C603C" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M96 100 C84 98 76 90 76 80 C88 80 96 88 96 100Z" fill="#2F8A5B"/><path d="M96 92 C106 90 114 82 114 72 C102 72 96 80 96 92Z" fill="#5DB383"/></g><ellipse cx="96" cy="132" rx="30" ry="8" fill="#8A6A4B"/><path d="M66 132 q30 14 60 0 v6 q-30 14 -60 0z" fill="#6E5239"/></svg>';
    out = out.replace("</head>", `<style id="hg-boot-css">${css}</style></head>`).replace('<div id="root"></div>', `<div id="root"><div id="hg-boot" role="status" aria-label="載入中">${svg}<div>灌溉中<span class="d"><span></span><span></span><span></span></span></div></div></div>`);
  }
  // 打開首頁（短影音）時的等待畫面：黑底＋白圓瓢蟲（杜杜龍 2026-12-23：第一次進短影音中間有約 2 秒完全空白、瓢蟲不見了）。
  // 放在 #root 外面，App 掛載、頁面程式檔還在下載時都不會消失，等短影音頁畫好自己的瓢蟲才拿掉（apps/mobile/src/lib/first-feed.ts 的 dropBootWait）。
  // 只有網址是首頁才顯示（<html> 加 hg-reel），其他頁面照舊是灌溉小樹苗。瓢蟲圖直接用共用元件畫一次，不另外抄一份。
  if (!out.includes("hg-wait")) {
    const css = "#hg-wait{display:none}.hg-reel #hg-boot{display:none}.hg-reel #hg-wait{position:fixed;top:0;left:0;right:0;bottom:0;z-index:9999;display:flex;align-items:center;justify-content:center;box-sizing:border-box;padding-bottom:calc(66px + env(safe-area-inset-bottom));background:#000;pointer-events:none}#hg-wait>div{width:88px;height:88px;border-radius:44px;background:rgba(255,255,255,.85);display:flex;align-items:center;justify-content:center}";
    const flag = 'if(location.pathname==="/")document.documentElement.classList.add("hg-reel")';
    out = out.replace("</head>", `<style id="hg-wait-css">${css}</style><script id="hg-wait-on">${flag}</script></head>`);
    const at = out.indexOf('<script src="/_expo');
    out = `${out.slice(0, at)}<div id="hg-wait" role="status" aria-label="載入中"><div>${ladybugHtml()}</div></div>${out.slice(at)}`;
  }
  // 開站第一刻先做的事（scripts/reel0.js）：放在 App 程式之前、和它同時下載。
  if (!out.includes("hg-reel0")) {
    const web = Object.keys(files).filter((p) => /^\/_expo\/static\/js\/web\/[^/]+\.js$/.test(p));
    const layouts = web.filter((p) => /\/_layout-[0-9a-f]+\.js$/.test(p));
    // 短影音頁的程式檔：檔名是 index-編號，和其他首頁檔同名，用內容認。
    const reels = web.filter((p) => /\/index-[0-9a-f]+\.js$/.test(p) && Buffer.from(files[p].data, "base64").includes("/reels/share-path"));
    const at = out.indexOf('<script src="/_expo');
    if (at < 0 || !layouts.length || reels.length !== 1) throw Error("找不到版面或短影音頁的程式檔，開站先行小程式放不進網頁（scripts/reel0.js）");
    const reel0 = readFileSync(new URL("./reel0.js", import.meta.url), "utf8").split("\n").filter((l) => !/^\s*\/\//.test(l)).filter((l) => !l.startsWith("/* global")).map((l) => l.trim()).join("\n").replaceAll("__HG_LAYOUT__", JSON.stringify(layouts)).replaceAll("__HG_REELS__", JSON.stringify(reels[0]));
    if (/__HG_/.test(reel0)) throw Error("開站先行小程式還有沒換掉的檔名（scripts/reel0.js）");
    out = `${out.slice(0, at)}<script id="hg-reel0">${reel0}</script>${out.slice(at)}`;
  }
  files["/index.html"].data = Buffer.from(out, "utf8").toString("base64");
}
if (!files["/index.html"]) throw Error("找不到 apps/mobile/dist/index.html，請先執行 npm run build:web -w @learn/mobile");
// LINE 等 App 裡的「花園大門」引導頁（杜杜龍 2026-12-23）：單獨打包成一支小程式，由 src/open-guide.ts 直接寫進網頁，不必下載整個 App。
{
  const r = buildSync({ entryPoints: [join(mobile, "src/features/open-guide/boot.ts")], bundle: true, minify: true, format: "iife", target: "es2018", charset: "utf8", write: false });
  const js = Buffer.from(r.outputFiles[0].contents);
  if (js.length > 120_000) throw Error(`引導頁程式太大（${(js.length / 1024).toFixed(0)} KB），可能不小心把 App 的程式包進來了`);
  files["/open-guide.js"] = { type: types[".js"], data: js.toString("base64") };
  console.log(`open guide: ${(js.length / 1024).toFixed(0)} KiB`);
}
// 預先壓縮（杜杜龍 2026-12-12 健康檢查）：程式檔、字型等文字類檔案在這裡先用最高等級的 Brotli 壓好一份（br），
// 瀏覽器支援就直接送這一份（site.ts）。以前交給 Cloudflare 邊送邊壓，為了速度只用低等級：
// 共用程式檔 338KB、主程式 291KB；預先壓好是 258KB、230KB，每次改版後使用者第一次開啟少下載約 22%。
// index.html 不預先壓（每次請求都要套上分享預覽的標題與圖片）。
let brSaved = 0;
let brCount = 0;
for (const [path, f] of Object.entries(files)) {
  if (path === "/index.html" || !/\.(js|css|json|svg|ttf|txt|map)$/i.test(path)) continue;
  const raw = Buffer.from(f.data, "base64");
  if (raw.length < 4096) continue;
  const br = brotliCompressSync(raw, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 11, [zlibConstants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
  if (br.length > raw.length * 0.9) continue; // 壓不太下去的就不多存一份
  f.br = br.toString("base64");
  brSaved += raw.length - br.length;
  brCount++;
}
console.log(`precompressed ${brCount} files with brotli, saves ${(brSaved / 1024).toFixed(0)} KiB over the wire`);
mkdirSync(new URL("../.generated/", import.meta.url), { recursive: true });
writeFileSync(out, `export const files = ${JSON.stringify(files)};\n`);
console.log(`embedded ${Object.keys(files).length} files, ${(bytes / 1024).toFixed(0)} KiB`);
