/** 短影音每一個數字的白話說明（畫面照這份排）。最小、最大能填多少在 packages/shared/src/settings/watch.ts 的 REEL_LIMITS。 */
import { REEL_LIMITS } from "@shared/settings/watch.ts";

export type NumKey = keyof typeof REEL_LIMITS;
export type Rule = { key: NumKey; label: string; hint: string; unit: string; step?: number; /** 填 0 或填到最大時，直接寫意思。 */ say?: (v: number) => string | null };
export type Group = { key: string; title: string; sub: string; rules: Rule[] };

const none = (v: number) => (v ? null : "不出現");
/** 平常會想調的，一打開就看得到。 */
export const MAIN: Group[] = [
  {
    key: "play", title: "怎麼播", sub: "",
    rules: [
      { key: "clipSec", label: "一支播幾秒", hint: "從課程影片裡截這麼長的一段來播", unit: "秒", step: 5 },
      { key: "loops", label: "播幾遍就換下一支", hint: "填 0 就一直重播，要自己往上滑才換", unit: "遍", say: (v) => (v ? null : "一直重播") },
      { key: "openers", label: "開場短影音放幾支", hint: "一打開先看到這幾支代表短片，再接推薦的影片", unit: "支", say: (v) => (v ? null : "不放") },
    ],
  },
  {
    key: "pages", title: "隔幾支插一頁", sub: "數字越小，出現得越勤；填 0 就不出現",
    rules: [
      { key: "edmEvery", label: "課表和活動海報", hint: "這個月的課表、活動海報", unit: "支", say: none },
      { key: "picksEvery", label: "為你推薦", hint: "推薦的系列、課程，直的海報優先", unit: "支", say: none },
      { key: "promoEvery", label: "請訪客登入", hint: "只有還沒登入的人看得到，可以照常滑過去", unit: "支", say: none },
    ],
  },
  {
    key: "edm", title: "哪些活動海報可以出現", sub: "看活動的日期",
    rules: [
      { key: "edmBack", label: "從幾個月前開始", hint: "0 是這個月 1 號起，1 是上個月起", unit: "個月前", say: (v) => (v ? null : "這個月起") },
      { key: "edmAhead", label: "到幾個月後為止", hint: "填 99 就是以後的都可以", unit: "個月後", say: (v) => (v === 0 ? "這個月底" : v >= 99 ? "都可以" : null) },
    ],
  },
  {
    key: "mix", title: "不要一直看到同樣的", sub: "",
    rules: [
      { key: "mixWindow", label: "連續幾支裡面不要重複", hint: "下面兩項都在這個範圍裡算", unit: "支" },
      { key: "maxSameCourse", label: "同一門課最多幾支", hint: "教材很多的課才不會一直出現", unit: "支" },
      { key: "maxSameSeries", label: "同一個系列最多幾支", hint: "", unit: "支" },
      { key: "maxInARow", label: "同一個系列最多連續幾支", hint: "", unit: "支" },
      { key: "seriesBalance", label: "每個系列機會一樣", hint: "100 是影片少的系列也常出現；0 是影片多的系列出現比較多", unit: "%", step: 10 },
      { key: "randomPct", label: "隨機程度", hint: "0 完全照推薦的順序；100 每次打開都不一樣", unit: "%", step: 10 },
      { key: "seenHours", label: "看過的隔多久再出現", hint: "這段時間裡看過的排到最後面", unit: "小時", say: (v) => (v ? null : "不管") },
    ],
  },
];
/** 推薦怎麼算分：平常不用動，收起來。 */
export const MORE: Group[] = [
  {
    key: "like", title: "怎麼知道會員喜歡什麼", sub: "按讚、看得久加分，馬上滑走扣分",
    rules: [
      { key: "wLike", label: "按讚加幾分", hint: "這一支的系列、課程、上台的人都一起加分", unit: "分", step: 0.5 },
      { key: "wDwell", label: "看得久最多加幾分", hint: "看得越久加越多", unit: "分", step: 0.5 },
      { key: "dwellSec", label: "看幾秒才算有興趣", hint: "", unit: "秒" },
      { key: "fullSec", label: "看幾秒算最有興趣", hint: "再看更久也不會多加", unit: "秒", step: 5 },
      { key: "skipSec", label: "不到幾秒就滑走，算沒興趣", hint: "", unit: "秒", step: 0.5 },
      { key: "wSkip", label: "馬上滑走扣幾分", hint: "扣少一點，免得只是手滑", unit: "分", step: 0.5 },
      { key: "halfLifeDays", label: "過幾天影響減一半", hint: "越久以前的喜好，影響越小", unit: "天" },
    ],
  },
  {
    key: "sort", title: "誰排前面", sub: "三種分數加起來，高的先播",
    rules: [
      { key: "wPersonal", label: "個人喜好的比重", hint: "填 0，大家看到的順序都一樣", unit: "倍", step: 0.5 },
      { key: "wFresh", label: "新內容加幾分", hint: "剛上架的最多加這麼多", unit: "分", step: 0.5 },
      { key: "freshHalfDays", label: "新內容過幾天減一半", hint: "", unit: "天" },
      { key: "wPop", label: "熱門的比重", hint: "讚和觀看越多越前面，但不會讓熱門的一直霸佔", unit: "倍", step: 0.5 },
      { key: "explorePct", label: "隨機挑新東西給他", hint: "每 100 支有幾支是平常不會推給他的", unit: "支", step: 5 },
    ],
  },
  {
    key: "films", title: "微信影片自動下架", sub: "NAS 上刪掉的影片，大約二十分鐘後自動下架",
    rules: [{ key: "filmGonePct", label: "一次不見超過幾成，先不下架", hint: "多半是 NAS 或同步出問題；到「微信影片分類」確認了才下架", unit: "%", step: 5 }],
  },
];
