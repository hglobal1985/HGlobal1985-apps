/**
 * 新版自己的規矩（型別和一般語法檢查抓不到的）。每一條：哪些檔案要看、哪些例外、怎麼改。
 * 有正當理由要破例：在那一行或上一行寫「規矩例外：為什麼」。
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { checkPaint, staleFixed } from "./rules-paint.mjs";

const CODE = /\.(ts|tsx|js|mjs|cjs|css)$/;
/** 佈景資料夾裡的 .mjs 是在電腦上產生圖檔用的，不會進手機。 */
const FRONT = /^(apps\/app\/(app|src)\/|packages\/kit\/src\/|packages\/skins\/(?!.*\.mjs$))/;
const NEW = /^(apps\/(learn|id|app)|packages\/(shared|member-kit|kit|skins|devkit)|tools)\//;
const isTest = (f) => /(^|\/)(tests?|dev)\//.test(f) || /\.test\.ts$/.test(f);

/** 每一行要檢查的。only：哪些檔；skip：哪些檔不用；bad：抓什麼；say：怎麼改。 */
const LINES = [
  {
    say: "色碼不要寫死，用 useTheme() 的 c.… 或 tint()",
    only: FRONT,
    // 顏色的正本、照官方規定不能改色的標誌、一整張圖（門、小樹、瓢蟲、葉子）、節日佈景（整個資料夾都是圖）、檔案自己的顏色（白紙、試算表格線，和佈景無關）。
    skip: /theme\/(tokens\.ts|kit\.css)$|ui\/(login-mark|ladybug(\.web)?|sapling(-scenes|\.web)?|img-fallback|app-mark(\.web)?)\.tsx?$|shell\/install\/pictures\.web\.tsx$|ui\/icons\/|skin\/classic\/(gate|gate-art|tree|leaves(\.web)?|cheer)\.tsx?$|skin\/bits\.ts$|packages\/skins\/|features\/dev\/|features\/files\/viewer\/paper\.ts$/,
    bad: /["'`(\s:]#[0-9a-fA-F]{3,8}\b(?!\w)|\brgba?\(\s*\d/,
    ok: /rgba?\(0, ?0, ?0/, // 疊在照片上的黑色半透明
  },
  { say: "返回鍵只能在 packages/kit/src/layers 處理，畫面用 useLayer、useUnsaved", only: FRONT, skip: /kit\/src\/layers\//, bad: /\bpopstate\b|\bBackHandler\b|\bonbeforeunload\b|["']beforeunload["']|history\.(push|replace)State|history\.(back|go)\(/ },
  { say: "不要跳瀏覽器的詢問視窗，用 undoBar、confirmAsk、confirmDanger", only: FRONT, bad: /(^|[^.\w])(alert|confirm|prompt)\(|window\.(alert|confirm|prompt)\(|\bAlert\.alert\(/ },
  { say: "不要自己寫 setInterval 問伺服器，用 useApi 的 poll 或 usePoll（至少 15 秒、沒在看就停）", only: FRONT, skip: /data\/(query|poll)\.ts$/, bad: /\bsetInterval\(/ },
  { say: "useApi 的 poll、fresh 單位是「秒」不是毫秒（每分鐘＝60）；寫成 60_000 等於不會更新", only: FRONT, bad: /\b(poll|fresh): ?\d{2,3}_?\d{3}\b/ },
  { say: "一律說「報名」，不說「購買」", only: NEW, skip: /scripts\/rules-new|tools\/|domains\/.*import/, bad: /購買/, noTest: true },
  { say: "擁有者一律寫「杜杜龍」", only: NEW, skip: /scripts\/rules-new/, bad: /業主/, noTest: true, raw: true },
  { say: "只有網頁才有的東西要放在 *.web.ts(x)，旁邊給手機版同名的檔", only: FRONT, skip: /\.web\.tsx?$|theme\/kit\.css$/, bad: /(^|[^.\w"'`/-])(window|document|localStorage|sessionStorage|navigator|location|matchMedia|IntersectionObserver)\b\.?\w*\s*[.([]/ },
  { say: "外層不擋手指用 @kit/theme/through.ts 的 through：直接寫 box-none 在網頁上沒有作用，會把底下整片擋住（扭蛋點不到就是這樣）", only: FRONT, skip: /theme\/through\.ts$/, bad: /["']box-none["']/ },
  { say: "疊放順序用 theme 的 z.…，不要寫數字", only: FRONT, skip: /theme\/(tokens\.ts|kit\.css)$/, bad: /zIndex:\s*\d{2,}/ },
  { say: "資料庫、檔案庫只有伺服器碰得到，前台用 api()", only: FRONT, bad: /from\s+["'].*apps\/(learn|id)\// },
  {
    say: "舊 iPhone 沒有這個功能，那一頁會整片空白：換一種寫法，或補進 apps/app/stage/run/patch.ts",
    only: /^(apps\/app\/(app|src|sw|stage\/(run|view|guide))|packages\/kit\/src)\//,
    skip: /features\/(admin|dev)\//,
    bad: /\bstructuredClone\(|\.to(Sorted|Reversed|Spliced|WellFormed)\(|\.groupBy\(|\bwithResolvers\b|\bfromAsync\(|\bURL\.(canParse|parse)\(|\bAbortSignal\.(any|timeout)\(|\bBroadcastChannel\b|\(\?<[=!]/,
    noTest: true,
  },
  { say: "圖示不要用整套圖示字型，用 <Icon name>", only: FRONT, bad: /@expo\/vector-icons|phosphor-react/ },
  { say: "四個網域從 packages/shared/src/sites.ts 拿，不要自己打", only: NEW, skip: /shared\/src\/sites\.ts$|tools\/|scripts\//, bad: /["'`]https:\/\/(learn|id|homework|join)\.hglobal1985\.com/, noTest: true },
  { say: "不可以把舊網站的程式拉進來，要用的抄過來整理", only: NEW, skip: /tools\/|scripts\//, bad: /from\s+["'][^"']*(apps\/(launch|mobile)|packages\/ui)\// },
];

const list = (root) => execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 }).split("\n").filter((f) => f && NEW.test(f) && existsSync(join(root, f)));
/** 註解不算（說明「不要用 alert()」的那一行不可以被抓）。 */
const bare = (line) => line.replace(/\/\*.*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/, "$1").replace(/^\s*\*.*$/, "").replace(/^\s*\/\*.*$/, "");

export async function checkRules(root) {
  const errors = [];
  const notes = [];
  const files = list(root);
  let soon = 0;
  const fixed = new Set();
  for (const f of files) {
    if (!CODE.test(f)) continue;
    const text = readFileSync(join(root, f), "utf8");
    const lines = text.split("\n");
    const generated = /自動產生/.test(lines.slice(0, 3).join("\n"));
    if (lines.length > 501 && !generated && !isTest(f)) errors.push(`${f}：${lines.length} 行，超過 500 行，拆開來`);
    for (const r of LINES) {
      if (!r.only.test(f) || r.skip?.test(f) || (r.noTest && isTest(f))) continue;
      lines.forEach((raw, i) => {
        if (/規矩例外/.test(raw) || /規矩例外/.test(lines[i - 1] ?? "")) return;
        const line = r.raw ? raw : bare(raw); // raw＝連註解也算
        if (r.bad.test(line) && !(r.ok && !r.bad.test(line.replaceAll(new RegExp(r.ok, "g"), "")))) errors.push(`${f}:${i + 1}：${r.say}`);
      });
    }
    errors.push(...checkPaint(f, lines.map(bare), lines, fixed));
    // 路由檔只有一行：畫面放在 src/features，路由換了不用動畫面。
    if (/^apps\/app\/app\/.*\.tsx$/.test(f) && lines.filter((l) => l.trim() && !/^\s*(\/\*|\*|\/\/)/.test(l)).length > 1) errors.push(`${f}：路由檔只放一行 export { default } from "@/features/…"`);
    // 外框一開機就會載入：只要直接拿了任何一區，那一區就會跑進第一包。
    if (/^apps\/app\/src\/shell\//.test(f))
      lines.forEach((l, i) => {
        if (/^\s*import\s+(?!type\b).*from\s+["']@\/features\//.test(l) || /^export .*from\s+["']@\/features\//.test(l)) errors.push(`${f}:${i + 1}：外框不可以直接拿某一區的程式（第一包會變大），用 lazyPart、lazyPage`);
      });
    // 網頁專用的檔要有手機版同名的檔，不然包成 App 時會壞掉。
    if (FRONT.test(f) && /\.web\.tsx?$/.test(f)) {
      const base = f.replace(/\.web\.tsx?$/, "");
      const name = base.split("/").pop();
      // 只有別的 .web 檔在用的（例如只有網頁才有的舞台）不用手機版。
      const asked = () => files.some((x) => FRONT.test(x) && !/\.web\.tsx?$/.test(x) && new RegExp(`from ["'][^"']*/${name}(\\.tsx?)?["']|import\\(["'][^"']*/${name}(\\.tsx?)?["']\\)`).test(readFileSync(join(root, x), "utf8")));
      if (![".ts", ".tsx", ".native.ts", ".native.tsx"].some((x) => files.includes(base + x)) && asked()) errors.push(`${f}：沒有手機版同名的檔（${base.split("/").pop()}.ts）`);
    }
    if (/<Soon\b/.test(text) && !/shell\/soon/.test(f)) soon++;
  }
  errors.push(...staleFixed(fixed));
  if (soon) notes.push(`還有 ${soon} 頁是「正在做」的空頁`);
  if (files.some((f) => /^apps\/learn\/dist\//.test(f))) errors.push("apps/learn/dist：打包出來的檔案不可以提交");
  // 網頁版的替身：套件升級後檔案搬家，替身就不會生效，第一包會突然變大。
  const { FILES } = createRequire(import.meta.url)(join(root, "apps/app/scripts/web-lite.cjs"));
  for (const real of Object.keys(FILES)) if (!existsSync(join(root, "node_modules", real))) errors.push(`apps/app/scripts/web-lite.cjs：${real} 不見了（套件升級過？），照新的位置改這張表`);
  return { errors, notes };
}
