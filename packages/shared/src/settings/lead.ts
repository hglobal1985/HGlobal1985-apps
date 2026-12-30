import { cleanFestivals, DEFAULT_FESTIVALS } from "../festival-set.ts";
import { DEFAULT_AUDIENCE, cleanAudience } from "../gate.ts";
import { DEFAULT_MUSIC, cleanMusic } from "../music.ts";
import { DEFAULT_SHARE, cleanShare } from "../share.ts";
import { DEFAULT_TOPICS, cleanTopics } from "../topics.ts";
import { setting } from "./def.ts";

export type Quote = { id: string; text: string };
const cleanQuotes = (v: unknown): { list: Quote[] } => {
  const list = (v as { list?: unknown } | null)?.list;
  return { list: (Array.isArray(list) ? list : []).filter((x): x is Quote => !!x && typeof x.id === "string" && typeof x.text === "string" && !!x.text.trim()).map((x) => ({ id: x.id, text: x.text.trim().slice(0, 200) })) };
};

/** 帶頭的人負責的設定。 */
export const leadSettings = {
  /** 四種身分看得到什麼。 */
  audience: setting(DEFAULT_AUDIENCE, cleanAudience),
  /** 內容分色，和短影音每一色推多少（同一個後台頁）。 */
  topics: setting(DEFAULT_TOPICS, cleanTopics),
  /** 分享文字、LINE 預覽卡、食譜網址的開頭（後台「分享文字」）。 */
  share: setting(DEFAULT_SHARE, cleanShare, true),
  /** 學習金句：預覽卡的說明、首頁輪播的那一句。 */
  quotes: setting({ list: [] as Quote[] }, cleanQuotes),
  /** 背景音樂：開關、大小聲、哪幾首、順序。 */
  music: setting(DEFAULT_MUSIC, cleanMusic, true),
  /** 節日佈景：哪一款、什麼時候。前台拿到的是算好的日期（Boot 的 festivals），不是這一份。 */
  festivals: setting(DEFAULT_FESTIVALS, cleanFestivals),
};
