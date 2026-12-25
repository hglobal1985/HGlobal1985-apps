import { DEFAULT_AUDIENCE, cleanAudience } from "../gate.ts";
import { DEFAULT_TOPICS, cleanTopics } from "../topics.ts";
import { setting } from "./def.ts";

/** 帶頭的人負責的設定。 */
export const leadSettings = {
  /** 三種身分看得到什麼。 */
  audience: setting(DEFAULT_AUDIENCE, cleanAudience),
  /** 內容分色，和短影音每一色推多少（同一個後台頁）。 */
  topics: setting(DEFAULT_TOPICS, cleanTopics),
};
