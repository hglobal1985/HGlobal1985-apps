/** 同一份程式三小時內檢查過、檔案也放好了，就不用再做一次：停機、搬資料、開放連著做的時候，少讓會員等一分鐘。 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { deployGuard, inHistory, sh } from "../../../packages/server-shared/deploy/guard.mjs";

const KEEP = 3 * 3600_000;
/** 「先準備好」（--ready）只認一個半小時內的檢查：接下來停機、搬資料、開放，才不會做到一半剛好過期、讓會員多等一次檢查和打包。 */
export const FRESH = 90 * 60_000;
/** dir＝哪個程式的資料夾；sha＝這次部署的提交（一定是全部提交過的，內容才會一樣）。 */
export function checkedBook(dir, sha) {
  const file = join(dir, ".generated/checked.json");
  const read = () => {
    try {
      const b = JSON.parse(readFileSync(file, "utf8"));
      return b.sha === sha ? b : { sha };
    } catch {
      return { sha };
    }
  };
  return {
    has: (what, within = KEEP) => Date.now() - (read()[what] ?? 0) < within,
    mark(what) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify({ ...read(), [what]: Date.now() }));
    },
  };
}
/**
 * 部署前的安全檢查（乾淨、最新的 main、沒有蓋掉線上的）。回傳這次要部署的提交。
 * moving＝停機搬家的途中（launch.mjs 會加 --launch）：停機以前已經檢查過同一份，就不再問 GitHub。
 * 不然停機到一半剛好有人合併、或 GitHub 連不上，網站會卡在關著的樣子開不回來。線上的版本還是每次都看。
 */
export async function guardFor(dir, versionUrl, moving) {
  const head = sh("git rev-parse HEAD");
  const book = checkedBook(dir, head);
  if (moving && book.has("guard") && !sh("git status --porcelain")) {
    const live = await fetch(versionUrl, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null), () => null);
    if (!live?.sha || inHistory(live.sha, head) === "yes") {
      console.log("停機以前確認過是最新的 main，這次不用再問 GitHub。");
      return head;
    }
  }
  await deployGuard({ versionUrl });
  book.mark("guard");
  return head;
}
/** 檢查沒過時只印有用的：哪一個測試、為什麼；不是測試的（型別、打包）印最後一段。 */
export function whyFailed(out) {
  const bad = out.split(/\n(?=(?:not )?ok \d)/).filter((x) => x.startsWith("not ok")).map((x) => x.slice(0, 1200));
  return bad.length ? bad.join("\n").slice(0, 4000) : out.slice(-3000);
}
