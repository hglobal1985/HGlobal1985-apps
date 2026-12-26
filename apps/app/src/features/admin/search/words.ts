/** 搜尋設定每一個開關和數字的白話說明。建議值、最小、最大在 @shared/walk/search.ts，這裡只寫字。 */
import type { IconName } from "@kit/ui";
import { type NearKind, type SearchNumber, type SearchSetting, type SearchSwitch, cleanSearch, searchRange } from "@shared/walk/search.ts";

type Num = { k: SearchNumber; label: string; hint: string; unit?: string; step?: number };
type Flag = { k: SearchSwitch; label: string; hint: string };
export type Knob = Num | Flag;
export type KnobGroup = { title: string; hint: string; icon: IconName; list: Knob[] };
export const BEST: SearchSetting = cleanSearch(null);
export const isNum = (x: Knob): x is Num => typeof BEST[x.k] === "number";
export const rangeOf = (k: SearchNumber): { min: number; max: number } => ({ min: searchRange(k)[1], max: searchRange(k)[2] });

export const NEAR_NOTE: Record<NearKind, string> = {
  course: "課程的名稱",
  lesson: "每一筆教材的名稱",
  section: "課程裡一段一段的標題",
  series: "系列的名稱",
  center: "中心的名稱",
  intro: "課程介紹的前 200 個字；介紹很長很雜時，結果會變多",
  edm: "AI 讀出來的海報文字；字多又雜，分數通常比較低",
  photo: "AI 看照片寫下的字和場面",
};

