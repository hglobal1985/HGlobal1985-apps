/** 上方工具列：最右邊一律是靜音鈕、全站沒有鈴鐺（杜杜龍 2026-12-27）。看得到的位置由真的瀏覽器走一遍（tools/look/check.mjs）。 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = fileURLToPath(new URL("../../..", import.meta.url).href);
const files = ["apps/app/src", "apps/app/app", "apps/app/pages", "packages/kit/src"].flatMap((d) =>
  readdirSync(root + d, { recursive: true, encoding: "utf8" })
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => ({ name: `${d}/${f}`, text: readFileSync(`${root}${d}/${f}`, "utf8") })),
);

/** 最上面不是工具列、是影片或檔案那一塊黑底的頁：喇叭放在影片上會被當成關影片的聲音，所以不放。 */
const PICTURE = ["apps/app/src/features/play/course-page.tsx", "apps/app/src/features/locker/file-page.tsx"];

test("自己畫工具列的頁也要有靜音鈕：用 TopBar 就有，自己排版的要放 SoundKey", () => {
  const own = files.filter((f) => /<(Screen|AdminScreen)\b[^>]*\sbar=/.test(f.text));
  assert.ok(own.length >= 5, "找不到自己畫工具列的頁，這個檢查要重寫");
  assert.deepEqual(own.filter((f) => !PICTURE.includes(f.name) && !/<TopBar\b|<SoundKey\b/.test(f.text)).map((f) => f.name), []);
  for (const f of PICTURE) assert.ok(own.some((x) => x.name === f), `${f} 已經不是自己畫的了，從清單拿掉`);
});
test("靜音鈕在共用的工具列裡只有一顆，排在所有按鈕後面", () => {
  const bar = files.find((f) => f.name === "packages/kit/src/ui/top-bar.tsx")!.text;
  assert.equal(bar.split("<SoundKey").length - 1, 1);
  assert.match(bar, /\{right\}\s*<SoundKey color=\{ink\} lit=\{litSound\} \/>\s*<\/View>/);
});
test("鈴鐺和它那一頁永久移除：沒有鈴鐺的按鈕，也沒有人再帶到舊網址（通知都在聊天的三位 AI助理那裡）", () => {
  assert.deepEqual(files.filter((f) => /<Bell\b|<TopBarButton[^>]*icon="notifications|tab=notices|["'`]\/notices["'`]/.test(f.text)).map((f) => f.name), []);
});
