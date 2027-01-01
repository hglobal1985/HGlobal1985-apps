/**
 * 在杜杜龍的 Mac 上把 YouTube 的聲音壓小（格式：packages/shared/src/opus.ts、docs/new/聲音格式.md）。不用轉檔主機，也不用 AI 在旁邊看。
 *   node apps/learn/scripts/mac-opus.mjs            全部還沒壓的
 *   node apps/learn/scripts/mac-opus.mjs --max 3    最多幾支
 *   node apps/learn/scripts/mac-opus.mjs --only 影片編號,影片編號
 * 下載 → 壓 → 檢查長度 → 放進檔案桶 yt-audio/s/ → 清掉暫存。原本的檔不動。中斷了再跑一次會接著做；同一支試三次不成就跳過，連續五支不成就整個停。
 * Mac 上沒有整個程式庫：先打包成一個檔再放過去（npx esbuild apps/learn/scripts/mac-opus.mjs --bundle --platform=node --format=esm --outfile=…），用 HG_HOME 指定裝著 wrangler 的資料夾。
 * 要有：ffmpeg、登入過的 wrangler、環境變數 CLOUDFLARE_ACCOUNT_ID。
 */
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { OPUS_ARGS, OPUS_MIME } from "../../../packages/shared/src/opus.ts";

/** 裝著 wrangler 的資料夾；單獨放一個檔在 Mac 上跑的時候用 HG_HOME 指定。 */
const ROOT = process.env.HG_HOME ?? join(import.meta.dirname, "../../..");
const HOME = join(homedir(), ".hg-opus");
const BUCKET = "hg-learn-files";
const AT_ONCE = 3;
const TRIES = 3;
const BAD_ROW = 5;

const run = promisify(execFile);
const go = async (cmd, args) => (await run(cmd, args, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024, timeout: 30 * 60_000 })).stdout;
const wrangler = (...args) => go("npx", ["--no-install", "wrangler", ...args]);
const flag = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
const say = (t) => console.log(`${new Date().toLocaleTimeString("zh-TW", { hour12: false })} ${t}`);

if (!process.env.CLOUDFLARE_ACCOUNT_ID) throw new Error("少了環境變數 CLOUDFLARE_ACCOUNT_ID");
mkdirSync(join(HOME, "tmp"), { recursive: true });
/** 同時只能跑一個。 */
const LOCK = join(HOME, "lock");
const alive = (pid) => {
  try {
    return pid > 0 && process.kill(pid, 0);
  } catch {
    return false;
  }
};
const read = (f, no) => {
  try {
    return readFileSync(f, "utf8");
  } catch {
    return no;
  }
};
if (alive(Number(read(LOCK, "0")))) {
  say("已經有一個在跑了");
  process.exit(0);
}
writeFileSync(LOCK, String(process.pid));
process.on("exit", () => rmSync(LOCK, { force: true }));

/** sent＝放上去了（網站最慢十分鐘後記下來）；bad＝試了幾次不成。 */
const BOOK = join(HOME, "book.json");
const book = JSON.parse(read(BOOK, '{"sent":{},"bad":{}}'));
const keep = () => writeFileSync(BOOK, JSON.stringify(book, null, 1));

const seconds = async (f) => Number(await go("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]));
async function one({ video, audio_key: key }) {
  const from = join(HOME, "tmp", `${video}.in`);
  const to = join(HOME, "tmp", `${video}.m4a`);
  const t0 = Date.now();
  try {
    await wrangler("r2", "object", "get", `${BUCKET}/${key}`, "--remote", "--file", from);
    await go("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", "-i", from, ...OPUS_ARGS, to]);
    const [a, b] = [await seconds(from), await seconds(to)];
    if (!(Math.abs(a - b) < 2)) throw new Error(`長度不一樣（原本 ${a} 秒，壓好 ${b} 秒）`);
    await wrangler("r2", "object", "put", `${BUCKET}/yt-audio/s/${video}.m4a`, "--remote", "--file", to, "--content-type", OPUS_MIME);
    const mb = (f) => (statSync(f).size / 1_048_576).toFixed(1);
    say(`${video}：${Math.round(a / 60)} 分鐘，${mb(from)} → ${mb(to)} MB，花了 ${Math.round((Date.now() - t0) / 1000)} 秒`);
    book.sent[video] = Date.now();
    delete book.bad[video];
    return true;
  } catch (e) {
    book.bad[video] = (book.bad[video] ?? 0) + 1;
    say(`${video}：不成（第 ${book.bad[video]} 次）：${String(e.stderr || e.message).trim().slice(-300)}`);
    return false;
  } finally {
    keep();
    for (const f of [from, to]) rmSync(f, { force: true });
  }
}

const sql = "SELECT video, audio_key FROM yt_audio WHERE video NOT IN (SELECT video FROM yt_small) ORDER BY created_at DESC";
const all = JSON.parse(await wrangler("d1", "execute", "hg-learn", "--remote", "--json", "--command", sql))[0].results;
const only = flag("--only")?.split(",");
const list = all.filter((x) => (only ? only.includes(x.video) : !book.sent[x.video] && (book.bad[x.video] ?? 0) < TRIES)).slice(0, Number(flag("--max")) || undefined);
say(`要壓 ${list.length} 支`);
let [done, row] = [0, 0];
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let x = list.shift(); x && row < BAD_ROW; x = list.shift()) {
      if (await one(x)) (done++, (row = 0));
      else row++;
    }
  }),
);
say(row >= BAD_ROW ? `連續 ${BAD_ROW} 支不成，先停下來；做好 ${done} 支` : `做完了，${done} 支`);