export const GROUPS: KnobGroup[] = [
  {
    title: "照意思找（AI）", icon: "ph-sparkle-fill", hint: "搜「疼痛」也找得到「不舒服」。用 Cloudflare 的免費額度，一次不到 1 點。",
    list: [
      { k: "semanticEnabled", label: "開啟照意思找", hint: "關掉就只用字面、同音和打錯字，完全不用 AI" },
      { k: "semanticMin", label: "多像才列出來", step: 0.01, hint: "最像是 1。跑出不相干的，就每次調高 0.03；該找到的沒出現，就調低 0.03" },
      { k: "semanticLimit", label: "最多列幾筆", unit: "筆", step: 5, hint: "越多越雜" },
      { k: "lexBonus", label: "字面也對到時，加幾分", step: 0.05, hint: "打的字有出現在裡面，就排前面一點。0＝只看意思" },
      { k: "lexPenaltyAll", label: "一個字都沒對到時，扣幾分", step: 0.01, hint: "教材、系列、中心用。無關的太多就調高；同義詞找不到就調低" },
      { k: "lexPenalty", label: "海報、照片、介紹一個字都沒對到時，扣幾分", step: 0.05, hint: "這三種字多，AI 最容易看錯。0.5 差不多等於不列" },
    ],
  },
  {
    title: "同音（說錯、聽錯）", icon: "ph-microphone-fill", hint: "把字換成讀音來比，「一支援」找得到「益之源」。不用 AI。",
    list: [
      { k: "phoneticEnabled", label: "開啟同音", hint: "用說的搜尋，常常要靠它" },
      { k: "phoneticMinSyllables", label: "至少打幾個字才比讀音", unit: "字", hint: "只打一個字時同音的很多，會很雜" },
      { k: "phoneticTypoFrom", label: "幾個字以上，可以錯一個音", unit: "字", hint: "數字越小越寬。填 9 等於不可以錯" },
      { k: "phoneticFiller", label: "先拿掉口頭語", hint: "「請問怎麼…嗎」這些字不拿去比，整句問也找得到" },
      { k: "phoneticCoverPct", label: "短的詞要對到幾成", unit: "％", step: 5, hint: "五個音以內的詞，越高越嚴" },
      { k: "phoneticLongMinSyllables", label: "整句話至少對到幾個音", unit: "個音", hint: "避免兩個常見的字就配上" },
      { k: "phoneticMaxSyllables", label: "整句話最多看前幾個音", unit: "個音", step: 5, hint: "越多越慢" },
    ],
  },
  {
    title: "關聯詞怎麼用", icon: "ph-link-bold", hint: "上面「關聯詞」那幾組，找的時候要多寬。",
    list: [
      { k: "synonymPhonetic", label: "關聯詞打錯字也認得", hint: "「和本翠」和「漢本萃」同音，就把整組一起找" },
      { k: "synonymTypoFrom", label: "幾個字以上，可以錯一個音", unit: "字", hint: "比這個短的要音完全一樣。填 9 等於不可以錯" },
      { k: "synonymExpandMinChars", label: "同一組裡，幾個字以上才一起找", unit: "字", hint: "太短的詞一起找會跑出很多無關的；自己直接打它不受影響" },
      { k: "synonymShortBelow", label: "比幾個字短算「太短」", unit: "字", hint: "靠太短的詞找到的，排在最後面" },
      { k: "synonymShortMax", label: "靠太短的詞找到的，最多列幾筆", unit: "筆", hint: "0＝都不列" },
    ],
  },
  {
    title: "打錯字", icon: "ph-pencil-simple-fill", hint: "少打、多打、打錯一兩個字也找得到。不用 AI。",
    list: [
      { k: "fuzzyEnabled", label: "可以打錯字", hint: "「益支源」找得到「益之源」" },
      { k: "fuzzyMaxDiff", label: "最多可以錯幾個字", unit: "字", hint: "一兩個字的詞要完全一樣，三四個字可以錯一個，更長的才可以錯兩個。亂配就調成 1" },
      { k: "charsEnabled", label: "每個字都有就算", hint: "不管順序：「線上白金」找得到「安麗與白金線上溝通會」" },
      { k: "charsMinLen", label: "至少幾個不一樣的字才這樣比", unit: "字", hint: "太短的話，幾乎每一門課都算有" },
    ],
  },
  {
    title: "找到太少時，補上相關的", icon: "ph-plus-circle-fill", hint: "把打的字拆成兩到四個字的小段，看哪幾筆對到最多段。不用 AI。",
    list: [
      { k: "relatedEnabled", label: "太少時補上相關的", hint: "排在完全符合的後面" },
      { k: "relatedBelow", label: "少於幾筆才補", unit: "筆", hint: "完全符合的比這個少，才去找相關的" },
      { k: "relatedMax", label: "最多補幾筆", unit: "筆", step: 5, hint: "「最相近的」那一種也照這個數字" },
      { k: "relatedMinScore", label: "幾分以上才補", unit: "分", hint: "分數照下面三個數字算" },
      { k: "gramScore2", label: "對到兩個字，算幾分", unit: "分", hint: "例：晚安修護面膜 → 面膜" },
      { k: "gramScore3", label: "對到三個字，算幾分", unit: "分", hint: "應該比兩個字高" },
      { k: "gramScore4", label: "對到四個字，算幾分", unit: "分", hint: "應該最高" },
      { k: "gramCommonPct", label: "太常見的不算分", unit: "％", step: 5, hint: "出現在這麼多比例以上的教材裡，像「教學」「說明」，就不算" },
      { k: "looseEnabled", label: "什麼都找不到時，列最相近的", hint: "關掉就直接寫「找不到」" },
    ],
  },
  {
    title: "排序和其他", icon: "ph-sliders-horizontal", hint: "",
    list: [
      { k: "chaptersShuffle", label: "一樣符合的教材輪流排前面", hint: "每次打開 App 的順序不一樣，大家都有機會被看到" },
      { k: "listCardsLast", label: "只是相近的品牌卡排後面", hint: "名稱完全符合的不受影響" },
      { k: "showLocked", label: "沒有權限的也列出來", hint: "畫一個鎖頭、寫出原因；關掉就不列" },
      { k: "searchMemoryMinutes", label: "離開以後，剛剛打的字留多久", unit: "分鐘", step: 5, hint: "點進去再回來，還是剛剛的結果。超過就重新開始" },
    ],
  },
];
/** 這一項和建議值不一樣。 */
export const moved = (v: SearchSetting, x: Knob): boolean => v[x.k] !== BEST[x.k];
export const saySame = (x: Knob): string => (isNum(x) ? `建議 ${BEST[x.k]}${x.unit ?? ""}` : `建議${BEST[x.k] ? "打開" : "關掉"}`);
/** 全部改回建議值；一鍵標籤是自己選的字，不動。 */
export const allBest = (v: SearchSetting): SearchSetting => ({ ...BEST, tags: v.tags });
export const isBest = (v: SearchSetting): boolean => GROUPS.every((g) => g.list.every((x) => !moved(v, x))) && JSON.stringify(v.near) === JSON.stringify(BEST.near);
