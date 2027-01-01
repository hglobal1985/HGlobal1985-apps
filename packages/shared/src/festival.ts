/**
 * 節日佈景（後台「節日佈景」）：到了排好的日子，全網自動換成那一款，不管會員自己選了什麼、也不用解鎖。
 * 會員自己切回去的，這一檔就照他的；下一檔、或杜杜龍在期間裡改換另一款，全部再換一次。時間到自動換回來。
 * 伺服器把後台的設定算成真正的日期（festival-when.ts），前台和其他 App 只要比時間。
 */
import { CARDS } from "../../skins/cards.ts";

/** 有哪幾款佈景（名片在 packages/skins/<代號>/card.ts）。kind：default 大家都能選、learn 學習解鎖、holiday 節日專用。 */
export const SKIN_LIST = CARDS;
export type SkinId = (typeof SKIN_LIST)[number]["id"];
export const isSkin = (v: unknown): v is SkinId => SKIN_LIST.some((x) => x.id === v);
export const skinName = (id: string): string => SKIN_LIST.find((x) => x.id === id)?.name ?? SKIN_LIST[0].name;

/** 算好的一檔：from 含、to 不含（毫秒）。key＝哪一檔、哪一天開始、哪一款：會員切回去的記號認這個，換了款就要再換一次。 */
export type Run = { key: string; skin: SkinId; title: string; from: number; to: number };

/** 後台「試用」：只有按的那支手機穿上，日期、會員自己切回去的都不看。時間寫死，同一款每次算出來都一樣，才不會以為佈景又換新了。 */
const TRY = "try-";
export const tryRun = (skin: SkinId): Run => ({ key: TRY + skin, skin, title: "試用", from: 0, to: Date.parse("2100-01-01") });
export const isTry = (run: Run | null | undefined): boolean => !!run?.key.startsWith(TRY);

/** 這一刻輪到哪一檔：重疊時，後開始的優先。 */
export const runNow = (runs: readonly Run[], now: number): Run | null => runs.reduce<Run | null>((best, r) => (r.from <= now && now < r.to && (!best || r.from >= best.from) ? r : best), null);
/**
 * 佈景記號：佈景的檔案是哪一份／現在哪一款／哪一檔。三樣有一樣不同，手機裡存的舊畫面就要馬上換新（杜杜龍 2026-12-27：每次更新佈景主題，全員都要強制換新）。
 * 只改別的功能不會動到它：平常更新不會打斷人。空白＝不知道，當作沒有變。
 */
export const lookMark = (files: string, run: Run | null): string => (files ? `${files}/${run?.skin ?? "classic"}/${encodeURIComponent(run?.key ?? "")}` : "");
/** 這一頁的佈景舊了沒有。page＝伺服器畫這一頁時的記號，live＝伺服器現在的，runs＝這一頁知道的檔期。日子到了、這一頁自己就會換過去的不算舊。 */
export const lookOld = (page: string, live: string, runs: readonly Run[], now: number): boolean => !!page && !!live && page !== live && lookMark(page.split("/")[0]!, runNow(runs, now)) !== live;
/** 下一次會變的時間；沒有就 null。 */
export const nextTurn = (runs: readonly Run[], now: number): number | null => {
  const at = runs.flatMap((r) => [r.from, r.to]).filter((x) => x > now);
  return at.length ? Math.min(...at) : null;
};
/** 這一刻該穿哪一款。away＝這支手機自己切回去的那幾檔。 */
export const skinFor = (runs: readonly Run[], away: readonly string[], now: number): SkinId => {
  const run = runNow(runs, now);
  return run && !away.includes(run.key) ? run.skin : "classic";
};
