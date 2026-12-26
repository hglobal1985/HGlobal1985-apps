/** 簡體轉繁體（視頻號的說明、字幕、聽寫的逐字稿）：這一句真的有簡體字才轉，本來就是繁體的一個字都不動，免得轉壞。 */

/** 繁體文章裡本來就會出現的字（后、里、台…）：不可以拿來判斷「這一句是簡體」。 */
const BOTH = new Set([..."后里台只面干斗谷几云松丑范郁征系占折制布帘表别准叶舍采余旋咸向佣御并了于才吁回困夸家局岩当志愈戚扎抵挨挽携朱札杆杰欲气沈涂淀游漓炮烟熏猪琅皂社筑签累胡致苏药蒙虫蜡街豆适酸鉴雕霉韵香体灶群床峰仙它启绣恒栗栖棱污灾啓峯裏麪羣着托伙周卷合同尸尽"]);
type Convert = (s: string) => string;
let kept: Promise<Convert> | null = null;
async function load(): Promise<Convert> {
  // 對照表很大（用到才載入）。
  const { Converter } = (await import("opencc-js/cn2t")) as unknown as { Converter: (o: { from: string; to: string }) => Convert };
  const all = Converter({ from: "cn", to: "tw" });
  const one = new Map<string, string>();
  const turn = (ch: string): string => one.get(ch) ?? (one.set(ch, all(ch)), one.get(ch)!);
  return (s) => ([...s].some((ch) => ch > "\u3400" && !BOTH.has(ch) && turn(ch) !== ch) ? all(s) : s);
}
export const traditional = (): Promise<Convert> => (kept ??= load());
