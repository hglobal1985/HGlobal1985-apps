/** 同一份程式三小時內檢查過、檔案也放好了，就不用再做一次：停機、搬資料、開放連著做的時候，少讓會員等一分鐘。 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const KEEP = 3 * 3600_000;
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
    has: (what) => Date.now() - (read()[what] ?? 0) < KEEP,
    mark(what) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify({ ...read(), [what]: Date.now() }));
    },
  };
}
