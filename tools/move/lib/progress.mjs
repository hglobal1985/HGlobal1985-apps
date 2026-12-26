/**
 * 上線做到哪一步。這台機器上一份（launch.json），檔案桶也一份：停機到一半這台機器被收走，換一台、照原本的指令再跑，
 * 一樣接得下去、也換得回舊網站。只記步驟和版本編號，沒有會員資料；放在 old-site/ 底下，外面讀不到，後台也不會當成沒人用的檔案。
 */
import { copyFileSync, existsSync, readFileSync, readdirSync, readlinkSync, renameSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

const CLOUD = "old-site/move/";
const FILES = `${CLOUD}files.json`;

/** name＝上線的是哪一組（新資料庫的名字：正式的 hg-learn、演練的 rehearsal-3-hg-learn）；bucket＝它的檔案桶。 */
export async function openProgress({ dir, name, bucket, say }) {
  const file = join(dir, "launch.json");
  const STATE = `${CLOUD}${name}.json`;
  const here = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  if (here && here.name !== name) throw new Error(`這個工作資料夾是「${here.name ?? "以前的演練"}」用過的，不可以拿來做「${name}」。請換一個全新的資料夾`);
  const inCloud = async (key) => (await bucket.list(CLOUD)).some((o) => o.key === key);
  const cloud = await inCloud(STATE).then(async (has) => (has ? JSON.parse(await bucket.text(STATE)) : null), (e) => {
    if (!here) throw new Error(`讀不到雲端存的進度，不知道是不是做到一半，先不要做：${e.message}`);
    return say(`讀不到雲端存的進度，先用這台機器上的：${e.message}`), null;
  });
  const newer = cloud && (!here || cloud.saved > here.saved) ? cloud : here;
  const state = newer ?? { name, done: {} };
  if (cloud && newer === cloud) say(`接著雲端存的進度往下做（上次做到：${Object.keys(cloud.done).at(-1) ?? "還沒開始"}）`);
  return {
    state,
    /** must＝沒有存到雲端就停（停機以前）；平常只提醒，這台機器上那一份還在。 */
    async save(must = false) {
      state.saved = new Date().toISOString();
      const text = JSON.stringify(state, null, 1);
      // 先寫旁邊再換過去：寫到一半被切斷，也不會剩下半個檔。
      writeFileSync(`${file}.new`, text);
      renameSync(`${file}.new`, file);
      await bucket.put(STATE, text, "application/json").catch((e) => {
        if (must) throw new Error(`進度沒有存到雲端，先不要停機：${e.message}`);
        say(`進度沒有存到雲端（這台機器上有）：${e.message}`);
      });
    },
    /** 抄檔案的記錄（抄過哪些檔、內容編號）：這台沒有就用指定的，再沒有就用雲端存的；少了它，大的檔案要全部重抄。 */
    async filesIn(at, given) {
      if (existsSync(at)) return;
      if (given) return copyFileSync(resolve(given), at);
      if (await inCloud(FILES)) writeFileSync(at, await bucket.text(FILES));
    },
    filesOut: (at) => bucket.put(FILES, readFileSync(at), "application/json").catch((e) => say(`抄檔案的記錄沒有存到雲端：${e.message}`)),
  };
}

const MINE = /^(?:tools\/move\/(?:launch|pull|run|push|old-links|files\/copy)|apps\/(?:learn|id|guard)\/scripts\/deploy)\.mjs$/;
/** 這個程式庫裡還在跑的搬家程式（除了自己）：上一次被切斷時，它叫起來的那一支可能還在寫資料，不可以再開一個。 */
export function stillRunning(root) {
  if (!existsSync("/proc/self/cmdline")) return [];
  return readdirSync("/proc").filter((p) => /^\d+$/.test(p) && Number(p) !== process.pid).flatMap((p) => {
    try {
      const words = readFileSync(`/proc/${p}/cmdline`, "utf8").split("\0");
      if (basename(words[0]) !== "node") return [];
      const cwd = readlinkSync(`/proc/${p}/cwd`);
      const what = words.map((w) => (w.endsWith(".mjs") ? resolve(cwd, w) : "")).find((w) => w.startsWith(root) && MINE.test(w.slice(root.length)));
      return what ? [`${what.slice(root.length)}（編號 ${p}）`] : [];
    } catch {
      return []; // 剛好結束了
    }
  });
}
