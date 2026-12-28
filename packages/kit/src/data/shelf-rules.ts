/**
 * 看過的內容存一份在手機裡：哪些可以存、最多存多少（純計算，測試看 tests/shelf.test.ts）。
 * 離線程式（apps/app/sw）也讀這裡的名字：換人登入、登出時由它整箱清掉。
 */
export const SHELF = "hg-data-1";
/** 看過的講義原檔。 */
export const DOCS = "hg-docs-1";
/** 聽課模式存到手機的聲音檔（自己按了才存；apps/app/src/features/play/listen/save.web.ts）。 */
export const SOUNDS = "hg-sound-1";
/** 記在每一份上的事：是誰看到的、哪一版程式存的。 */
export const OF = { who: "x-hg-id", ver: "x-hg-v" } as const;
/** 最多幾份、一份最多幾個字；講義最多幾份、一份最多多大。滿了從最久沒看的開始丟。 */
export const MOST = 150;
export const LONGEST = 400_000;
export const MOST_DOCS = 30;
export const BIGGEST_DOC = 20 * 1024 * 1024;

/** 只存「看的」：首頁、找課、課程、中心、系列、品牌、人物、清單、食譜、相簿、徽章、雲端檔案的清單。聊天、會員資料、報名、後台、編輯都不存。 */
const KEPT = /^\/(home|members\/am-card|find(\/people|\/picks)?|at|badges|locker\/(me|of\/[^/?]+)|lists(\/[^/?]+)?|recipes(\/[^/?]+)?|courses\/[^/?]+|lessons\/[^/?]+\/(play|captions)|series\/[^/?]+|brands\/[^/?]+|centers(\/[^/?]+(\/lessons)?)?|albums(\/at)?|photos\/[^/?]+|blocks\/[^/?]+\/photos)(\?|$)/;
/** 打字搜尋的結果不存。 */
export const worthKeeping = (path: string): boolean => KEPT.test(path) && !/[?&]q=/.test(path);
/** 可以先畫舊的再換新的。播放網址有期限，先拿舊的會播到一半斷掉：只有真的沒網路時才用。 */
export const paintFirst = (path: string): boolean => !/\/play(\?|$)/.test(path);
/** 離線程式存的整頁，<html> 上有這個記號（apps/app/sw/names.ts 做的）。 */
export const KEPT_MARK = "data-kept";
